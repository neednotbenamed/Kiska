import { useMemo, useState } from 'react'
import { useMutation } from 'convex/react'
import {
  ChevronDown,
  ChevronUp,
  Pencil,
  Receipt,
  Trash2,
  Users,
  Utensils,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatPaiseToINR } from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ItemizedReceiptDetails } from '@/components/kiska/expenses/ItemizedReceiptDetails'
import { extractErrorMessage, formatShortDate } from '@/lib/format'
import type { WorkspaceExpense, WorkspaceParticipant } from '@/lib/types'
import { cn } from '@/lib/utils'

interface ExpenseLedgerProps {
  tripCode: string
  sessionToken?: string
  canEdit: boolean
  expenses: WorkspaceExpense[]
  participants: WorkspaceParticipant[]
  onEditExpense: (expense: WorkspaceExpense) => void
  onOpenAddExpense: () => void
}

type SplitFilter = 'all' | 'equal' | 'subset' | 'itemized'

export function ExpenseLedger({
  tripCode,
  sessionToken,
  canEdit,
  expenses,
  participants,
  onEditExpense,
  onOpenAddExpense,
}: ExpenseLedgerProps) {
  const deleteExpense = useMutation(api.expenses.deleteExpense)

  const [splitFilter, setSplitFilter] = useState<SplitFilter>('all')
  const [friendFilter, setFriendFilter] = useState<string>('all')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    const firstItemized = expenses.find((e) => e.splitMode === 'itemized')
    if (firstItemized) {
      initial[firstItemized._id] = true
    }
    return initial
  })
  const [confirmDelete, setConfirmDelete] = useState<WorkspaceExpense | null>(
    null,
  )
  const [deleting, setDeleting] = useState(false)

  const participantMap = useMemo(
    () => new Map(participants.map((p) => [p._id, p])),
    [participants],
  )

  const filteredExpenses = useMemo(() => {
    return expenses.filter((exp) => {
      if (splitFilter !== 'all' && exp.splitMode !== splitFilter) return false
      if (friendFilter !== 'all') {
        const pid = friendFilter as Id<'participants'>
        const involved =
          exp.paidById === pid || exp.participantIds.includes(pid)
        if (!involved) return false
      }
      return true
    })
  }, [expenses, splitFilter, friendFilter])

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const handleConfirmDelete = async () => {
    if (!confirmDelete || !sessionToken) return
    try {
      setDeleting(true)
      await deleteExpense({
        code: tripCode,
        sessionToken,
        expenseId: confirmDelete._id,
      })
      toast.success(`Deleted "${confirmDelete.title}"`)
      setConfirmDelete(null)
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not delete expense'))
    } finally {
      setDeleting(false)
    }
  }

  const splitTabs: Array<{ value: SplitFilter; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'equal', label: 'Equal' },
    { value: 'subset', label: 'Subset' },
    { value: 'itemized', label: 'Itemized' },
  ]

  return (
    <section aria-label="Expenses ledger" className="flex flex-col gap-4">
      {/* Compact Filter Bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div
          role="group"
          aria-label="Filter expenses by split mode"
          className="flex flex-wrap items-center gap-1.5"
        >
          {splitTabs.map((tab) => {
            const active = splitFilter === tab.value
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setSplitFilter(tab.value)}
                className={cn(
                  'min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors md:min-h-[36px]',
                  active
                    ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                    : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413]/75 hover:border-[#141413]/40 hover:text-[#141413]',
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="ledger-friend-filter"
            className="text-xs font-semibold text-[#141413]/60"
          >
            Friend:
          </label>
          <select
            id="ledger-friend-filter"
            value={friendFilter}
            onChange={(e) => setFriendFilter(e.target.value)}
            className="h-11 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#141413] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] md:h-9"
          >
            <option value="all">All friends</option>
            {participants.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Unified White Ledger Container */}
      {expenses.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-[#E6E4DD] bg-[#FFFFFF] px-6 py-12 text-center">
          <p className="font-serif text-xl font-semibold text-[#141413]">
            No expenses logged yet
          </p>
          <p className="mx-auto mt-1.5 max-w-[45ch] text-sm text-[#141413]/65">
            Add your first meal, shared cab, or itemized restaurant bill to compute balances.
          </p>
          {canEdit && (
            <Button
              type="button"
              onClick={onOpenAddExpense}
              className="mt-5 min-h-[44px] rounded-[8px] bg-[#141413] px-5 text-sm font-semibold text-[#FFFFFF]"
            >
              Add First Expense
            </Button>
          )}
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-6 py-10 text-center">
          <p className="text-sm text-[#141413]/70">
            No expenses match the selected filters.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#E6E4DD] overflow-hidden rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
          {filteredExpenses.map((expense) => {
            const payerName =
              participantMap.get(expense.paidById)?.name ?? 'Member'
            const loggerName =
              participantMap.get(expense.createdById)?.name ?? 'Member'
            const isItemized = expense.splitMode === 'itemized'
            const isExpanded = Boolean(expandedIds[expense._id])

            const splitLabel =
              expense.splitMode === 'equal'
                ? 'Equal'
                : expense.splitMode === 'subset'
                  ? `Subset (${String(expense.participantIds.length)})`
                  : `Itemized (${String(expense.items.length)} items)`

            const participantSummary =
              expense.splitMode === 'equal' &&
              expense.participantIds.length === participants.length
                ? `All ${String(participants.length)}`
                : expense.participantIds
                    .map((id) => participantMap.get(id)?.name ?? 'Member')
                    .join(', ')

            return (
              <article
                key={expense._id}
                data-testid={`expense-row-${expense.title}`}
                className="px-4 py-4 sm:px-6 sm:py-5"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3.5">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-[8px] border border-[#E6E4DD] bg-[#F3F1EA] text-[#141413]">
                      {isItemized ? (
                        <Receipt className="size-4" />
                      ) : expense.splitMode === 'subset' ? (
                        <Users className="size-4" />
                      ) : (
                        <Utensils className="size-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif text-lg font-semibold text-[#141413]">
                          {expense.title}
                        </h3>
                        <span
                          className={cn(
                            'rounded-[6px] px-2 py-0.5 text-[11px] font-semibold',
                            isItemized && expense.totalTaxPaise > 0
                              ? 'bg-[#FEF3C7] text-[#B45309]'
                              : 'border border-[#E6E4DD] bg-[#F3F1EA] text-[#141413]/80',
                          )}
                        >
                          {splitLabel}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#141413]/65">
                        <span className="tabular-nums">
                          {formatShortDate(expense.expenseDate)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Paid by{' '}
                          <strong className="font-semibold text-[#141413]">
                            {payerName}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Logged by {loggerName}</span>
                      </div>

                      <p className="mt-1 text-xs text-[#141413]/60">
                        Split: {participantSummary}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="font-serif text-lg font-bold text-[#141413] tabular-nums">
                        {formatPaiseToINR(expense.totalPaise)}
                      </p>
                      {isItemized && expense.totalTaxPaise > 0 && (
                        <p className="text-[11px] font-semibold text-[#B45309] tabular-nums">
                          incl. {formatPaiseToINR(expense.totalTaxPaise)} GST
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {isItemized && (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? `Collapse ${expense.title} receipt`
                              : `Expand ${expense.title} receipt`
                          }
                          onClick={() => toggleExpanded(expense._id)}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6] text-[#141413] hover:bg-[#F3F1EA]"
                        >
                          {isExpanded ? (
                            <ChevronUp className="size-4" />
                          ) : (
                            <ChevronDown className="size-4" />
                          )}
                        </button>
                      )}

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            aria-label={`Edit ${expense.title}`}
                            onClick={() => onEditExpense(expense)}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#141413]/60 hover:bg-[#F3F1EA] hover:text-[#141413]"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${expense.title}`}
                            onClick={() => setConfirmDelete(expense)}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#141413]/60 hover:bg-[#FDF1EE] hover:text-[#C2412D]"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {isItemized && isExpanded && (
                  <ItemizedReceiptDetails
                    expense={expense}
                    participants={participants}
                  />
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null)
        }}
      >
        <DialogContent className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-6 shadow-none ring-0 sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-semibold text-[#141413]">
              Delete Expense?
            </DialogTitle>
            <DialogDescription className="text-sm text-[#141413]/70">
              Remove{' '}
              <strong className="font-semibold text-[#141413]">
                {confirmDelete?.title}
              </strong>{' '}
              ({confirmDelete ? formatPaiseToINR(confirmDelete.totalPaise) : ''})
              and recalculate all trip balances immediately.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="-mx-6 -mb-6 mt-2 border-t border-[#E6E4DD] bg-[#FAF9F6] px-6 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setConfirmDelete(null)}
              className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="min-h-[44px] rounded-[8px] bg-[#C2412D] text-[#FFFFFF] hover:bg-[#C2412D]/90"
            >
              {deleting ? 'Deleting...' : 'Delete Expense'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
