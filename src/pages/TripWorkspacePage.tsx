import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { ArrowLeft } from 'lucide-react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { Skeleton } from '@/components/ui/skeleton'
import { FriendBalanceGrid } from '@/components/kiska/dashboard/FriendBalanceGrid'
import { HeroKpiStrip } from '@/components/kiska/dashboard/HeroKpiStrip'
import { MathBreakdownDrawer } from '@/components/kiska/dashboard/MathBreakdownDrawer'
import { ExpenseFormSheet } from '@/components/kiska/expenses/ExpenseFormSheet'
import { ExpenseLedger } from '@/components/kiska/expenses/ExpenseLedger'
import { RoomEntryGate } from '@/components/kiska/layout/RoomEntryGate'
import { SwitchUserModal } from '@/components/kiska/layout/SwitchUserModal'
import { WorkspaceHeader } from '@/components/kiska/layout/WorkspaceHeader'
import { SlidingSegmentedControl } from '@/components/kiska/motion/SlidingSegmentedControl'
import { ManageFriendsDrawer } from '@/components/kiska/participants/ManageFriendsDrawer'
import { SettleUpPanel } from '@/components/kiska/settlements/SettleUpPanel'
import { useRecentRooms } from '@/hooks/useRecentRooms'
import { useRoomSession } from '@/hooks/useRoomSession'
import { normalizeRoomKeyInput } from '@/lib/format'
import type { WorkspaceExpense } from '@/lib/types'

type WorkspaceTab = 'ledger' | 'settle'

