import { useMemo, useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { Eye, KeyRound, UserCheck, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { validateOptionalUpiId } from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UpiIdInput } from '@/components/kiska/UpiIdInput'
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
  const [upiSubmitError, setUpiSubmitError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const resetForm = () => {
    setPin('')
    setName('')
    setUpiInput('')
    setUpiSubmitError(null)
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
    setUpiSubmitError(null)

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
        const upiCheck = validateOptionalUpiId(upiInput)
        if (!upiCheck.ok) {
          setUpiSubmitError(upiCheck.message)
          return
        }
        const res = await joinOrClaim({
          code: trip.code,
          name: mode.participant.name,
          pin,
          upiId: upiCheck.upiId,
        })
        onAuthenticated(res.sessionToken)
        return
      }

      if (mode.kind === 'join') {
        if (!name.trim()) {
          setError('Enter your name')
          return
        }
        const upiCheck = validateOptionalUpiId(upiInput)
        if (!upiCheck.ok) {
          setUpiSubmitError(upiCheck.message)
          return
        }
        const res = await joinOrClaim({
          code: trip.code,
          name,
          pin,
          upiId: upiCheck.upiId,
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
              {trip.isDemo ? ' · Demo workspace' : ''}
            </p>
            <h1 className="mt-1 font-serif text-2xl font-semibold text-[#141413] sm:text-3xl">
              {trip.name}
            </h1>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onEnterViewOnly}
            className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-4 text-sm font-medium text-[#141413] hover:bg-[#F3F1EA]"
          >
            <Eye className="mr-2 size-4" strokeWidth={1.5} />
            View Only
          </Button>
        </div>

        {trip.isDemo ? (
          <div className="mt-6 flex flex-col gap-4">
            <p className="text-sm text-ink-secondary">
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
                  className="min-h-[48px] justify-start gap-2 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-3 text-sm font-medium text-[#141413] hover:border-[#141413] hover:bg-[#F3F1EA]"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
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
                <span className="label-kicker">Sign in as existing member</span>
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
                          'inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border px-3 text-sm font-medium transition-colors',
                          active
                            ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                            : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413] hover:border-[#C9C6BC]',
                        )}
                      >
                        <KeyRound className="size-4" strokeWidth={1.5} />
                        <span>{p.name}</span>
                        {p.role === 'host' && (
                          <span className="text-xs text-ink-muted">Host</span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {unclaimedParticipants.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="label-kicker">Claim an unclaimed profile</span>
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
                          'inline-flex min-h-[44px] items-center gap-2 rounded-[8px] border px-3 text-sm font-medium transition-colors',
                          active
                            ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                            : 'border-[#E6E4DD] bg-[#FAF9F6] text-[#141413] hover:border-[#C9C6BC]',
                        )}
                      >
                        <UserCheck className="size-4" strokeWidth={1.5} />
                        <span>{p.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#E6E4DD] pt-4">
              <span className="text-sm text-ink-secondary">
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
                  'min-h-[44px] rounded-[8px] px-4 text-sm font-medium',
                  mode.kind === 'join'
                    ? 'bg-[#141413] text-[#FFFFFF]'
                    : 'border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] hover:bg-[#F3F1EA]',
                )}
              >
                <UserPlus className="mr-2 size-4" strokeWidth={1.5} />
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
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="gate-join-name" className="text-sm font-medium">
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
                  <UpiIdInput
                    id="gate-upi"
                    label="UPI ID"
                    optional
                    value={upiInput}
                    onChange={(next) => {
                      setUpiInput(next)
                      if (upiSubmitError) setUpiSubmitError(null)
                    }}
                    submitError={upiSubmitError}
                  />
                )}

                <div className="flex flex-col gap-2">
                  <Label htmlFor="gate-pin" className="text-sm font-medium">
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
                  className="min-h-[44px] rounded-[8px] bg-[#141413] text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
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
