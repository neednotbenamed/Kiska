import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from 'convex/react'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Copy,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RollingLabelButton } from '@/components/kiska/motion/RollingLabelButton'
import { SlidingSegmentedControl } from '@/components/kiska/motion/SlidingSegmentedControl'
import { buildRoomShareUrl, copyTextToClipboard } from '@/lib/clipboard'
import { extractErrorMessage, formatRoomKey } from '@/lib/format'
import type { WorkspaceParticipant, WorkspaceTrip } from '@/lib/types'
import { cn } from '@/lib/utils'

interface WorkspaceHeaderProps {
  trip: WorkspaceTrip
  participants: WorkspaceParticipant[]
  currentParticipant: WorkspaceParticipant | null
  sessionToken?: string
  expenseCount: number
  remainingTransfersCount: number
  onOpenSwitchUser: () => void
  onOpenManageFriends: () => void
  onOpenAddExpense: () => void
  onDemoPerspectiveSwitched: (token: string) => void
}

interface SettlementStatusMeta {
  dotClass: string
  textClass: string
  label: string
}

function getSettlementStatusMeta(
  expenseCount: number,
  remainingTransfersCount: number,
): SettlementStatusMeta {
  if (expenseCount === 0) {
    return {
      dotClass: 'bg-[#C9C6BC]',
      textClass: 'text-ink-muted',
      label: 'No expenses yet',
    }
  }
  if (remainingTransfersCount > 0) {
    return {
      dotClass: 'bg-[#B45309]',
      textClass: 'text-ink-secondary',
      label: 'Not yet settled',
    }
  }
  return {
    dotClass: 'bg-[#0F6E4A]',
    textClass: 'text-[#0F6E4A]',
    label: 'Settled',
  }
}

function TripTitleEditor({
  titleDraft,
  saving,
  compact,
  onChangeDraft,
  onSubmit,
}: {
  titleDraft: string
  saving: boolean
  compact: boolean
  onChangeDraft: (next: string) => void
  onSubmit: (e: React.FormEvent) => void
}) {
  return (
    <form
      onSubmit={onSubmit}
      className={cn(
        'flex items-center gap-2',
        compact && 'min-w-0 flex-1',
      )}
    >
      <Input
        value={titleDraft}
        onChange={(e) => onChangeDraft(e.target.value)}
        maxLength={80}
        autoFocus
        className={cn(
          'rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-serif text-base font-semibold',
          compact ? 'h-11 min-w-0 flex-1' : 'h-9 w-52',
        )}
      />
      <Button
        type="submit"
        size="sm"
        disabled={saving}
        className={cn(
          'rounded-[8px] bg-[#141413] px-3 text-[#FFFFFF]',
          compact ? 'min-h-[44px] min-w-[44px]' : 'min-h-[36px]',
        )}
      >
        <Check className="size-4" strokeWidth={1.5} />
      </Button>
    </form>
  )
}

