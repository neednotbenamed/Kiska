import { useMemo, useState } from 'react'
import { useMutation } from 'convex/react'
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react'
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
import { SlidingSegmentedControl } from '@/components/kiska/motion/SlidingSegmentedControl'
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
  const [animatedRevealIds, setAnimatedRevealIds] = useState<
    Record<string, boolean>
  >({})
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
    setAnimatedRevealIds((prev) => ({ ...prev, [id]: true }))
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

  return (
    <section aria-label="Expenses ledger" className="flex flex-col gap-4">
      {/* Compact Filter Bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <SlidingSegmentedControl
          ariaLabel="Filter expenses by split mode"
          roleMode="group"
          indicatorTone="charcoal"
          className="w-fit"
          value={splitFilter}
          onChange={setSplitFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'equal', label: 'Equal' },
            { value: 'subset', label: 'Subset' },
            { value: 'itemized', label: 'Itemized' },
          ]}
        />

        <div className="flex items-center gap-2">
          <label
            htmlFor="ledger-friend-filter"
            className="text-xs font-medium text-ink-muted"
          >
            Friend:
          </label>
          <select
            id="ledger-friend-filter"
            value={friendFilter}
            onChange={(e) => setFriendFilter(e.target.value)}
            className="h-11 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-medium text-[#141413] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] md:h-9"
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
          <p className="mx-auto mt-2 max-w-[45ch] text-sm text-ink-secondary">
            Add your first meal, shared cab, or itemized restaurant bill to compute balances.
          </p>
          {canEdit && (
            <Button
              type="button"
              onClick={onOpenAddExpense}
              className="mt-5 min-h-[44px] rounded-[8px] bg-[#141413] px-5 text-sm font-medium text-[#FFFFFF]"
            >
              Add First Expense
            </Button>
          )}
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-6 py-10 text-center">
          <p className="text-sm text-ink-secondary">
            No expenses match the selected filters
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
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-lg font-semibold text-[#141413]">
                        {expense.title}
                      </h3>
                      <span
                        className={cn(
                          'rounded-[6px] px-2 py-0.5 text-xs font-medium',
                          isItemized && expense.totalTaxPaise > 0
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'border border-[#E6E4DD] bg-[#F3F1EA] text-ink-secondary',
                        )}
                      >
                        {splitLabel}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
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

                    <p className="mt-1 text-xs text-ink-muted">
                      Split: {participantSummary}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="font-serif text-lg font-semibold text-[#141413] tabular-nums">
                        {formatPaiseToINR(expense.totalPaise)}
                      </p>
                      {isItemized && expense.totalTaxPaise > 0 && (
                        <p className="text-xs font-medium text-[#B45309] tabular-nums">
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
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6] text-[#141413] transition-colors hover:bg-[#F3F1EA] md:min-h-[36px] md:min-w-[36px]"
                        >
                          {isExpanded ? (
                            <ChevronUp className="size-4" strokeWidth={1.5} />
                          ) : (
                            <ChevronDown className="size-4" strokeWidth={1.5} />
                          )}
                        </button>
                      )}

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            aria-label={`Edit ${expense.title}`}
                            onClick={() => onEditExpense(expense)}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-[#F3F1EA] hover:text-[#141413] md:min-h-[36px] md:min-w-[36px]"
                          >
                            <Pencil className="size-4" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${expense.title}`}
                            onClick={() => setConfirmDelete(expense)}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-[#FDF1EE] hover:text-[#C2412D] md:min-h-[36px] md:min-w-[36px]"
                          >
                            <Trash2 className="size-4" strokeWidth={1.5} />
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
                    animateReveal={Boolean(animatedRevealIds[expense._id])}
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
              Delete expense?
            </DialogTitle>
            <DialogDescription className="text-sm text-ink-secondary">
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
