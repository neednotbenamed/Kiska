import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'

type TripWorkspaceData = NonNullable<
  FunctionReturnType<typeof api.trips.getTripWorkspace>
>

export type WorkspaceTrip = TripWorkspaceData['trip']
export type WorkspaceParticipant = TripWorkspaceData['participants'][number]
export type WorkspaceExpense = TripWorkspaceData['expenses'][number]
export type WorkspaceSettlement = TripWorkspaceData['settlements'][number]
type WorkspaceDashboard = TripWorkspaceData['dashboard']
export type WorkspaceBalance = WorkspaceDashboard['balances'][number]
export type WorkspaceTransfer = WorkspaceDashboard['simplifiedTransfers'][number]
