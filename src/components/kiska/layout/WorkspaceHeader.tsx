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
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RollingLabelButton } from '@/components/kiska/motion/RollingLabelButton'
import { buildRoomShareUrl, copyTextToClipboard } from '@/lib/clipboard'
import { extractErrorMessage, formatRoomKey } from '@/lib/format'
import type { WorkspaceParticipant, WorkspaceTrip } from '@/lib/types'
import { cn } from '@/lib/utils'

interface WorkspaceHeaderProps {
  trip: WorkspaceTrip
  participants: WorkspaceParticipant[]
  currentParticipant: WorkspaceParticipant | null
  sessionToken?: string
  onOpenSwitchUser: () => void
  onOpenManageFriends: () => void
  onOpenAddExpense: () => void
  onDemoPerspectiveSwitched: (token: string) => void
}

export function WorkspaceHeader({
  trip,
  participants,
  currentParticipant,
  sessionToken,
  onOpenSwitchUser,
  onOpenManageFriends,
  onOpenAddExpense,
  onDemoPerspectiveSwitched,
}: WorkspaceHeaderProps) {
  const updateTripName = useMutation(api.trips.updateTripName)
  const switchDemo = useMutation(api.auth.switchDemoPerspective)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(trip.name)
  const [savingTitle, setSavingTitle] = useState(false)
  const [switchingDemoId, setSwitchingDemoId] = useState<string | null>(null)

  const handleCopyCode = async () => {
    const formatted = formatRoomKey(trip.code)
    const ok = await copyTextToClipboard(formatted)
    if (ok) {
      toast.success(`Copied room key ${formatted}`)
    } else {
      toast.error('Clipboard copy unavailable')
    }
    return ok
  }

  const handleCopyShareLink = async () => {
    const url = buildRoomShareUrl(trip.code)
    const ok = await copyTextToClipboard(url)
    if (ok) {
      toast.success('Copied share link')
    } else {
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

  const handleDemoSwitch = async (participantId: Id<'participants'>) => {
    try {
      setSwitchingDemoId(participantId)
      const res = await switchDemo({ code: trip.code, participantId })
      onDemoPerspectiveSwitched(res.sessionToken)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not switch perspective'))
    } finally {
      setSwitchingDemoId(null)
    }
  }

  const formattedCode = formatRoomKey(trip.code)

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

            {editingTitle && currentParticipant && sessionToken ? (
              <form onSubmit={handleSaveTitle} className="flex items-center gap-2">
                <Input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  maxLength={80}
                  autoFocus
                  className="h-9 w-52 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-serif text-base font-semibold"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingTitle}
                  className="min-h-[36px] rounded-[8px] bg-[#141413] px-3 text-[#FFFFFF]"
                >
                  <Check className="size-4" strokeWidth={1.5} />
                </Button>
              </form>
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

            <span className="hidden shrink-0 items-center gap-2 pl-1 text-xs font-medium text-ink-muted lg:inline-flex">
              <span className="size-1.5 rounded-full bg-[#0F6E4A]" aria-hidden="true" />
              <span>Live sync</span>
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
              <ArrowLeftRight className="size-4 shrink-0 text-ink-muted" strokeWidth={1.5} />
            </button>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenManageFriends}
              className="min-h-[36px] rounded-[8px] border-[#E6E4DD] bg-[#F3F1EA] px-3 text-xs font-medium text-[#141413] hover:bg-[#E6E4DD]"
            >
              <Users className="mr-2 size-4 text-ink-secondary" strokeWidth={1.5} />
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

        {/* Mobile Header (Two compact rows) */}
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

              {editingTitle && currentParticipant && sessionToken ? (
                <form
                  onSubmit={handleSaveTitle}
                  className="flex min-w-0 flex-1 items-center gap-2"
                >
                  <Input
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    maxLength={80}
                    autoFocus
                    className="h-11 min-w-0 flex-1 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-serif text-base font-semibold"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingTitle}
                    className="min-h-[44px] min-w-[44px] rounded-[8px] bg-[#141413] px-3 text-[#FFFFFF]"
                  >
                    <Check className="size-4" strokeWidth={1.5} />
                  </Button>
                </form>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-1">
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-[#0F6E4A]"
                    aria-label="Live sync"
                    title="Live sync"
                  />
                  <h1 className="truncate font-serif text-lg font-semibold text-[#141413]">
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
              <Users className="mr-1 size-4 text-ink-secondary" strokeWidth={1.5} />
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
              <ArrowLeftRight className="size-4 shrink-0 text-ink-muted" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Demo Mode Perspective Switcher */}
        {trip.isDemo && (
          <div className="border-t border-[#E6E4DD] bg-[#F3F1EA]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
              <span className="label-kicker">
                Demo mode · Perspective switcher
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {participants.map((p) => {
                  const active = currentParticipant?._id === p._id
                  return (
                    <button
                      key={p._id}
                      type="button"
                      disabled={switchingDemoId === p._id}
                      onClick={() => handleDemoSwitch(p._id)}
                      className={cn(
                        'min-h-[44px] rounded-[8px] border px-3 text-xs font-medium transition-colors md:min-h-[36px]',
                        active
                          ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                          : 'border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] hover:border-[#C9C6BC]',
                      )}
                    >
                      {p.name}
                    </button>
                  )
                })}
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
