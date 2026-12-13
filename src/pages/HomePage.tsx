import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import {
  ArrowRight,
  Compass,
  KeyRound,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { classifyUpiHandle, formatPaiseToINR } from '../../shared/math'
import { api } from '../../convex/_generated/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { UpiHandleChips } from '@/components/kiska/UpiHandleChips'
import { useRecentRooms } from '@/hooks/useRecentRooms'
import { saveRoomSessionToken } from '@/hooks/useRoomSession'
import {
  extractErrorMessage,
  formatRoomKey,
  normalizeRoomKeyInput,
} from '@/lib/format'

export default function HomePage() {
  const navigate = useNavigate()
  const { recentCodes, addRecentRoom, removeRecentRoom } = useRecentRooms()

  const createTrip = useMutation(api.trips.createTrip)
  const createDemoTrip = useMutation(api.demo.createArunachalDemoTrip)
  const recentSummaries = useQuery(
    api.trips.getTripsSummaryByCodes,
    recentCodes.length > 0 ? { codes: recentCodes } : 'skip',
  )

  const [tripName, setTripName] = useState('')
  const [hostName, setHostName] = useState('')
  const [upiInput, setUpiInput] = useState('')
  const [pin, setPin] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const [joinCode, setJoinCode] = useState('')
  const [joinError, setJoinError] = useState<string | null>(null)
  const [launchingDemo, setLaunchingDemo] = useState(false)

  const upiPreview = useMemo(() => {
    const trimmed = upiInput.trim()
    if (!trimmed) return null
    return classifyUpiHandle(trimmed)
  }, [upiInput])

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateError(null)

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
    if (upiPreview && upiPreview.kind === 'invalid') {
      setCreateError(upiPreview.reason)
      return
    }

    try {
      setCreating(true)
      const created = await createTrip({
        name: tripName,
        hostName,
        pin,
        upiHandle: upiInput.trim() ? upiInput.trim() : undefined,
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
      const demo = await createDemoTrip({})
      saveRoomSessionToken(demo.code, demo.sessionToken)
      addRecentRoom(demo.code)
      navigate(`/r/${demo.code}`)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not launch Arunachal demo'))
    } finally {
      setLaunchingDemo(false)
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF9F6] text-[#141413]">
      <header className="border-b border-[#E6E4DD] bg-[#FAF9F6]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <span className="font-serif text-2xl font-bold tracking-tight text-[#141413]">
            Kiska
          </span>
          <span className="label-kicker">INR · Paise-Exact Ledger</span>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-14">
        <section className="max-w-[65ch]">
          <p className="label-kicker">Group Expense Splitter</p>
          <h1 className="mt-2 font-serif text-4xl font-bold tracking-tight text-[#141413] sm:text-5xl">
            Split every trip down to the paisa.
          </h1>
          <p className="mt-3 text-base text-[#141413]/85">
            Track equal bills, shared cabs, and itemized restaurant receipts with per-item GST, then settle in minimum UPI transfers.
          </p>
        </section>

        <section
          aria-label="Workspace launcher"
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Left Card — Create Trip Room */}
          <form
            onSubmit={handleCreateRoom}
            className="flex flex-col justify-between gap-6 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 lg:col-span-7"
          >
            <div className="flex flex-col gap-5">
              <div className="border-b border-[#E6E4DD] pb-4">
                <h2 className="font-serif text-2xl font-semibold text-[#141413]">
                  Create a Trip Room
                </h2>
                <p className="mt-1 text-sm text-[#141413]/60">
                  Start a live room and share the 6-character key with your group.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="create-trip-name" className="text-sm font-semibold text-[#141413]">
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

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="create-host-name" className="text-sm font-semibold text-[#141413]">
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

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="create-host-pin" className="text-sm font-semibold text-[#141413]">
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

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="create-host-upi" className="text-sm font-semibold text-[#141413]">
                    UPI ID or UPI Number <span className="font-normal text-[#141413]/60">(optional)</span>
                  </Label>
                  <Input
                    id="create-host-upi"
                    value={upiInput}
                    onChange={(e) => setUpiInput(e.target.value)}
                    placeholder="aarav@okaxis or 9876543210"
                    className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] text-base"
                  />
                  {upiPreview && (
                    <p
                      className={
                        upiPreview.kind === 'invalid'
                          ? 'text-xs font-medium text-[#C2412D]'
                          : 'text-xs font-medium text-[#0F6E4A]'
                      }
                    >
                      {upiPreview.kind === 'vpa' &&
                        `Detected VPA: ${upiPreview.normalized}`}
                      {upiPreview.kind === 'upi_number' &&
                        `Detected UPI Number: ${upiPreview.normalized}`}
                      {upiPreview.kind === 'invalid' && upiPreview.reason}
                    </p>
                  )}
                  <UpiHandleChips value={upiInput} onSelect={setUpiInput} />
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
                className="min-h-[44px] w-full rounded-[8px] bg-[#141413] text-sm font-semibold text-[#FFFFFF] hover:bg-[#141413]/90 sm:w-fit sm:px-6"
              >
                <Plus className="mr-2 size-4" />
                {creating ? 'Creating Room...' : 'Create Room'}
              </Button>
            </div>
          </form>

          {/* Right Card — Join Existing Room */}
          <form
            onSubmit={handleJoinRoom}
            className="flex flex-col justify-between gap-6 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 lg:col-span-5"
          >
            <div className="flex flex-col gap-5">
              <div className="border-b border-[#E6E4DD] pb-4">
                <h2 className="font-serif text-2xl font-semibold text-[#141413]">
                  Join Existing Room
                </h2>
                <p className="mt-1 text-sm text-[#141413]/60">
                  Enter the 6-character key shared by your trip host.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="join-room-key" className="text-sm font-semibold text-[#141413]">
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
                  className="h-14 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] text-center font-mono text-2xl font-semibold tracking-[0.22em] text-[#141413] uppercase tabular-nums"
                />
                <p className="text-xs text-[#141413]/60">
                  Dashes and spaces are stripped automatically.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {joinError && (
                <p role="alert" className="text-sm font-medium text-[#C2412D]">
                  {joinError}
                </p>
              )}
              <Button
                type="submit"
                variant="outline"
                className="min-h-[44px] w-full rounded-[8px] border-[#141413] bg-[#FFFFFF] text-sm font-semibold text-[#141413] hover:bg-[#F3F1EA]"
              >
                <KeyRound className="mr-2 size-4" />
                Join Room
              </Button>
            </div>
          </form>
        </section>

        {/* Quiet Warm-Stone Demo Launcher */}
        <section
          aria-label="Interactive demo trip"
          className="flex flex-col justify-between gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#F3F1EA] p-5 sm:flex-row sm:items-center"
        >
          <div className="flex flex-col gap-1">
            <span className="label-kicker">Interactive Walkthrough</span>
            <p className="font-serif text-lg font-semibold text-[#141413]">
              Explore Arunachal Demo Trip
            </p>
            <p className="text-sm text-[#141413]/75">
              4 friends, ₹2,410.00 across Equal, Subset, and Itemized GST bills with 1-click perspective switching.
            </p>
          </div>
          <Button
            type="button"
            disabled={launchingDemo}
            onClick={handleLaunchDemo}
            className="min-h-[44px] shrink-0 rounded-[8px] bg-[#141413] px-5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#141413]/90"
          >
            <Compass className="mr-2 size-4" />
            {launchingDemo ? 'Opening Demo...' : 'Explore Arunachal Demo Trip'}
          </Button>
        </section>

        {/* Recent Rooms */}
        <section aria-label="Recent rooms" className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-[#E6E4DD] pb-3">
            <h2 className="label-kicker">RECENT ROOMS</h2>
            {recentCodes.length > 0 && (
              <span className="text-xs text-[#141413]/60 tabular-nums">
                {recentCodes.length} saved on this device
              </span>
            )}
          </div>

          {recentCodes.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[#E6E4DD] bg-[#FFFFFF] px-6 py-8 text-center">
              <p className="text-sm text-[#141413]/75">
                No rooms visited yet. Create a room, join with a key, or explore the Arunachal demo trip above.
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
              <p className="text-sm text-[#141413]/75">
                Previously saved room keys were not found on this deployment.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentSummaries.map((room) => (
                <article
                  key={room.code}
                  className="flex flex-col justify-between gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-5 transition-colors hover:border-[#141413]/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-[#141413] tabular-nums">
                          {formatRoomKey(room.code)}
                        </span>
                        {room.isDemo && (
                          <span className="rounded-[6px] border border-[#E6E4DD] bg-[#FAF9F6] px-2 py-0.5 text-xs font-semibold text-[#141413]/70">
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
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[8px] text-[#141413]/45 transition-colors hover:bg-[#F3F1EA] hover:text-[#C2412D]"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>

                  <div className="flex items-end justify-between border-t border-[#E6E4DD] pt-3">
                    <div>
                      <p className="font-serif text-xl font-bold text-[#141413] tabular-nums">
                        {formatPaiseToINR(room.totalTripSpendPaise)}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#141413]/60 tabular-nums">
                        <Users className="size-3.5" />
                        <span>
                          {room.participantCount}{' '}
                          {room.participantCount === 1 ? 'friend' : 'friends'}
                        </span>
                        <span>·</span>
                        <span
                          className={
                            room.remainingTransfersCount === 0
                              ? 'font-semibold text-[#0F6E4A]'
                              : 'font-semibold text-[#B45309]'
                          }
                        >
                          {room.remainingTransfersCount === 0
                            ? 'All Settled'
                            : `${String(room.remainingTransfersCount)} transfers left`}
                        </span>
                      </p>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => navigate(`/r/${room.code}`)}
                      className="min-h-[44px] rounded-[8px] px-3 text-sm font-semibold text-[#141413] hover:bg-[#F3F1EA]"
                    >
                      Open
                      <ArrowRight className="ml-1.5 size-4" />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
