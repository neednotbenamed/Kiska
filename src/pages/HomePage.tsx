import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import {
  ArrowRight,
  Compass,
  KeyRound,
  Plus,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  formatPaiseToINR,
  validateOptionalUpiId,
} from '../../shared/math'
import { api } from '../../convex/_generated/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { UpiIdInput } from '@/components/kiska/UpiIdInput'
import { RollingCurrency } from '@/components/kiska/motion/RollingCurrency'
import { useRecentRooms } from '@/hooks/useRecentRooms'
import { saveRoomSessionToken } from '@/hooks/useRoomSession'
import {
  extractErrorMessage,
  formatRoomKey,
  normalizeRoomKeyInput,
} from '@/lib/format'

const DEMO_HIDDEN_KEY = 'kiska_demo_hidden'

function readDemoHidden(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(DEMO_HIDDEN_KEY) === 'true'
  } catch {
    return false
  }
}

function persistDemoHidden(hidden: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (hidden) {
      window.localStorage.setItem(DEMO_HIDDEN_KEY, 'true')
    } else {
      window.localStorage.removeItem(DEMO_HIDDEN_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

function getSettlementBarState(
  settledPaise: number,
  totalToSettlePaise: number,
  remainingPaymentsCount: number,
  hasExpenses: boolean,
): { fillPercent: number; caption: string; isSettled: boolean } {
  const isSettled = remainingPaymentsCount === 0 && hasExpenses
  const fillPercent = isSettled
    ? 100
    : totalToSettlePaise > 0
      ? Math.min(100, Math.max(0, (settledPaise / totalToSettlePaise) * 100))
      : 0
  const caption = isSettled
    ? 'All payments settled'
    : totalToSettlePaise === 0
      ? 'No payments needed'
      : `${formatPaiseToINR(settledPaise)} of ${formatPaiseToINR(totalToSettlePaise)} settled`
  return { fillPercent, caption, isSettled }
}

export default function HomePage() {
  const navigate = useNavigate()
  const {
    recentCodes,
    addRecentRoom,
    removeRecentRoom,
    pruneMissingRooms,
    clearAllRooms,
  } = useRecentRooms()

  const createTrip = useMutation(api.trips.createTrip)
  const openDemoTrip = useMutation(api.demo.openArunachalDemoTrip)
  const resetDemoTrip = useMutation(api.demo.resetArunachalDemoTrip)
  const demoSummary = useQuery(api.demo.getDemoSummary)
  const recentSummaries = useQuery(
    api.trips.getTripsSummaryByCodes,
    recentCodes.length > 0 ? { codes: recentCodes } : 'skip',
  )

  useEffect(() => {
    if (recentSummaries === undefined) return
    pruneMissingRooms(recentSummaries.map((room) => room.code))
  }, [recentSummaries, pruneMissingRooms])

  const [tripName, setTripName] = useState('')
  const [hostName, setHostName] = useState('')
  const [upiInput, setUpiInput] = useState('')
  const [pin, setPin] = useState('')
  const [upiSubmitError, setUpiSubmitError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const [joinCode, setJoinCode] = useState('')
  const [joinError, setJoinError] = useState<string | null>(null)
  const [launchingDemo, setLaunchingDemo] = useState(false)
  const [resettingDemo, setResettingDemo] = useState(false)
  const [isDemoHidden, setIsDemoHidden] = useState<boolean>(() =>
    readDemoHidden(),
  )

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateError(null)
    setUpiSubmitError(null)

    if (!tripName.trim()) {
      setCreateError('Enter a trip name')
      return
    }
    if (!hostName.trim()) {
      setCreateError('Enter your name')
      return
    }
    if (!/^\d{4}$/.test(pin)) {
      setCreateError('Enter a 4-digit numeric PIN')
      return
    }
    const upiCheck = validateOptionalUpiId(upiInput)
    if (!upiCheck.ok) {
      setUpiSubmitError(upiCheck.message)
      return
    }

    try {
      setCreating(true)
      const created = await createTrip({
        name: tripName,
        hostName,
        pin,
        upiId: upiCheck.upiId,
      })
      saveRoomSessionToken(created.code, created.sessionToken)
      addRecentRoom(created.code)
      toast.success(`Created room ${formatRoomKey(created.code)}`)
      navigate(`/r/${created.code}`)
    } catch (err) {
      setCreateError(extractErrorMessage(err, 'Could not create trip room'))
    } finally {
      setCreating(false)
    }
  }

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault()
    setJoinError(null)
    const clean = normalizeRoomKeyInput(joinCode)
    if (clean.length !== 6) {
      setJoinError('Enter the 6-character room key (e.g. K7M4PX)')
      return
    }
    addRecentRoom(clean)
    navigate(`/r/${clean}`)
  }

  const handleLaunchDemo = async () => {
    try {
      setLaunchingDemo(true)
      const demo = await openDemoTrip({})
      saveRoomSessionToken(demo.code, demo.sessionToken)
      addRecentRoom(demo.code)
      navigate(`/r/${demo.code}`)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not launch Arunachal demo'))
    } finally {
      setLaunchingDemo(false)
    }
  }

  const handleResetDemo = async () => {
    try {
      setResettingDemo(true)
      const res = await resetDemoTrip({})
      saveRoomSessionToken(res.code, res.sessionToken)
      toast.success('Demo reset to initial state', { duration: 1500 })
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not reset demo room'))
    } finally {
      setResettingDemo(false)
    }
  }

  const handleClearAll = () => {
    clearAllRooms()
    setIsDemoHidden(true)
    persistDemoHidden(true)
    toast.success('Cleared recent rooms and demo', { duration: 1500 })
  }

  const handleRestoreDemo = () => {
    setIsDemoHidden(false)
    persistDemoHidden(false)
  }

  const demoProgress = demoSummary
    ? getSettlementBarState(
        demoSummary.settledPaise,
        demoSummary.totalToSettlePaise,
        demoSummary.remainingPaymentsCount,
        demoSummary.expenseCount > 0,
      )
    : { fillPercent: 0, caption: '', isSettled: false }

  return (
    <div className="min-h-[100dvh] bg-transparent text-[#141413]">
      <header className="border-b border-[#E6E4DD] bg-[#FAF9F6]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <span className="font-serif text-2xl font-semibold tracking-tight text-[#141413]">
            Kiska
          </span>
          <span className="label-kicker">INR · Paise-exact ledger</span>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="max-w-[65ch]">
          <p className="label-kicker">Group expense splitter</p>
          <h1 className="mt-1 font-serif text-4xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
            Split every trip down to the paisa
          </h1>
          <p className="mt-2 text-base text-ink-secondary">
            Track equal bills, shared cabs, and itemized restaurant receipts with per-item GST, then settle in minimum UPI payments.
          </p>
        </section>

        <section
          aria-label="Workspace launcher"
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
        >
          {/* Left Column — Create a Trip Room */}
          <form
            onSubmit={handleCreateRoom}
            className="flex flex-col justify-between gap-6 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 lg:col-span-7"
          >
            <div className="flex flex-col gap-5">
              <div className="border-b border-[#E6E4DD] pb-4">
                <h2 className="font-serif text-2xl font-semibold text-[#141413]">
                  Create a trip room
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Start a live room and share the 6-character key with your group
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <Label
                    htmlFor="create-trip-name"
                    className="text-sm font-medium text-[#141413]"
                  >
                    Trip Name
                  </Label>
                  <Input
                    id="create-trip-name"
                    value={tripName}
                    onChange={(e) => setTripName(e.target.value)}
                    placeholder="Arunachal Pradesh Trip"
                    maxLength={80}
                    className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] text-base"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label
                    htmlFor="create-host-name"
                    className="text-sm font-medium text-[#141413]"
                  >
                    Your Name
                  </Label>
                  <Input
                    id="create-host-name"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="Aarav"
                    maxLength={60}
                    className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] text-base"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label
                    htmlFor="create-host-pin"
                    className="text-sm font-medium text-[#141413]"
                  >
                    4-Digit PIN
                  </Label>
                  <Input
                    id="create-host-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) =>
                      setPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-mono text-base tracking-[0.25em] tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <UpiIdInput
                    id="create-host-upi"
                    label="UPI ID"
                    optional
                    value={upiInput}
                    onChange={(next) => {
                      setUpiInput(next)
                      if (upiSubmitError) setUpiSubmitError(null)
                    }}
                    submitError={upiSubmitError}
                    inputClassName="text-base"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {createError && (
                <p role="alert" className="text-sm font-medium text-[#C2412D]">
                  {createError}
                </p>
              )}
              <Button
                type="submit"
                disabled={creating}
                className="min-h-[44px] w-full rounded-[8px] bg-[#141413] text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90 sm:w-fit sm:px-6"
              >
                <Plus className="mr-2 size-4" strokeWidth={1.5} />
                {creating ? 'Creating Room...' : 'Create Room'}
              </Button>
            </div>
          </form>

          {/* Right Column — Join Existing Room + Sample Ledger Card */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <form
              onSubmit={handleJoinRoom}
              className="flex flex-col gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6"
            >
              <div className="border-b border-[#E6E4DD] pb-3">
                <h2 className="font-serif text-2xl font-semibold text-[#141413]">
                  Join existing room
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Enter the 6-character key shared by your trip host
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="join-room-key"
                  className="text-sm font-medium text-[#141413]"
                >
                  Room Key
                </Label>
                <Input
                  id="join-room-key"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinError(null)
                    setJoinCode(normalizeRoomKeyInput(e.target.value))
                  }}
                  placeholder="K7M4PX"
                  maxLength={7}
                  className="h-12 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] text-center font-mono text-xl font-semibold tracking-[0.22em] text-[#141413] uppercase tabular-nums"
                />
                <p className="text-xs text-ink-muted">
                  Dashes and spaces are stripped automatically
                </p>
              </div>

              {joinError && (
                <p role="alert" className="text-sm font-medium text-[#C2412D]">
                  {joinError}
                </p>
              )}

              <Button
                type="submit"
                variant="outline"
                className="min-h-[44px] w-full rounded-[8px] border-[#141413] bg-[#FFFFFF] text-sm font-medium text-[#141413] hover:bg-[#F3F1EA]"
              >
                <KeyRound className="mr-2 size-4" strokeWidth={1.5} />
                Join Room
              </Button>
            </form>

            {/* Live Walkthrough Specimen or Compact Restore Row */}
            {isDemoHidden ? (
              <div
                data-testid="home-demo-restore-card"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-5 py-4"
              >
                <p className="text-sm text-ink-muted">
                  Want to see how Kiska works?
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRestoreDemo}
                  className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-4 text-sm font-medium text-[#141413] hover:border-[#141413] hover:bg-[#F3F1EA]"
                >
                  <Compass className="mr-2 size-4" strokeWidth={1.5} />
                  Restore interactive demo
                </Button>
              </div>
            ) : (
              <aside
                data-testid="home-demo-card"
                aria-label="Interactive Arunachal walkthrough"
                className="flex flex-col gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6"
              >
                {demoSummary === undefined ? (
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-12 w-full rounded-[8px] bg-[#F3F1EA]" />
                    <Skeleton className="h-32 w-full rounded-[8px] bg-[#F3F1EA]" />
                    <Skeleton className="h-11 w-full rounded-[8px] bg-[#F3F1EA]" />
                  </div>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between gap-3 border-b border-[#E6E4DD] pb-3">
                      <div className="min-w-0">
                        <span className="label-kicker">
                          Interactive walkthrough
                        </span>
                        <h2 className="mt-1 truncate font-serif text-lg font-semibold text-[#141413]">
                          {demoSummary.name}
                        </h2>
                      </div>
                      <RollingCurrency
                        data-testid="home-demo-total"
                        paise={demoSummary.totalTripSpendPaise}
                        variant="card"
                        className="shrink-0 font-serif text-xl font-medium text-[#141413]"
                      />
                    </div>

                    {demoSummary.previewExpenses.length === 0 ? (
                      <div className="rounded-[8px] border border-dashed border-[#E6E4DD] bg-[#FAF9F6] px-3 py-4 text-center text-xs text-ink-muted">
                        No expenses in demo yet
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E6E4DD] rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6]">
                        {demoSummary.previewExpenses.map((row, idx) => (
                          <div
                            key={`${row.title}-${String(idx)}`}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="block truncate font-medium text-[#141413]">
                                {row.title}
                              </span>
                              <span className="text-ink-muted">
                                {row.modeLabel}
                              </span>
                            </div>
                            <span className="shrink-0 font-medium text-[#141413] tabular-nums">
                              {formatPaiseToINR(row.totalPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-col gap-2">
                      <div
                        data-testid="home-demo-progress-bar"
                        role="progressbar"
                        aria-label="Demo settlement progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(demoProgress.fillPercent)}
                        className="h-1.5 w-full overflow-hidden rounded-sm bg-[#E6E4DD]"
                      >
                        <div
                          data-testid="home-demo-progress-fill"
                          className="h-full bg-[#0F6E4A] transition-[width] duration-300"
                          style={{
                            width: `${demoProgress.fillPercent.toFixed(2)}%`,
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
                        <span>
                          {demoSummary.participantCount}{' '}
                          {demoSummary.participantCount === 1
                            ? 'friend'
                            : 'friends'}{' '}
                          ·{' '}
                          {demoProgress.isSettled
                            ? 'All payments settled'
                            : `${String(demoSummary.remainingPaymentsCount)} ${demoSummary.remainingPaymentsCount === 1 ? 'payment' : 'payments'}`}
                        </span>
                        <span data-testid="home-demo-progress-caption">
                          {demoProgress.caption}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Button
                        type="button"
                        disabled={launchingDemo || resettingDemo}
                        onClick={handleLaunchDemo}
                        className="min-h-[44px] flex-1 rounded-[8px] bg-[#141413] px-4 text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
                      >
                        <Compass className="mr-2 size-4" strokeWidth={1.5} />
                        {launchingDemo
                          ? 'Opening demo...'
                          : demoSummary.isModified
                            ? 'Continue interactive demo'
                            : 'Explore interactive demo'}
                      </Button>

                      {demoSummary.isModified && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={resettingDemo || launchingDemo}
                          onClick={handleResetDemo}
                          className="min-h-[44px] shrink-0 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-4 text-sm font-medium text-[#141413] hover:bg-[#F3F1EA]"
                        >
                          <RotateCcw
                            className="mr-2 size-4 text-ink-secondary"
                            strokeWidth={1.5}
                          />
                          {resettingDemo ? 'Resetting...' : 'Reset demo'}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </aside>
            )}
          </div>
        </section>

        {/* Recent Rooms */}
        <section aria-label="Recent rooms" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E4DD] pb-3">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="label-kicker">Recent rooms</h2>
              {recentCodes.length > 0 && (
                <span className="text-xs text-ink-muted tabular-nums">
                  {recentCodes.length} saved on this device
                </span>
              )}
            </div>

            {(recentCodes.length > 0 || !isDemoHidden) && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearAll}
                className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-medium text-ink-secondary hover:border-[#141413] hover:bg-[#F3F1EA] hover:text-[#141413] md:min-h-[36px]"
              >
                Clear all
              </Button>
            )}
          </div>

          {recentCodes.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[#E6E4DD] bg-[#FFFFFF] px-6 py-8 text-center">
              <p className="text-sm text-ink-secondary">
                No rooms visited yet. Create a room, join with a key, or open the interactive demo above.
              </p>
            </div>
          ) : recentSummaries === undefined ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentCodes.slice(0, 3).map((code) => (
                <Skeleton
                  key={code}
                  className="h-32 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]"
                />
              ))}
            </div>
          ) : recentSummaries.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[#E6E4DD] bg-[#FFFFFF] px-6 py-8 text-center">
              <p className="text-sm text-ink-secondary">
                Previously saved room keys were not found on this deployment
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentSummaries.map((room) => {
                const roomProgress = getSettlementBarState(
                  room.settledPaise,
                  room.totalToSettlePaise,
                  room.remainingTransfersCount,
                  room.totalTripSpendPaise > 0,
                )

                return (
                  <article
                    key={room.code}
                    data-testid={`recent-room-${room.code}`}
                    className="flex flex-col justify-between gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-5 transition-colors hover:border-[#C9C6BC]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2 py-1 font-mono text-xs font-medium tracking-wider text-[#141413] tabular-nums">
                            {formatRoomKey(room.code)}
                          </span>
                          {room.isDemo && (
                            <span className="rounded-[6px] border border-[#E6E4DD] bg-[#FAF9F6] px-2 py-1 text-xs font-medium text-ink-secondary">
                              Demo
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2 truncate font-serif text-lg font-semibold text-[#141413]">
                          {room.name}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeRecentRoom(room.code)}
                        aria-label={`Remove ${room.name} from recent rooms`}
                        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-[#F3F1EA] hover:text-[#C2412D]"
                      >
                        <Trash2 className="size-4" strokeWidth={1.5} />
                      </button>
                    </div>

                    {room.totalTripSpendPaise > 0 && (
                      <div className="flex flex-col gap-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#E6E4DD]">
                          <div
                            className="h-full bg-[#0F6E4A] transition-[width] duration-300"
                            style={{
                              width: `${roomProgress.fillPercent.toFixed(2)}%`,
                            }}
                          />
                        </div>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {roomProgress.caption}
                        </p>
                      </div>
                    )}

                    <div className="flex items-end justify-between border-t border-[#E6E4DD] pt-3">
                      <div>
                        <p className="font-serif text-xl font-semibold text-[#141413] tabular-nums">
                          {formatPaiseToINR(room.totalTripSpendPaise)}
                        </p>
                        <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted tabular-nums">
                          <Users
                            className="size-4 shrink-0"
                            strokeWidth={1.5}
                          />
                          <span>
                            {room.participantCount}{' '}
                            {room.participantCount === 1 ? 'friend' : 'friends'}
                          </span>
                          <span>·</span>
                          <span
                            className={
                              room.remainingTransfersCount === 0
                                ? 'font-medium text-[#0F6E4A]'
                                : 'font-medium text-[#B45309]'
                            }
                          >
                            {room.remainingTransfersCount === 0
                              ? 'All payments settled'
                              : `${String(room.remainingTransfersCount)} ${room.remainingTransfersCount === 1 ? 'payment left' : 'payments left'}`}
                          </span>
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => navigate(`/r/${room.code}`)}
                        className="min-h-[44px] rounded-[8px] px-3 text-sm font-medium text-[#141413] hover:bg-[#F3F1EA]"
                      >
                        Open
                        <ArrowRight className="ml-1 size-4" strokeWidth={1.5} />
                      </Button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
