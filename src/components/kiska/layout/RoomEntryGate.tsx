import { useMemo, useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { Eye, KeyRound, UserCheck, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { classifyUpiHandle } from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UpiHandleChips } from '@/components/kiska/UpiHandleChips'
import { extractErrorCode, extractErrorMessage, formatRoomKey } from '@/lib/format'
import type { WorkspaceParticipant, WorkspaceTrip } from '@/lib/types'
import { cn } from '@/lib/utils'

interface RoomEntryGateProps {
  trip: WorkspaceTrip
  participants: WorkspaceParticipant[]
  onAuthenticated: (token: string) => void
  onEnterViewOnly: () => void
}

type GateMode =
  | { kind: 'idle' }
  | { kind: 'login'; participant: WorkspaceParticipant }
  | { kind: 'claim'; participant: WorkspaceParticipant }
  | { kind: 'join' }

export function RoomEntryGate({
  trip,
  participants,
  onAuthenticated,
  onEnterViewOnly,
}: RoomEntryGateProps) {
  const loginWithPin = useAction(api.auth.loginWithPin)
  const joinOrClaim = useMutation(api.participants.joinOrClaimParticipant)
  const switchDemo = useMutation(api.auth.switchDemoPerspective)

  const claimedParticipants = useMemo(
    () => participants.filter((p) => p.isClaimed),
    [participants],
  )
  const unclaimedParticipants = useMemo(
    () => participants.filter((p) => !p.isClaimed),
    [participants],
  )

  const [mode, setMode] = useState<GateMode>(() => {
    if (claimedParticipants[0]) {
      return { kind: 'login', participant: claimedParticipants[0] }
    }
    if (unclaimedParticipants[0]) {
      return { kind: 'claim', participant: unclaimedParticipants[0] }
    }
    return { kind: 'join' }
  })

  const [pin, setPin] = useState('')
  const [name, setName] = useState('')
  const [upiInput, setUpiInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const upiPreview = useMemo(() => {
    const trimmed = upiInput.trim()
    return trimmed ? classifyUpiHandle(trimmed) : null
  }, [upiInput])

  const resetForm = () => {
    setPin('')
    setName('')
    setUpiInput('')
    setError(null)
  }

  const handleDemoPick = async (participantId: Id<'participants'>) => {
    try {
      setSubmitting(true)
      const res = await switchDemo({ code: trip.code, participantId })
      onAuthenticated(res.sessionToken)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not enter demo room'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!/^\d{4}$/.test(pin)) {
      setError('Enter a 4-digit numeric PIN')
      return
    }

    try {
      setSubmitting(true)
      if (mode.kind === 'login') {
        const res = await loginWithPin({
          code: trip.code,
          participantId: mode.participant._id,
          pin,
        })
        onAuthenticated(res.sessionToken)
        return
      }

      if (mode.kind === 'claim') {
        const res = await joinOrClaim({
          code: trip.code,
          name: mode.participant.name,
          pin,
          upiHandle: upiInput.trim() ? upiInput.trim() : undefined,
        })
        onAuthenticated(res.sessionToken)
        return
      }

      if (mode.kind === 'join') {
        if (!name.trim()) {
          setError('Enter your name')
          return
        }
        if (upiPreview && upiPreview.kind === 'invalid') {
          setError(upiPreview.reason)
          return
        }
        const res = await joinOrClaim({
          code: trip.code,
          name,
          pin,
          upiHandle: upiInput.trim() ? upiInput.trim() : undefined,
        })
        onAuthenticated(res.sessionToken)
      }
    } catch (err) {
      const code = extractErrorCode(err)
      if (code === 'ALREADY_CLAIMED') {
        setError(
          extractErrorMessage(err) +
            ' Select your profile above to sign in with your PIN.',
        )
      } else {
        setError(extractErrorMessage(err, 'Verification failed'))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-2xl flex-col justify-center px-4 py-10 sm:px-6">
      <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DD] pb-4">
          <div>
            <p className="label-kicker">
              Room {formatRoomKey(trip.code)}
              {trip.isDemo ? ' · Demo Workspace' : ''}
            </p>
            <h1 className="mt-1 font-serif text-2xl font-bold text-[#141413] sm:text-3xl">
              {trip.name}
            </h1>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onEnterViewOnly}
            className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-4 text-sm font-semibold text-[#141413] hover:bg-[#F3F1EA]"
          >
            <Eye className="mr-2 size-4" />
            View Only
          </Button>
        </div>

        {trip.isDemo ? (
          <div className="mt-6 flex flex-col gap-4">
            <p className="text-sm text-[#141413]/85">
              Choose any trip friend to enter the Arunachal Demo workspace immediately (no PIN needed):
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {participants.map((p) => (
                <Button
                  key={p._id}
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => handleDemoPick(p._id)}
                  className="min-h-[48px] justify-start gap-2 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-3 text-sm font-semibold text-[#141413] hover:border-[#141413] hover:bg-[#F3F1EA]"
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: p.avatarColor }}
                  />
                  <span className="truncate">{p.name}</span>
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-6">
            {claimedParticipants.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="label-kicker">Sign In as Existing Member</span>
                <div className="flex flex-wrap gap-2">
                  {claimedParticipants.map((p) => {
                    const active =
                      mode.kind === 'login' && mode.participant._id === p._id
                    return (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() => {
                          resetForm()
                          setMode({ kind: 'login', participant: p })
                        }}
                        className={cn(
                          'inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border px-3.5 text-sm font-semibold transition-colors',
                          active
                            ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                            : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413] hover:border-[#141413]/40',
                        )}
                      >
                        <KeyRound className="size-3.5" />
                        <span>{p.name}</span>
                        {p.role === 'host' && (
                          <span className="text-xs opacity-70">Host</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {unclaimedParticipants.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="label-kicker">Claim an Unclaimed Profile</span>
                <div className="flex flex-wrap gap-2">
                  {unclaimedParticipants.map((p) => {
                    const active =
                      mode.kind === 'claim' && mode.participant._id === p._id
                    return (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() => {
                          resetForm()
                          setMode({ kind: 'claim', participant: p })
                        }}
                        className={cn(
                          'inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border px-3.5 text-sm font-semibold transition-colors',
                          active
                            ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                            : 'border-[#E6E4DD] bg-[#FAF9F6] text-[#141413] hover:border-[#141413]/40',
                        )}
                      >
                        <UserCheck className="size-3.5" />
                        <span>{p.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#E6E4DD] pt-4">
              <span className="text-sm text-[#141413]/75">
                Not listed yet?
              </span>
              <Button
                type="button"
                variant={mode.kind === 'join' ? 'default' : 'outline'}
                onClick={() => {
                  resetForm()
                  setMode({ kind: 'join' })
                }}
                className={cn(
                  'min-h-[44px] rounded-[8px] px-4 text-sm font-semibold',
                  mode.kind === 'join'
                    ? 'bg-[#141413] text-[#FFFFFF]'
                    : 'border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] hover:bg-[#F3F1EA]',
                )}
              >
                <UserPlus className="mr-2 size-4" />
                Join as New Friend
              </Button>
            </div>

            {mode.kind !== 'idle' && (
              <form
                onSubmit={handleSubmit}
                className="flex flex-col gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-5"
              >
                <p className="font-serif text-lg font-semibold text-[#141413]">
                  {mode.kind === 'login' && `Sign in as ${mode.participant.name}`}
                  {mode.kind === 'claim' && `Claim ${mode.participant.name}'s profile`}
                  {mode.kind === 'join' && 'Join this trip as a new friend'}
                </p>

                {mode.kind === 'join' && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="gate-join-name" className="text-sm font-semibold">
                      Your Name
                    </Label>
                    <Input
                      id="gate-join-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Diya"
                      maxLength={60}
                      className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
                    />
                  </div>
                )}

                {(mode.kind === 'claim' || mode.kind === 'join') && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="gate-upi" className="text-sm font-semibold">
                      UPI ID or UPI Number{' '}
                      <span className="font-normal text-[#141413]/60">(optional)</span>
                    </Label>
                    <Input
                      id="gate-upi"
                      value={upiInput}
                      onChange={(e) => setUpiInput(e.target.value)}
                      placeholder="name@okicici or 9876543210"
                      className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
                    />
                    {upiPreview && (
                      <p
                        className={
                          upiPreview.kind === 'invalid'
                            ? 'text-xs font-medium text-[#C2412D]'
                            : 'text-xs font-medium text-[#0F6E4A]'
                        }
                      >
                        {upiPreview.kind === 'invalid'
                          ? upiPreview.reason
                          : `Valid ${upiPreview.kind === 'vpa' ? 'VPA' : 'UPI Number'}: ${upiPreview.normalized}`}
                      </p>
                    )}
                    <UpiHandleChips value={upiInput} onSelect={setUpiInput} />
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="gate-pin" className="text-sm font-semibold">
                    {mode.kind === 'login'
                      ? 'Enter your 4-digit PIN'
                      : 'Set a 4-digit PIN'}
                  </Label>
                  <Input
                    id="gate-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) =>
                      setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-mono tracking-[0.25em] tabular-nums"
                  />
                </div>

                {error && (
                  <p role="alert" className="text-sm font-medium text-[#C2412D]">
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rounded-[8px] bg-[#141413] text-sm font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
                >
                  {submitting
                    ? 'Verifying...'
                    : mode.kind === 'login'
                      ? 'Enter Room'
                      : 'Claim & Enter Room'}
                </Button>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
