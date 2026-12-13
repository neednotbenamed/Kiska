import { useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { KeyRound, RotateCcw, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { validateOptionalUpiId } from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ResponsiveSheet } from '@/components/kiska/ResponsiveSheet'
import { UpiIdInput } from '@/components/kiska/UpiIdInput'
import { extractErrorMessage } from '@/lib/format'
import type { WorkspaceParticipant, WorkspaceTrip } from '@/lib/types'

interface ManageFriendsDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trip: WorkspaceTrip
  participants: WorkspaceParticipant[]
  currentParticipant: WorkspaceParticipant | null
  sessionToken?: string
}

export function ManageFriendsDrawer(props: ManageFriendsDrawerProps) {
  if (!props.open) return null
  return (
    <ManageFriendsInner
      key={props.currentParticipant?._id ?? 'anon'}
      {...props}
    />
  )
}

function ManageFriendsInner({
  open,
  onOpenChange,
  trip,
  participants,
  currentParticipant,
  sessionToken,
}: ManageFriendsDrawerProps) {
  const addManual = useMutation(api.participants.addManualParticipant)
  const updateUpi = useAction(api.participants.updateOwnUpiDetails)
  const hostResetPin = useMutation(api.participants.hostResetParticipantPin)
  const deleteFriend = useMutation(api.participants.deleteParticipant)

  const [newName, setNewName] = useState('')
  const [newUpi, setNewUpi] = useState('')
  const [newUpiError, setNewUpiError] = useState<string | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const [myUpi, setMyUpi] = useState(() => currentParticipant?.upiId ?? '')
  const [myUpiError, setMyUpiError] = useState<string | null>(null)
  const [myPin, setMyPin] = useState('')
  const [upiError, setUpiError] = useState<string | null>(null)
  const [savingUpi, setSavingUpi] = useState(false)

  const [confirmResetId, setConfirmResetId] =
    useState<Id<'participants'> | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault()
    setAddError(null)
    setNewUpiError(null)
    if (!sessionToken) {
      setAddError('Sign in to add friends')
      return
    }
    if (!newName.trim()) {
      setAddError('Enter a name')
      return
    }
    const upiCheck = validateOptionalUpiId(newUpi)
    if (!upiCheck.ok) {
      setNewUpiError(upiCheck.message)
      return
    }

    try {
      setAdding(true)
      const res = await addManual({
        code: trip.code,
        sessionToken,
        name: newName,
        upiId: upiCheck.upiId,
      })
      toast.success(`Added ${res.participant.name}`)
      setNewName('')
      setNewUpi('')
    } catch (err) {
      setAddError(extractErrorMessage(err, 'Could not add friend'))
    } finally {
      setAdding(false)
    }
  }

  const handleSaveMyUpi = async (e: React.FormEvent) => {
    e.preventDefault()
    setUpiError(null)
    setMyUpiError(null)
    if (!sessionToken || !currentParticipant) return
    const upiCheck = validateOptionalUpiId(myUpi)
    if (!upiCheck.ok) {
      setMyUpiError(upiCheck.message)
      return
    }
    if (!/^\d{4}$/.test(myPin)) {
      setUpiError('Enter your 4-digit PIN to update UPI details')
      return
    }

    try {
      setSavingUpi(true)
      await updateUpi({
        code: trip.code,
        sessionToken,
        pin: myPin,
        upiId: upiCheck.upiId ?? '',
      })
      setMyPin('')
      toast.success('Updated payout UPI details')
    } catch (err) {
      setUpiError(extractErrorMessage(err, 'Could not update UPI details'))
    } finally {
      setSavingUpi(false)
    }
  }

  const handleResetPin = async (targetId: Id<'participants'>) => {
    if (!sessionToken) return
    try {
      setBusyId(targetId)
      const res = await hostResetPin({
        code: trip.code,
        sessionToken,
        targetParticipantId: targetId,
      })
      setConfirmResetId(null)
      toast.success(`Reset PIN for ${res.participant.name} (now unclaimed)`)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not reset PIN'))
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteFriend = async (target: WorkspaceParticipant) => {
    if (!sessionToken) return
    try {
      setBusyId(target._id)
      await deleteFriend({
        code: trip.code,
        sessionToken,
        targetParticipantId: target._id,
      })
      toast.success(`Removed ${target.name}`)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not remove friend'))
    } finally {
      setBusyId(null)
    }
  }

  const isHost = currentParticipant?.role === 'host'

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Trip Friends"
      description="Manage members, claim status, and PIN-protected UPI payout handles."
    >
      <div className="flex flex-col gap-6">
        {/* Roster */}
        <section className="flex flex-col gap-3">
          <h3 className="label-kicker">
            Roster ({participants.length})
          </h3>

          <div className="divide-y divide-[#E6E4DD] rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
            {participants.map((p) => {
              const isSelf = currentParticipant?._id === p._id
              const canReset =
                isHost && !isSelf && p.isClaimed && p.role !== 'host'
              const canDelete = Boolean(sessionToken) && p.role !== 'host'

              return (
                <div
                  key={p._id}
                  className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif text-base font-semibold text-[#141413]">
                        {p.name}
                      </span>
                      {p.role === 'host' && (
                        <span className="rounded-[6px] bg-[#F3F1EA] px-2 py-0.5 text-xs font-medium text-ink-secondary">
                          Host
                        </span>
                      )}
                      {p.isClaimed ? (
                        <span className="rounded-[6px] bg-[#ECF7F2] px-2 py-0.5 text-xs font-medium text-[#0F6E4A]">
                          Claimed
                        </span>
                      ) : (
                        <span className="rounded-[6px] bg-[#FEF3C7] px-2 py-0.5 text-xs font-medium text-[#B45309]">
                          Unclaimed
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-ink-muted tabular-nums">
                      {p.upiId ? `UPI ID: ${p.upiId}` : 'UPI not set'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canReset &&
                      (confirmResetId === p._id ? (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === p._id}
                            onClick={() => handleResetPin(p._id)}
                            className="min-h-[36px] rounded-[8px] bg-[#C2412D] px-3 text-xs font-medium text-[#FFFFFF]"
                          >
                            Confirm Reset
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmResetId(null)}
                            className="min-h-[36px] rounded-[8px] border-[#E6E4DD] px-3 text-xs"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmResetId(p._id)}
                          className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-3 text-xs font-medium text-[#141413] md:min-h-[36px]"
                        >
                          <RotateCcw className="mr-1 size-4" strokeWidth={1.5} />
                          Reset PIN
                        </Button>
                      ))}

                    {canDelete && (
                      <button
                        type="button"
                        disabled={busyId === p._id}
                        aria-label={`Delete ${p.name}`}
                        onClick={() => handleDeleteFriend(p)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] border border-[#E6E4DD] text-ink-muted transition-colors hover:border-[#C2412D] hover:bg-[#FDF1EE] hover:text-[#C2412D] md:min-h-[36px] md:min-w-[36px]"
                      >
                        <Trash2 className="size-4" strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Add Friend Manually */}
        {sessionToken && (
          <form
            onSubmit={handleAddFriend}
            className="flex flex-col gap-3 rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="size-4 text-[#141413]" strokeWidth={1.5} />
              <h3 className="font-serif text-base font-semibold text-[#141413]">
                Add Friend Manually
              </h3>
            </div>
            <p className="text-xs text-ink-secondary">
              Adds an unclaimed profile mid-trip without modifying past expense snapshots
            </p>

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="manual-friend-name" className="text-xs font-medium">
                  Name
                </Label>
                <Input
                  id="manual-friend-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Diya"
                  maxLength={60}
                  className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
                />
              </div>

              <UpiIdInput
                id="manual-friend-upi"
                label="UPI ID"
                optional
                value={newUpi}
                onChange={(next) => {
                  setNewUpi(next)
                  if (newUpiError) setNewUpiError(null)
                }}
                submitError={newUpiError}
              />
            </div>

            {addError && (
              <p role="alert" className="text-xs font-medium text-[#C2412D]">
                {addError}
              </p>
            )}

            <Button
              type="submit"
              disabled={adding}
              className="min-h-[44px] rounded-[8px] bg-[#141413] text-xs font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
            >
              {adding ? 'Adding...' : 'Add Unclaimed Friend'}
            </Button>
          </form>
        )}

        {/* My UPI Payout Details */}
        {currentParticipant && sessionToken && (
          <form
            onSubmit={handleSaveMyUpi}
            className="flex flex-col gap-3 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-4"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-[#141413]" strokeWidth={1.5} />
              <h3 className="font-serif text-base font-semibold text-[#141413]">
                My UPI Payout Details
              </h3>
            </div>
            <p className="text-xs text-ink-secondary">
              PIN verification prevents peers from changing your payout QR
            </p>

            <UpiIdInput
              id="my-upi-input"
              label="UPI ID"
              optional
              value={myUpi}
              onChange={(next) => {
                setMyUpi(next)
                if (myUpiError) setMyUpiError(null)
              }}
              submitError={myUpiError}
              inputClassName="bg-[#FAF9F6]"
            />

            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="my-upi-pin" className="text-xs font-medium">
                  Confirm Your 4-Digit PIN
                </Label>
                {trip.isDemo && (
                  <span
                    data-testid="drawer-demo-pin-cue"
                    className="text-xs text-ink-muted tabular-nums"
                  >
                    Demo PIN: 1111
                  </span>
                )}
              </div>
              <Input
                id="my-upi-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={myPin}
                onChange={(e) =>
                  setMyPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="••••"
                className="h-10 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] font-mono tracking-[0.25em] tabular-nums"
              />
            </div>

            {upiError && (
              <p role="alert" className="text-xs font-medium text-[#C2412D]">
                {upiError}
              </p>
            )}

            <Button
              type="submit"
              variant="outline"
              disabled={savingUpi}
              className="min-h-[44px] rounded-[8px] border-[#141413] bg-[#FFFFFF] text-xs font-medium text-[#141413] hover:bg-[#F3F1EA]"
            >
              {savingUpi ? 'Updating...' : 'Save UPI Details'}
            </Button>
          </form>
        )}
      </div>
    </ResponsiveSheet>
  )
}