export function WorkspaceHeader({
  trip,
  participants,
  currentParticipant,
  sessionToken,
  expenseCount,
  remainingTransfersCount,
  onOpenSwitchUser,
  onOpenManageFriends,
  onOpenAddExpense,
  onDemoPerspectiveSwitched,
}: WorkspaceHeaderProps) {
  const updateTripName = useMutation(api.trips.updateTripName)
  const switchDemo = useMutation(api.auth.switchDemoPerspective)
  const resetDemo = useMutation(api.demo.resetArunachalDemoTrip)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(trip.name)
  const [savingTitle, setSavingTitle] = useState(false)
  const [resettingDemo, setResettingDemo] = useState(false)
  const [pendingSwitch, setPendingSwitch] = useState<{
    fromId: string | undefined
    toId: string
  } | null>(null)

  if (pendingSwitch && currentParticipant?._id !== pendingSwitch.fromId) {
    setPendingSwitch(null)
  }

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(formatRoomKey(trip.code))
    if (!ok) {
      toast.error('Clipboard copy unavailable')
    }
    return ok
  }

  const handleCopyShareLink = async () => {
    const ok = await copyTextToClipboard(buildRoomShareUrl(trip.code))
    if (!ok) {
      toast.error('Clipboard copy unavailable')
    }
    return ok
  }

  const handleSaveTitle = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!sessionToken || !titleDraft.trim()) {
      setEditingTitle(false)
      return
    }
    try {
      setSavingTitle(true)
      await updateTripName({
        code: trip.code,
        sessionToken,
        name: titleDraft,
      })
      setEditingTitle(false)
      toast.success('Trip title updated')
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not rename trip'))
    } finally {
      setSavingTitle(false)
    }
  }

  const handleDemoSwitch = async (nextParticipantId: string) => {
    const activeNow = pendingSwitch?.toId ?? currentParticipant?._id
    if (nextParticipantId === activeNow) return
    setPendingSwitch({
      fromId: currentParticipant?._id,
      toId: nextParticipantId,
    })
    try {
      const res = await switchDemo({
        code: trip.code,
        participantId: nextParticipantId as Id<'participants'>,
      })
      onDemoPerspectiveSwitched(res.sessionToken)
    } catch (err) {
      setPendingSwitch(null)
      toast.error(extractErrorMessage(err, 'Could not switch perspective'))
    }
  }

  const handleResetDemo = async () => {
    try {
      setResettingDemo(true)
      setPendingSwitch(null)
      const res = await resetDemo({})
      onDemoPerspectiveSwitched(res.sessionToken)
      toast.success('Demo reset to initial state', { duration: 1500 })
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not reset demo room'))
    } finally {
      setResettingDemo(false)
    }
  }

  const formattedCode = formatRoomKey(trip.code)
  const statusMeta = getSettlementStatusMeta(
    expenseCount,
    remainingTransfersCount,
  )
  const activeDemoId = pendingSwitch?.toId ?? currentParticipant?._id ?? ''
  const demoOptions = participants.map((p) => ({
    value: p._id,
    label: p.name,
  }))
  const canEditTitle = Boolean(editingTitle && currentParticipant && sessionToken)

  return (
    <>
      <header className="z-40 border-b border-[#E6E4DD] bg-[#FAF9F6]/95 backdrop-blur-xs md:sticky md:top-0">
        {/* Desktop Header */}
        <div className="mx-auto hidden max-w-6xl items-center justify-between gap-3 px-6 py-3 md:flex">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/"
              aria-label="Back to Home"
              className="inline-flex min-h-[36px] shrink-0 items-center gap-2 rounded-[8px] px-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-[#F3F1EA] hover:text-[#141413]"
            >
              <ArrowLeft className="size-4" strokeWidth={1.5} />
              <span className="hidden lg:inline">Rooms</span>
            </Link>

            <span className="text-[#E6E4DD]" aria-hidden="true">
              /
            </span>

            {canEditTitle ? (
              <TripTitleEditor
                titleDraft={titleDraft}
                saving={savingTitle}
                compact={false}
                onChangeDraft={setTitleDraft}
                onSubmit={handleSaveTitle}
              />
            ) : (
              <div className="flex min-w-0 items-center gap-1">
                <h1 className="truncate font-serif text-xl font-semibold text-[#141413]">
                  {trip.name}
                </h1>
                {currentParticipant && (
                  <button
                    type="button"
                    aria-label="Edit trip title"
                    onClick={() => {
                      setTitleDraft(trip.name)
                      setEditingTitle(true)
                    }}
                    className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-[#F3F1EA] hover:text-[#141413]"
                  >
                    <Pencil className="size-4" strokeWidth={1.5} />
                  </button>
                )}
              </div>
            )}

            <span
              data-testid="trip-status-indicator"
              className={cn(
                'inline-flex shrink-0 items-center gap-2 pl-1 text-xs font-medium whitespace-nowrap',
                statusMeta.textClass,
              )}
            >
              <span
                className={cn('size-1.5 rounded-full', statusMeta.dotClass)}
                aria-hidden="true"
              />
              <span>{statusMeta.label}</span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <RollingLabelButton
              idleLabel={formattedCode}
              copiedLabel="Copied"
              title="Copy Room Key"
              idleIcon={<Copy className="size-4 text-ink-muted" strokeWidth={1.5} />}
              onAction={handleCopyCode}
              className="border border-[#E6E4DD] bg-[#FFFFFF] font-mono tracking-wider text-[#141413] tabular-nums hover:bg-[#F3F1EA]"
            />

            <RollingLabelButton
              idleLabel="Share"
              copiedLabel="Copied"
              title="Copy Share Link"
              idleIcon={<Link2 className="size-4 text-ink-muted" strokeWidth={1.5} />}
              onAction={handleCopyShareLink}
              className="border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] hover:bg-[#F3F1EA]"
            />

            <button
              type="button"
              onClick={onOpenSwitchUser}
              className="inline-flex min-h-[36px] max-w-[200px] items-center gap-2 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F3F1EA]"
            >
              <span
                className="size-2 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    currentParticipant?.avatarColor ?? 'rgba(20,20,19,0.4)',
                }}
                aria-hidden="true"
              />
              <span className="truncate">
                {currentParticipant
                  ? `${currentParticipant.name} · Switch`
                  : 'View Only · Sign In'}
              </span>
              <ArrowLeftRight
                className="size-4 shrink-0 text-ink-muted"
                strokeWidth={1.5}
              />
            </button>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenManageFriends}
              className="min-h-[36px] rounded-[8px] border-[#E6E4DD] bg-[#F3F1EA] px-3 text-xs font-medium text-[#141413] hover:bg-[#E6E4DD]"
            >
              <Users
                className="mr-2 size-4 text-ink-secondary"
                strokeWidth={1.5}
              />
              <span>Friends</span>
            </Button>

            {currentParticipant && (
              <Button
                type="button"
                onClick={onOpenAddExpense}
                className="min-h-[36px] rounded-[8px] bg-[#141413] px-4 text-xs font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
              >
                <Plus className="mr-1 size-4" strokeWidth={1.5} />
                Add expense
              </Button>
            )}
          </div>
        </div>

        {/* Mobile Header */}
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <Link
                to="/"
                aria-label="Back to Home"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-ink-secondary transition-colors hover:bg-[#F3F1EA] hover:text-[#141413]"
              >
                <ArrowLeft className="size-4" strokeWidth={1.5} />
              </Link>

              {canEditTitle ? (
                <TripTitleEditor
                  titleDraft={titleDraft}
                  saving={savingTitle}
                  compact={true}
                  onChangeDraft={setTitleDraft}
                  onSubmit={handleSaveTitle}
                />
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <h1 className="truncate font-serif text-base font-semibold leading-tight text-[#141413]">
                      {trip.name}
                    </h1>
                    <span
                      data-testid="trip-status-indicator-mobile"
                      className={cn(
                        'inline-flex items-center gap-1 text-xs font-medium',
                        statusMeta.textClass,
                      )}
                    >
                      <span
                        className={cn('size-1.5 rounded-full', statusMeta.dotClass)}
                        aria-hidden="true"
                      />
                      <span>{statusMeta.label}</span>
                    </span>
                  </div>
                  {currentParticipant && (
                    <button
                      type="button"
                      aria-label="Edit trip title"
                      onClick={() => {
                        setTitleDraft(trip.name)
                        setEditingTitle(true)
                      }}
                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#F3F1EA] hover:text-[#141413]"
                    >
                      <Pencil className="size-4" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenManageFriends}
              className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#F3F1EA] px-3 text-xs font-medium text-[#141413]"
            >
              <Users
                className="mr-1 size-4 text-ink-secondary"
                strokeWidth={1.5}
              />
              <span>Friends</span>
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <RollingLabelButton
              idleLabel={formattedCode}
              copiedLabel="Copied"
              title="Copy Room Key"
              idleIcon={<Copy className="size-4 text-ink-muted" strokeWidth={1.5} />}
              onAction={handleCopyCode}
              className="min-h-[44px] shrink-0 border border-[#E6E4DD] bg-[#FFFFFF] font-mono tracking-wider text-[#141413] tabular-nums"
            />

            <RollingLabelButton
              idleLabel="Share"
              copiedLabel="Copied"
              title="Copy Share Link"
              idleIcon={<Link2 className="size-4 text-ink-muted" strokeWidth={1.5} />}
              onAction={handleCopyShareLink}
              className="min-h-[44px] shrink-0 border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413]"
            />

            <button
              type="button"
              aria-label={
                currentParticipant
                  ? `Switch member (${currentParticipant.name})`
                  : 'View Only · Sign In'
              }
              onClick={onOpenSwitchUser}
              className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-medium text-[#141413]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      currentParticipant?.avatarColor ?? 'rgba(20,20,19,0.4)',
                  }}
                  aria-hidden="true"
                />
                <span className="truncate">
                  {currentParticipant ? currentParticipant.name : 'View Only'}
                </span>
              </span>
              <ArrowLeftRight
                className="size-4 shrink-0 text-ink-muted"
                strokeWidth={1.5}
              />
            </button>
          </div>
        </div>

        {/* Demo Mode Perspective Switcher */}
        {trip.isDemo && (
          <div className="border-t border-[#E6E4DD] bg-[#F3F1EA]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 md:flex-nowrap">
              <div className="order-1 flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 md:mr-auto md:flex-initial">
                <span className="label-kicker">
                  Demo mode · Perspective switcher
                </span>
                <span
                  data-testid="demo-pin-cue"
                  className="text-xs text-ink-muted tabular-nums"
                >
                  Demo PIN: 1111
                </span>
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={resettingDemo}
                onClick={handleResetDemo}
                className="order-2 min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-medium text-[#141413] hover:bg-[#FAF9F6] md:order-3 md:min-h-[36px]"
              >
                <RotateCcw
                  className="mr-2 size-4 text-ink-secondary"
                  strokeWidth={1.5}
                />
                {resettingDemo ? 'Resetting...' : 'Reset demo'}
              </Button>

              <div className="order-3 w-full md:order-2 md:w-auto">
                <SlidingSegmentedControl
                  ariaLabel="Demo friend perspective switcher"
                  roleMode="group"
                  indicatorTone="charcoal"
                  className="w-fit max-w-full overflow-x-auto bg-[#FFFFFF]"
                  value={activeDemoId}
                  onChange={handleDemoSwitch}
                  options={demoOptions}
                />
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Docked Action Bar (zero content occlusion) */}
      {currentParticipant && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E6E4DD] bg-[#FAF9F6]/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-sm md:hidden">
          <Button
            type="button"
            onClick={onOpenAddExpense}
            className="min-h-[44px] w-full rounded-[8px] bg-[#141413] px-4 text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
          >
            <Plus className="mr-2 size-4" strokeWidth={1.5} />
            Add expense
          </Button>
        </div>
      )}
    </>
  )
}
