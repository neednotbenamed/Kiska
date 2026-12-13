import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'convex/react'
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
import { ManageFriendsDrawer } from '@/components/kiska/participants/ManageFriendsDrawer'
import { SettleUpPanel } from '@/components/kiska/settlements/SettleUpPanel'
import { useRecentRooms } from '@/hooks/useRecentRooms'
import { useRoomSession } from '@/hooks/useRoomSession'
import { normalizeRoomKeyInput } from '@/lib/format'
import type { WorkspaceExpense } from '@/lib/types'
import { cn } from '@/lib/utils'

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

  const [viewOnly, setViewOnly] = useState(false)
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

  useEffect(() => {
    if (workspace?.trip.code) {
      addRecentRoom(workspace.trip.code)
    }
  }, [workspace?.trip.code, addRecentRoom])

  if (!code) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-xl flex-col justify-center px-4 py-12">
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8">
          <h1 className="font-serif text-2xl font-bold text-[#141413]">
            Invalid Room Key
          </h1>
          <Link
            to="/"
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#141413]"
          >
            <ArrowLeft className="size-4" />
            Back to Home
          </Link>
        </div>
      </main>
    )
  }

  if (workspace === undefined) {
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

  if (workspace === null) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-xl flex-col justify-center px-4 py-12">
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8">
          <p className="label-kicker">Room Not Found</p>
          <h1 className="mt-2 font-serif text-3xl font-bold text-[#141413]">
            No trip room matches &ldquo;{code}&rdquo;.
          </h1>
          <p className="mt-2 text-sm text-[#141413]/75">
            Double-check the 6-character code with your trip host or start a new room.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-[8px] bg-[#141413] px-5 text-sm font-semibold text-[#FFFFFF]"
          >
            <ArrowLeft className="size-4" />
            Return Home
          </Link>
        </div>
      </main>
    )
  }

  const { trip, participants, currentParticipant, expenses, settlements, dashboard } =
    workspace

  // Show Room Entry Gate when unauthenticated and not explicitly in View-Only mode
  if (!currentParticipant && !viewOnly) {
    return (
      <RoomEntryGate
        trip={trip}
        participants={participants}
        onAuthenticated={(token) => {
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
    <div className="min-h-[100dvh] bg-[#FAF9F6] pb-24 text-[#141413] md:pb-14">
      <WorkspaceHeader
        trip={trip}
        participants={participants}
        currentParticipant={currentParticipant}
        sessionToken={sessionToken}
        onOpenSwitchUser={() => setSwitchModalOpen(true)}
        onOpenManageFriends={() => setFriendsDrawerOpen(true)}
        onOpenAddExpense={() => {
          setEditingExpense(null)
          setExpenseSheetOpen(true)
        }}
        onDemoPerspectiveSwitched={(token) => {
          setViewOnly(false)
          setSessionToken(token)
        }}
      />

      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-8 sm:px-6">
        <HeroKpiStrip
          totalTripSpendPaise={dashboard.totalTripSpendPaise}
          expenseCount={expenses.length}
          participantCount={participants.length}
          remainingTransfersCount={dashboard.simplifiedTransfers.length}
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
          <div
            role="tablist"
            aria-label="Workspace sections"
            className="inline-flex w-fit items-center rounded-[8px] border border-[#E6E4DD] bg-[#F3F1EA] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ledger'}
              onClick={() => setActiveTab('ledger')}
              className={cn(
                'min-h-[44px] rounded-[6px] px-4 text-xs font-semibold transition-colors md:min-h-[36px]',
                activeTab === 'ledger'
                  ? 'border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413]'
                  : 'text-[#141413]/70 hover:text-[#141413]',
              )}
            >
              Expenses Ledger
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settle'}
              onClick={() => setActiveTab('settle')}
              className={cn(
                'min-h-[44px] rounded-[6px] px-4 text-xs font-semibold transition-colors md:min-h-[36px]',
                activeTab === 'settle'
                  ? 'border border-[#E6E4DD] bg-[#FFFFFF] text-[#141413]'
                  : 'text-[#141413]/70 hover:text-[#141413]',
              )}
            >
              Settle Up ({dashboard.simplifiedTransfers.length})
            </button>
          </div>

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
        currentParticipantId={currentParticipant?._id as Id<'participants'> | undefined}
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
          setViewOnly(false)
          setSessionToken(token)
        }}
        onLoggedOut={(enterViewOnly) => {
          clearSessionToken()
          setViewOnly(enterViewOnly)
        }}
      />
    </div>
  )
}
