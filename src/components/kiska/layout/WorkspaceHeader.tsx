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
  }

  const handleCopyShareLink = async () => {
    const url = buildRoomShareUrl(trip.code)
    const ok = await copyTextToClipboard(url)
    if (ok) {
      toast.success('Copied share link')
    } else {
      toast.error('Clipboard copy unavailable')
    }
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

  return (
    <>
      <header className="z-40 border-b border-[#E6E4DD] bg-[#FAF9F6]/95 backdrop-blur-xs md:sticky md:top-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:flex-nowrap lg:py-3">
          {/* Left: Home, Editable Title, Live Sync, Key & Share Link */}
          <div className="flex min-w-0 flex-wrap items-center gap-2 lg:flex-nowrap">
            <Link
              to="/"
              aria-label="Back to Home"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[8px] px-2 text-sm font-semibold text-[#141413]/75 transition-colors hover:bg-[#F3F1EA] hover:text-[#141413]"
            >
              <ArrowLeft className="size-4" />
              <span className="hidden xl:inline">Rooms</span>
            </Link>

            <span className="text-[#E6E4DD]" aria-hidden="true">
              /
            </span>

            {editingTitle && currentParticipant && sessionToken ? (
              <form onSubmit={handleSaveTitle} className="flex items-center gap-1.5">
                <Input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  maxLength={80}
                  autoFocus
                  className="h-10 w-44 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-serif text-base font-semibold sm:w-60"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingTitle}
                  className="min-h-[40px] rounded-[8px] bg-[#141413] px-3 text-[#FFFFFF]"
                >
                  <Check className="size-4" />
                </Button>
              </form>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate font-serif text-lg font-bold text-[#141413] sm:text-xl">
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
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#141413]/50 hover:bg-[#F3F1EA] hover:text-[#141413]"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                )}
              </div>
            )}

            <span className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E6E4DD] bg-[#F3F1EA] px-2.5 py-1 text-xs font-semibold text-[#141413] sm:inline-flex">
              <span className="size-2 rounded-full bg-[#0F6E4A]" aria-hidden="true" />
              <span>Live Sync</span>
            </span>

            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy Room Key"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-2.5 font-mono text-xs font-semibold tracking-wider text-[#141413] tabular-nums transition-colors hover:bg-[#F3F1EA] lg:min-h-[38px]"
            >
              <span>{formatRoomKey(trip.code)}</span>
              <Copy className="size-3.5 text-[#141413]/60" />
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              title="Copy Share Link"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#F3F1EA] lg:min-h-[38px]"
            >
              <Link2 className="size-3.5 text-[#141413]/60" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>

          {/* Right: Active User, Friends, Add Expense */}
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 lg:shrink-0">
            <button
              type="button"
              onClick={onOpenSwitchUser}
              className="inline-flex min-h-[44px] min-w-0 max-w-full items-center gap-2 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#F3F1EA] lg:min-h-[38px]"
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
              <ArrowLeftRight className="size-3.5 shrink-0 text-[#141413]/60" />
            </button>

            <Button
              type="button"
              variant="outline"
              onClick={onOpenManageFriends}
              className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#F3F1EA] px-3 text-sm font-semibold text-[#141413] hover:bg-[#E6E4DD]/60 lg:min-h-[38px]"
            >
              <Users className="mr-1.5 size-4 text-[#141413]/75" />
              <span>Friends</span>
            </Button>

            {currentParticipant && (
              <Button
                type="button"
                onClick={onOpenAddExpense}
                className="hidden min-h-[38px] rounded-[8px] bg-[#141413] px-3.5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#141413]/90 md:inline-flex"
              >
                <Plus className="mr-1.5 size-4" />
                Add Expense
              </Button>
            )}
          </div>
        </div>

        {/* Quiet Demo Perspective Switcher */}
        {trip.isDemo && (
          <div className="border-t border-[#E6E4DD] bg-[#F3F1EA]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
              <span className="label-kicker">
                Demo Mode · 1-Click Perspective Switcher
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {participants.map((p) => {
                  const active = currentParticipant?._id === p._id
                  return (
                    <button
                      key={p._id}
                      type="button"
                      disabled={switchingDemoId === p._id}
                      onClick={() => handleDemoSwitch(p._id)}
                      className={cn(
                        'min-h-[44px] rounded-[8px] border px-3 text-xs font-semibold transition-colors md:min-h-[34px]',
                        active
                          ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                          : 'border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] hover:border-[#141413]/40',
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

      {/* Mobile Sticky Primary Add Expense Pill */}
      {currentParticipant && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 md:hidden">
          <Button
            type="button"
            onClick={onOpenAddExpense}
            className="min-h-[48px] w-full max-w-xs rounded-full bg-[#141413] px-6 text-sm font-semibold text-[#FFFFFF] shadow-sm hover:bg-[#141413]/90"
          >
            <Plus className="mr-2 size-4" />
            Add Expense
          </Button>
        </div>
      )}
    </>
  )
}
