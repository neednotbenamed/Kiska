import { useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { Eye, KeyRound, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractErrorMessage } from '@/lib/format'
import type { WorkspaceParticipant, WorkspaceTrip } from '@/lib/types'
import { cn } from '@/lib/utils'

interface SwitchUserModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trip: WorkspaceTrip
  participants: WorkspaceParticipant[]
  currentParticipant: WorkspaceParticipant | null
  sessionToken?: string
  onSwitched: (token: string) => void
  onLoggedOut: (viewOnly: boolean) => void
}

export function SwitchUserModal({
  open,
  onOpenChange,
  trip,
  participants,
  currentParticipant,
  sessionToken,
  onSwitched,
  onLoggedOut,
}: SwitchUserModalProps) {
  const loginWithPin = useAction(api.auth.loginWithPin)
  const logoutSession = useMutation(api.auth.logoutSession)

  const claimed = participants.filter((p) => p.isClaimed)
  const [selectedId, setSelectedId] = useState<Id<'participants'> | null>(
    () => claimed[0]?._id ?? null,
  )
  const activeSelectedId = claimed.some((p) => p._id === selectedId)
    ? selectedId
    : (claimed[0]?._id ?? null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handlePinSwitch = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!activeSelectedId) {
      setError('Select a claimed member')
      return
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter a 4-digit PIN')
      return
    }

    try {
      setBusy(true)
      const res = await loginWithPin({
        code: trip.code,
        participantId: activeSelectedId,
        pin,
      })
      onSwitched(res.sessionToken)
      setPin('')
      toast.success(`Signed in as ${res.participant.name}`)
      onOpenChange(false)
    } catch (err) {
      setError(extractErrorMessage(err, 'Incorrect PIN'))
    } finally {
      setBusy(false)
    }
  }

  const handleLogout = (viewOnly: boolean) => {
    const tokenToRevoke = sessionToken
    onLoggedOut(viewOnly)
    onOpenChange(false)
    if (tokenToRevoke) {
      void logoutSession({ sessionToken: tokenToRevoke }).catch(() => {
        // Client token is already cleared cleanly
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 text-[#141413] shadow-none ring-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-semibold text-[#141413]">
            Switch Member
          </DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            Select a claimed member and verify their 4-digit PIN
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handlePinSwitch} className="flex flex-col gap-4 pt-2">
          <div className="flex flex-wrap gap-2">
            {claimed.map((p) => {
              const active = activeSelectedId === p._id
              return (
                <button
                  key={p._id}
                  type="button"
                  onClick={() => {
                    setSelectedId(p._id)
                    setError(null)
                  }}
                  className={cn(
                    'inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border px-3 text-sm font-medium transition-colors',
                    active
                      ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                      : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413]',
                  )}
                >
                  <KeyRound className="size-4" strokeWidth={1.5} />
                  <span>{p.name}</span>
                  {p.role === 'host' && (
                    <span
                      className={cn(
                        'text-xs',
                        active ? 'text-[#FFFFFF]/75' : 'text-ink-muted',
                      )}
                    >
                      Host
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {claimed.length > 0 && (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="switch-pin" className="text-sm font-medium">
                    4-Digit PIN
                  </Label>
                  {trip.isDemo && (
                    <span
                      data-testid="switch-demo-pin-cue"
                      className="text-xs text-ink-muted tabular-nums"
                    >
                      Demo PIN: 1111
                    </span>
                  )}
                </div>
                <Input
                  id="switch-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) =>
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="••••"
                  className="h-11 rounded-[8px] border-[#E6E4DD] font-mono tracking-[0.25em] tabular-nums"
                />
              </div>

              {error && (
                <p role="alert" className="text-sm font-medium text-[#C2412D]">
                  {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={busy}
                className="min-h-[44px] rounded-[8px] bg-[#141413] text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
              >
                {busy ? 'Switching...' : 'Verify & Switch'}
              </Button>
            </>
          )}
        </form>

        <div className="mt-2 flex flex-wrap gap-2 border-t border-[#E6E4DD] pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => handleLogout(true)}
            className="min-h-[44px] flex-1 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] text-sm font-medium text-[#141413]"
          >
            <Eye className="mr-2 size-4" strokeWidth={1.5} />
            View Only
          </Button>
          {currentParticipant && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => handleLogout(false)}
              className="min-h-[44px] flex-1 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] text-sm font-medium text-[#C2412D] hover:bg-[#FDF1EE]"
            >
              <LogOut className="mr-2 size-4" strokeWidth={1.5} />
              Sign Out
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