export default function TripWorkspacePage() {
  const { code: rawCode = '' } = useParams<{ code: string }>()
  const code = normalizeRoomKeyInput(rawCode)

  const { sessionToken, setSessionToken, clearSessionToken } =
    useRoomSession(code)
  const { addRecentRoom } = useRecentRooms()

  const workspace = useQuery(
    api.trips.getTripWorkspace,
    code.length > 0 ? { code, sessionToken } : 'skip',
  )
  const openDemo = useMutation(api.demo.openArunachalDemoTrip)

  const [cachedWorkspace, setCachedWorkspace] = useState<{
    code: string
    data: NonNullable<typeof workspace>
  } | null>(null)

  if (
    workspace &&
    (cachedWorkspace?.code !== code || cachedWorkspace.data !== workspace)
  ) {
    setCachedWorkspace({ code, data: workspace })
  }

  const effectiveWorkspace =
    workspace === undefined && cachedWorkspace?.code === code
      ? cachedWorkspace.data
      : workspace

  const [viewOnly, setViewOnly] = useState(false)
  const [explicitlyLoggedOut, setExplicitlyLoggedOut] = useState(false)
  const [demoAutoEnterFailed, setDemoAutoEnterFailed] = useState(false)
  const demoRecoverInFlightRef = useRef(false)
  const lastRecoveredTokenKeyRef = useRef<string | null>(null)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('ledger')
  const [breakdownParticipantId, setBreakdownParticipantId] = useState<
    string | null
  >(null)
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<WorkspaceExpense | null>(
    null,
  )
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false)
  const [switchModalOpen, setSwitchModalOpen] = useState(false)

  const shouldRecoverDemoSession = Boolean(
    workspace &&
      workspace.trip.isDemo &&
      !workspace.currentParticipant &&
      !viewOnly &&
      !explicitlyLoggedOut,
  )

  useEffect(() => {
    if (effectiveWorkspace?.trip.code) {
      addRecentRoom(effectiveWorkspace.trip.code)
    }
  }, [effectiveWorkspace?.trip.code, addRecentRoom])

  useEffect(() => {
    if (!shouldRecoverDemoSession || demoRecoverInFlightRef.current) {
      return
    }
    const tokenKey = sessionToken ?? '__none__'
    if (lastRecoveredTokenKeyRef.current === tokenKey) {
      return
    }
    demoRecoverInFlightRef.current = true
    lastRecoveredTokenKeyRef.current = tokenKey
    void openDemo({})
      .then((res) => {
        setDemoAutoEnterFailed(false)
        setSessionToken(res.sessionToken)
      })
      .catch(() => {
        setDemoAutoEnterFailed(true)
      })
      .finally(() => {
        demoRecoverInFlightRef.current = false
      })
  }, [shouldRecoverDemoSession, sessionToken, openDemo, setSessionToken])

  if (!code) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-xl flex-col justify-center px-4 py-12">
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8">
          <h1 className="font-serif text-2xl font-semibold text-[#141413]">
            Invalid room key
          </h1>
          <Link
            to="/"
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-[#141413]"
          >
            <ArrowLeft className="size-4" strokeWidth={1.5} />
            Back to Home
          </Link>
        </div>
      </main>
    )
  }

  if (effectiveWorkspace === undefined) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-14 w-full rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]" />
        <Skeleton className="h-24 w-2/3 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton
              key={i}
              className="h-44 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]"
            />
          ))}
        </div>
      </div>
    )
  }

  if (effectiveWorkspace === null) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-xl flex-col justify-center px-4 py-12">
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8">
          <p className="label-kicker">Room not found</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-[#141413]">
            No trip room matches &ldquo;{code}&rdquo;
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Double-check the 6-character code with your trip host or start a new room.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-[#141413] px-5 text-sm font-medium text-[#FFFFFF]"
          >
            <ArrowLeft className="size-4" strokeWidth={1.5} />
            Return Home
          </Link>
        </div>
      </main>
    )
  }

  const { trip, participants, currentParticipant, expenses, settlements, dashboard } =
    effectiveWorkspace

  if (!currentParticipant && !viewOnly) {
    if (trip.isDemo && !demoAutoEnterFailed && !explicitlyLoggedOut) {
      return (
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
          <Skeleton className="h-14 w-full rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]" />
          <Skeleton className="h-24 w-2/3 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton
                key={i}
                className="h-44 rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]"
              />
            ))}
          </div>
        </div>
      )
    }
    return (
      <RoomEntryGate
        trip={trip}
        participants={participants}
        onAuthenticated={(token) => {
          setExplicitlyLoggedOut(false)
          setViewOnly(false)
          setSessionToken(token)
        }}
        onEnterViewOnly={() => setViewOnly(true)}
      />
    )
  }

  const selectedBreakdownParticipant =
    participants.find((p) => p._id === breakdownParticipantId) ?? null
  const selectedBreakdownBalance =
    dashboard.balances.find(
      (b) => b.participantId === breakdownParticipantId,
    ) ?? null

  return (
    <div className="min-h-[100dvh] bg-transparent pb-24 text-[#141413] md:pb-12">
      <WorkspaceHeader
        trip={trip}
        participants={participants}
        currentParticipant={currentParticipant}
        sessionToken={sessionToken}
        expenseCount={expenses.length}
        remainingTransfersCount={dashboard.simplifiedTransfers.length}
        onOpenSwitchUser={() => setSwitchModalOpen(true)}
        onOpenManageFriends={() => setFriendsDrawerOpen(true)}
        onOpenAddExpense={() => {
          setEditingExpense(null)
          setExpenseSheetOpen(true)
        }}
        onDemoPerspectiveSwitched={(token) => {
          setExplicitlyLoggedOut(false)
          setViewOnly(false)
          setSessionToken(token)
        }}
      />

      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-6 sm:px-6 md:pt-8">
        <HeroKpiStrip
          totalTripSpendPaise={dashboard.totalTripSpendPaise}
          expenseCount={expenses.length}
          participantCount={participants.length}
          remainingTransfersCount={dashboard.simplifiedTransfers.length}
          transfers={dashboard.simplifiedTransfers}
          settlements={settlements}
          currentParticipantId={currentParticipant?._id}
        />

        <FriendBalanceGrid
          tripCode={trip.code}
          participants={participants}
          balances={dashboard.balances}
          currentParticipantId={currentParticipant?._id}
          onSelectParticipant={(pid) => setBreakdownParticipantId(pid)}
          onOpenAddFriend={() => setFriendsDrawerOpen(true)}
        />

        {/* Workspace Main Tabs: Expenses Ledger vs Settle Up */}
        <section className="flex flex-col gap-5">
          <SlidingSegmentedControl
            ariaLabel="Workspace sections"
            roleMode="tablist"
            indicatorTone="white"
            className="w-fit"
            buttonClassName="px-4"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: 'ledger', label: 'Expenses Ledger' },
              {
                value: 'settle',
                label: `Settle Up (${String(dashboard.simplifiedTransfers.length)})`,
              },
            ]}
          />

          {activeTab === 'ledger' ? (
            <ExpenseLedger
              tripCode={trip.code}
              sessionToken={sessionToken}
              canEdit={Boolean(currentParticipant && sessionToken)}
              expenses={expenses}
              participants={participants}
              onEditExpense={(exp) => {
                setEditingExpense(exp)
                setExpenseSheetOpen(true)
              }}
              onOpenAddExpense={() => {
                setEditingExpense(null)
                setExpenseSheetOpen(true)
              }}
            />
          ) : (
            <SettleUpPanel
              tripCode={trip.code}
              tripName={trip.name}
              totalTripSpendPaise={dashboard.totalTripSpendPaise}
              hasExpenses={expenses.length > 0}
              participants={participants}
              balances={dashboard.balances}
              transfers={dashboard.simplifiedTransfers}
              settlements={settlements}
              currentParticipant={currentParticipant}
              sessionToken={sessionToken}
              onOpenManageFriends={() => setFriendsDrawerOpen(true)}
              onSwitchToLedger={() => setActiveTab('ledger')}
            />
          )}
        </section>
      </main>

      <MathBreakdownDrawer
        open={breakdownParticipantId !== null}
        onOpenChange={(open) => {
          if (!open) setBreakdownParticipantId(null)
        }}
        participant={selectedBreakdownParticipant}
        balance={selectedBreakdownBalance}
        participants={participants}
        expenses={expenses}
        settlements={settlements}
      />

      <ExpenseFormSheet
        open={expenseSheetOpen}
        onOpenChange={(open) => {
          setExpenseSheetOpen(open)
          if (!open) setEditingExpense(null)
        }}
        tripCode={trip.code}
        sessionToken={sessionToken}
        participants={participants}
        currentParticipantId={
          currentParticipant?._id as Id<'participants'> | undefined
        }
        editingExpense={editingExpense}
      />

      <ManageFriendsDrawer
        open={friendsDrawerOpen}
        onOpenChange={setFriendsDrawerOpen}
        trip={trip}
        participants={participants}
        currentParticipant={currentParticipant}
        sessionToken={sessionToken}
      />

      <SwitchUserModal
        open={switchModalOpen}
        onOpenChange={setSwitchModalOpen}
        trip={trip}
        participants={participants}
        currentParticipant={currentParticipant}
        sessionToken={sessionToken}
        onSwitched={(token) => {
          setExplicitlyLoggedOut(false)
          setViewOnly(false)
          setSessionToken(token)
        }}
        onLoggedOut={(enterViewOnly) => {
          setExplicitlyLoggedOut(!enterViewOnly)
          clearSessionToken()
          setViewOnly(enterViewOnly)
        }}
      />
    </div>
  )
}
