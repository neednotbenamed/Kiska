import { useMemo, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  calculateItemizedBillPaise,
  calculateItemTaxPaise,
  formatPaiseToINR,
  parsePercentToBps,
  parseRupeesToPaise,
  splitAmountPaise,
} from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ResponsiveSheet } from '@/components/kiska/ResponsiveSheet'
import { SlidingSegmentedControl } from '@/components/kiska/motion/SlidingSegmentedControl'
import { useExpandReveal } from '@/hooks/useGsapLedgerMotion'
import {
  extractErrorMessage,
  paiseToInputString,
  todayIsoDate,
} from '@/lib/format'
import type { WorkspaceExpense, WorkspaceParticipant } from '@/lib/types'
import { cn } from '@/lib/utils'

interface ExpenseFormSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tripCode: string
  sessionToken?: string
  participants: WorkspaceParticipant[]
  currentParticipantId?: Id<'participants'>
  editingExpense: WorkspaceExpense | null
}

type SplitMode = 'equal' | 'subset' | 'itemized'
type GstPreset = 0 | 5 | 12 | 18 | 'custom'

interface DraftDishRow {
  localId: string
  name: string
  baseInput: string
  gstPreset: GstPreset
  customGstInput: string
  assignedIds: Id<'participants'>[]
  animateOnMount?: boolean
}

function makeDishId(): string {
  return `dish-${Math.random().toString(36).slice(2, 9)}`
}

function bpsToPreset(gstBps: number): { preset: GstPreset; custom: string } {
  if (gstBps === 0) return { preset: 0, custom: '' }
  if (gstBps === 500) return { preset: 5, custom: '' }
  if (gstBps === 1200) return { preset: 12, custom: '' }
  if (gstBps === 1800) return { preset: 18, custom: '' }
  return { preset: 'custom', custom: String(gstBps / 100) }
}

function resolveDishGstBps(row: DraftDishRow): number | null {
  try {
    if (row.gstPreset !== 'custom') {
      return parsePercentToBps(row.gstPreset)
    }
    if (!row.customGstInput.trim()) return 0
    return parsePercentToBps(row.customGstInput)
  } catch {
    return null
  }
}

function tryParsePositiveRupees(raw: string): number | null {
  try {
    const p = parseRupeesToPaise(raw)
    return p > 0 ? p : null
  } catch {
    return null
  }
}

function buildInitialDishes(
  editingExpense: WorkspaceExpense | null,
  allParticipantIds: Id<'participants'>[],
): DraftDishRow[] {
  if (editingExpense?.splitMode === 'itemized' && editingExpense.items.length > 0) {
    return editingExpense.items.map((item) => {
      const { preset, custom } = bpsToPreset(item.gstBps)
      return {
        localId: item._id,
        name: item.name,
        baseInput: paiseToInputString(item.basePaise),
        gstPreset: preset,
        customGstInput: custom,
        assignedIds: item.assignedParticipantIds,
      }
    })
  }
  return [
    {
      localId: makeDishId(),
      name: '',
      baseInput: '',
      gstPreset: 5,
      customGstInput: '',
      assignedIds: allParticipantIds,
    },
  ]
}

export function ExpenseFormSheet(props: ExpenseFormSheetProps) {
  if (!props.open) return null
  return (
    <ExpenseFormInner
      key={props.editingExpense?._id ?? 'new'}
      {...props}
    />
  )
}

function ExpenseFormInner({
  open,
  onOpenChange,
  tripCode,
  sessionToken,
  participants,
  currentParticipantId,
  editingExpense,
}: ExpenseFormSheetProps) {
  const createExpense = useMutation(api.expenses.createExpense)
  const updateExpense = useMutation(api.expenses.updateExpense)

  const allParticipantIds = useMemo(
    () => participants.map((p) => p._id),
    [participants],
  )
  const nameMap = useMemo(
    () => new Map(participants.map((p) => [p._id, p.name])),
    [participants],
  )

  const [title, setTitle] = useState(() => editingExpense?.title ?? '')
  const [paidById, setPaidById] = useState<Id<'participants'> | ''>(
    () => editingExpense?.paidById ?? currentParticipantId ?? participants[0]?._id ?? '',
  )
  const [expenseDate, setExpenseDate] = useState(
    () => editingExpense?.expenseDate ?? todayIsoDate(),
  )
  const [splitMode, setSplitMode] = useState<SplitMode>(
    () => editingExpense?.splitMode ?? 'equal',
  )
  const [amountInput, setAmountInput] = useState(() => {
    if (!editingExpense || editingExpense.splitMode === 'itemized') return ''
    return paiseToInputString(editingExpense.totalPaise)
  })
  const [subsetIds, setSubsetIds] = useState<Id<'participants'>[]>(
    () => editingExpense?.participantIds ?? allParticipantIds,
  )
  const [dishes, setDishes] = useState<DraftDishRow[]>(() =>
    buildInitialDishes(editingExpense, allParticipantIds),
  )
  const [showAdjustment, setShowAdjustment] = useState(
    () => (editingExpense?.adjustmentPaise ?? 0) !== 0,
  )
  const [adjustmentType, setAdjustmentType] = useState<'charge' | 'discount'>(() =>
    (editingExpense?.adjustmentPaise ?? 0) < 0 ? 'discount' : 'charge',
  )
  const [adjustmentInput, setAdjustmentInput] = useState(() =>
    editingExpense && editingExpense.adjustmentPaise !== 0
      ? paiseToInputString(Math.abs(editingExpense.adjustmentPaise))
      : '',
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const parsedEqualAmount = useMemo(
    () => tryParsePositiveRupees(amountInput),
    [amountInput],
  )

  const parsedAdjustmentPaise = useMemo(() => {
    if (!showAdjustment || !adjustmentInput.trim()) return 0
    try {
      const abs = parseRupeesToPaise(adjustmentInput)
      return adjustmentType === 'discount' ? -abs : abs
    } catch {
      return null
    }
  }, [showAdjustment, adjustmentInput, adjustmentType])

  const equalTargetIds = useMemo(() => {
    if (
      editingExpense &&
      editingExpense.splitMode === 'equal' &&
      splitMode === 'equal'
    ) {
      return editingExpense.participantIds
    }
    return allParticipantIds
  }, [editingExpense, splitMode, allParticipantIds])

  const equalSubsetPreview = useMemo(() => {
    if (splitMode === 'itemized' || !parsedEqualAmount || !paidById) return null
    const targets = splitMode === 'equal' ? equalTargetIds : subsetIds
    if (targets.length === 0) return null
    try {
      return splitAmountPaise(parsedEqualAmount, targets, paidById)
    } catch {
      return null
    }
  }, [splitMode, parsedEqualAmount, paidById, equalTargetIds, subsetIds])

  const itemizedPreview = useMemo(() => {
    if (splitMode !== 'itemized' || !paidById || parsedAdjustmentPaise === null) {
      return null
    }
    try {
      const prepared = dishes.map((row) => {
        const basePaise = tryParsePositiveRupees(row.baseInput)
        const gstBps = resolveDishGstBps(row)
        if (!row.name.trim() || !basePaise || gstBps === null || row.assignedIds.length === 0) {
          throw new Error('Incomplete dish')
        }
        return {
          id: row.localId,
          name: row.name.trim(),
          basePaise,
          gstBps,
          participantIds: row.assignedIds,
        }
      })
      return calculateItemizedBillPaise({
        payerId: paidById,
        items: prepared,
        extraChargePaise: parsedAdjustmentPaise,
      })
    } catch {
      return null
    }
  }, [splitMode, paidById, dishes, parsedAdjustmentPaise])

  const updateDish = (localId: string, patch: Partial<DraftDishRow>) => {
    setDishes((prev) =>
      prev.map((d) => (d.localId === localId ? { ...d, ...patch } : d)),
    )
  }

  const toggleDishFriend = (localId: string, pid: Id<'participants'>) => {
    setDishes((prev) =>
      prev.map((d) => {
        if (d.localId !== localId) return d
        const has = d.assignedIds.includes(pid)
        return {
          ...d,
          assignedIds: has
            ? d.assignedIds.filter((id) => id !== pid)
            : [...d.assignedIds, pid],
        }
      }),
    )
  }

  const applyGstToAllDishes = (preset: GstPreset, custom: string) => {
    setDishes((prev) =>
      prev.map((d) => ({ ...d, gstPreset: preset, customGstInput: custom })),
    )
    toast.success('Applied GST rate to all dishes')
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!sessionToken) {
      setError('Sign in to save expenses')
      return
    }
    if (!title.trim()) {
      setError('Enter an expense title')
      return
    }
    if (!paidById) {
      setError('Select who paid')
      return
    }

    try {
      setSaving(true)

      if (splitMode === 'equal' || splitMode === 'subset') {
        const amountPaise = parseRupeesToPaise(amountInput)
        if (amountPaise <= 0) {
          setError('Enter an amount greater than ₹0.00')
          setSaving(false)
          return
        }
        const targetIds = splitMode === 'equal' ? equalTargetIds : subsetIds
        if (targetIds.length === 0) {
          setError('Select at least one participant')
          setSaving(false)
          return
        }

        if (editingExpense) {
          await updateExpense({
            code: tripCode,
            sessionToken,
            expenseId: editingExpense._id,
            title,
            paidById,
            splitMode,
            expenseDate,
            amountPaise,
            participantIds: targetIds,
          })
          toast.success(`Updated "${title.trim()}"`)
        } else {
          await createExpense({
            code: tripCode,
            sessionToken,
            title,
            paidById,
            splitMode,
            expenseDate,
            amountPaise,
            participantIds: targetIds,
          })
          toast.success(`Added "${title.trim()}"`)
        }
        onOpenChange(false)
        return
      }

      // Itemized validation
      if (parsedAdjustmentPaise === null) {
        setError('Enter a valid surcharge or discount amount')
        setSaving(false)
        return
      }

      const itemsPayload = dishes.map((row, idx) => {
        if (!row.name.trim()) {
          throw new Error(`Enter a name for dish #${String(idx + 1)}`)
        }
        const basePaise = parseRupeesToPaise(row.baseInput)
        if (basePaise <= 0) {
          throw new Error(`Enter a valid price for "${row.name.trim()}"`)
        }
        const gstBps = resolveDishGstBps(row)
        if (gstBps === null) {
          throw new Error(`Enter a valid GST % (0–100) for "${row.name.trim()}"`)
        }
        if (row.assignedIds.length === 0) {
          throw new Error(`Select at least one diner for "${row.name.trim()}"`)
        }
        return {
          name: row.name.trim(),
          basePaise,
          gstBps,
          assignedParticipantIds: row.assignedIds,
        }
      })

      if (editingExpense) {
        await updateExpense({
          code: tripCode,
          sessionToken,
          expenseId: editingExpense._id,
          title,
          paidById,
          splitMode: 'itemized',
          expenseDate,
          items: itemsPayload,
          adjustmentPaise: parsedAdjustmentPaise,
        })
        toast.success(`Updated "${title.trim()}"`)
      } else {
        await createExpense({
          code: tripCode,
          sessionToken,
          title,
          paidById,
          splitMode: 'itemized',
          expenseDate,
          items: itemsPayload,
          adjustmentPaise: parsedAdjustmentPaise,
        })
        toast.success(`Added "${title.trim()}"`)
      }
      onOpenChange(false)
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not save expense'))
    } finally {
      setSaving(false)
    }
  }

  const grandTotalPaise =
    splitMode === 'itemized'
      ? itemizedPreview?.grandTotalPaise ?? 0
      : parsedEqualAmount ?? 0

  const previewChips =
    splitMode === 'itemized'
      ? itemizedPreview?.shares.map((s) => ({
          id: s.participantId,
          amountPaise: s.amountPaise,
        })) ?? []
      : equalSubsetPreview?.map((s) => ({
          id: s.participantId,
          amountPaise: s.amountPaise,
        })) ?? []

  const footerContent = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-xs text-ink-secondary tabular-nums">
          {splitMode === 'itemized' && itemizedPreview ? (
            <span>
              Subtotal {formatPaiseToINR(itemizedPreview.subtotalPaise)} + GST{' '}
              {formatPaiseToINR(itemizedPreview.totalTaxPaise)}
              {itemizedPreview.adjustmentPaise !== 0
                ? ` (${formatPaiseToINR(itemizedPreview.adjustmentPaise, { showSign: true })})`
                : ''}
            </span>
          ) : (
            <span>Live receipt total</span>
          )}
        </div>
        <span className="font-serif text-xl font-semibold text-[#141413] tabular-nums">
          {formatPaiseToINR(grandTotalPaise)}
        </span>
      </div>

      {previewChips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {previewChips.map((chip) => (
            <span
              key={chip.id}
              className="rounded-[6px] border border-[#E6E4DD] bg-[#FFFFFF] px-2 py-1 text-xs font-medium text-[#141413] tabular-nums"
            >
              {nameMap.get(chip.id as Id<'participants'>) ?? 'Member'}:{' '}
              {formatPaiseToINR(chip.amountPaise)}
            </span>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[#C2412D]">
          {error}
        </p>
      )}

      <Button
        type="submit"
        form="kiska-expense-form"
        disabled={saving}
        className="min-h-[44px] w-full rounded-[8px] bg-[#141413] text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
      >
        {saving
          ? 'Saving Expense...'
          : editingExpense
            ? 'Save Changes'
            : 'Save Expense'}
      </Button>
    </div>
  )

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editingExpense ? 'Edit Expense' : 'Add Expense'}
      description="All splits and GST totals are verified server-side in integer paise"
      footer={footerContent}
      desktopMaxWidthClass="md:max-w-[580px]"
    >
      <form
        id="kiska-expense-form"
        onSubmit={handleSave}
        className="flex flex-col gap-5"
      >
        {/* Title & Date */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="flex flex-col gap-2 sm:col-span-8">
            <Label htmlFor="exp-title" className="text-xs font-medium">
              Expense Title
            </Label>
            <Input
              id="exp-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bomdila Restaurant"
              maxLength={120}
              className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
            />
          </div>

          <div className="flex flex-col gap-2 sm:col-span-4">
            <Label htmlFor="exp-date" className="text-xs font-medium">
              Date
            </Label>
            <Input
              id="exp-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] tabular-nums"
            />
          </div>
        </div>

        {/* Paid By */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-[#141413]">Paid By</span>
          <div className="flex flex-wrap gap-2">
            {participants.map((p) => {
              const selected = paidById === p._id
              return (
                <button
                  key={p._id}
                  type="button"
                  onClick={() => setPaidById(p._id)}
                  className={cn(
                    'min-h-[44px] rounded-[8px] border px-3 text-xs font-medium transition-colors md:min-h-[36px]',
                    selected
                      ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                      : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413] hover:border-[#C9C6BC]',
                  )}
                >
                  {p.name}
                </button>
              )
            })}
          </div>
        </div>

        {/* 3-Way Sliding Segmented Mode Switcher */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-[#141413]">
            Split Method
          </span>
          <SlidingSegmentedControl
            ariaLabel="Expense split mode"
            roleMode="tablist"
            indicatorTone="white"
            fullWidth
            value={splitMode}
            onChange={(nextMode) => {
              setSplitMode(nextMode)
              setError(null)
            }}
            options={[
              { value: 'equal', label: 'Equal' },
              { value: 'subset', label: 'Subset' },
              { value: 'itemized', label: 'Itemized Bill' },
            ]}
          />
        </div>

        {/* Equal / Subset Fields */}
        {(splitMode === 'equal' || splitMode === 'subset') && (
          <div className="flex flex-col gap-4 rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="exp-amount" className="text-xs font-medium">
                Amount (INR ₹)
              </Label>
              <Input
                id="exp-amount"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="400.00"
                className="h-12 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-serif text-xl font-semibold tabular-nums"
              />
            </div>

            {splitMode === 'equal' ? (
              <p className="text-xs text-ink-secondary">
                Split equally across{' '}
                <strong className="font-semibold text-[#141413]">
                  {equalTargetIds.length}{' '}
                  {equalTargetIds.length === 1 ? 'friend' : 'friends'}
                </strong>
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#141413]">
                    Split Between ({subsetIds.length})
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSubsetIds(allParticipantIds)}
                      className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-ink-secondary underline-offset-2 hover:underline md:min-h-[36px]"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubsetIds([])}
                      className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-ink-secondary underline-offset-2 hover:underline md:min-h-[36px]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {participants.map((p) => {
                    const selected = subsetIds.includes(p._id)
                    return (
                      <button
                        key={p._id}
                        type="button"
                        onClick={() =>
                          setSubsetIds((prev) =>
                            prev.includes(p._id)
                              ? prev.filter((id) => id !== p._id)
                              : [...prev, p._id],
                          )
                        }
                        className={cn(
                          'min-h-[44px] rounded-[8px] border px-3 text-xs font-medium transition-colors md:min-h-[36px]',
                          selected
                            ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                            : 'border-[#E6E4DD] bg-[#FFFFFF] text-[#141413]',
                        )}
                      >
                        {p.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Itemized Restaurant Bill Mode */}
        {splitMode === 'itemized' && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <span className="label-kicker">Line items</span>
              <span className="text-xs font-medium text-ink-muted">
                CGST + SGST combined per dish
              </span>
            </div>

            <div className="divide-y divide-[#E6E4DD] overflow-hidden rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
              {dishes.map((dish, idx) => (
                <DishDraftRowCard
                  key={dish.localId}
                  dish={dish}
                  index={idx}
                  totalDishes={dishes.length}
                  participants={participants}
                  allParticipantIds={allParticipantIds}
                  animateOnMount={dish.animateOnMount === true}
                  onUpdate={(patch) => updateDish(dish.localId, patch)}
                  onRemove={() =>
                    setDishes((prev) =>
                      prev.filter((d) => d.localId !== dish.localId),
                    )
                  }
                  onApplyGstToAll={() =>
                    applyGstToAllDishes(dish.gstPreset, dish.customGstInput)
                  }
                  onToggleFriend={(pid) => toggleDishFriend(dish.localId, pid)}
                />
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setDishes((prev) => [
                  ...prev,
                  {
                    localId: makeDishId(),
                    name: '',
                    baseInput: '',
                    gstPreset: 5,
                    customGstInput: '',
                    assignedIds: allParticipantIds,
                    animateOnMount: true,
                  },
                ])
              }
              className="min-h-[44px] w-full rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] text-xs font-medium text-[#141413] hover:bg-[#F3F1EA]"
            >
              <Plus className="mr-2 size-4" strokeWidth={1.5} />
              Add Dish
            </Button>

            {/* Optional Proportional Extra Charge / Discount */}
            <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-4">
              <button
                type="button"
                onClick={() => setShowAdjustment((prev) => !prev)}
                className="flex min-h-[44px] w-full items-center justify-between text-left text-xs font-medium text-[#141413] md:min-h-[36px]"
              >
                <span>
                  + Add extra charge or discount (proportional)
                </span>
                <span className="text-ink-muted">
                  {showAdjustment ? 'Hide' : 'Optional'}
                </span>
              </button>

              {showAdjustment && (
                <div className="mt-3 flex flex-col gap-3 border-t border-[#E6E4DD] pt-3 sm:flex-row">
                  <div className="grid grid-cols-2 rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] p-1 sm:w-52">
                    <button
                      type="button"
                      onClick={() => setAdjustmentType('charge')}
                      className={cn(
                        'min-h-[44px] rounded-[6px] px-2 text-xs font-medium md:min-h-[36px]',
                        adjustmentType === 'charge'
                          ? 'bg-[#141413] text-[#FFFFFF]'
                          : 'text-ink-secondary',
                      )}
                    >
                      Charge (+₹)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjustmentType('discount')}
                      className={cn(
                        'min-h-[44px] rounded-[6px] px-2 text-xs font-medium md:min-h-[36px]',
                        adjustmentType === 'discount'
                          ? 'bg-[#141413] text-[#FFFFFF]'
                          : 'text-ink-secondary',
                      )}
                    >
                      Discount (-₹)
                    </button>
                  </div>

                  <Input
                    inputMode="decimal"
                    value={adjustmentInput}
                    onChange={(e) => setAdjustmentInput(e.target.value)}
                    placeholder="50.00"
                    className="h-11 flex-1 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </form>
    </ResponsiveSheet>
  )
}

function DishDraftRowCard({
  dish,
  index,
  totalDishes,
  participants,
  allParticipantIds,
  animateOnMount,
  onUpdate,
  onRemove,
  onApplyGstToAll,
  onToggleFriend,
}: {
  dish: DraftDishRow
  index: number
  totalDishes: number
  participants: WorkspaceParticipant[]
  allParticipantIds: Id<'participants'>[]
  animateOnMount: boolean
  onUpdate: (patch: Partial<DraftDishRow>) => void
  onRemove: () => void
  onApplyGstToAll: () => void
  onToggleFriend: (pid: Id<'participants'>) => void
}) {
  const rowRef = useRef<HTMLDivElement | null>(null)
  useExpandReveal(rowRef, dish.localId, animateOnMount)

  const basePaise = tryParsePositiveRupees(dish.baseInput)
  const gstBps = resolveDishGstBps(dish)
  const taxPaise =
    basePaise && gstBps !== null
      ? calculateItemTaxPaise(basePaise, gstBps)
      : null

  return (
    <div
      ref={rowRef}
      data-testid={`dish-row-${String(index)}`}
      className="flex flex-col gap-3 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">
          Dish #{String(index + 1)}
        </span>
        {totalDishes > 1 && (
          <button
            type="button"
            aria-label={`Remove dish ${String(index + 1)}`}
            onClick={onRemove}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-[8px] px-3 text-xs font-medium text-[#C2412D] hover:bg-[#FDF1EE] md:min-h-[36px]"
          >
            <Trash2 className="size-4" strokeWidth={1.5} />
            Remove
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-7">
          <Input
            value={dish.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            placeholder="Thukpa"
            aria-label={`Dish ${String(index + 1)} name`}
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
          />
        </div>
        <div className="sm:col-span-5">
          <Input
            inputMode="decimal"
            value={dish.baseInput}
            onChange={(e) => onUpdate({ baseInput: e.target.value })}
            placeholder="Base ₹ (600)"
            aria-label={`Dish ${String(index + 1)} base amount`}
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-medium tabular-nums"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {([0, 5, 12, 18, 'custom'] as const).map((preset) => {
              const active = dish.gstPreset === preset
              return (
                <button
                  key={String(preset)}
                  type="button"
                  onClick={() => onUpdate({ gstPreset: preset })}
                  className={cn(
                    'min-h-[44px] min-w-[44px] rounded-[8px] border px-3 text-xs font-medium tabular-nums transition-colors md:min-h-[36px]',
                    active
                      ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                      : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413]',
                  )}
                >
                  {preset === 'custom' ? 'Custom' : `${String(preset)}%`}
                </button>
              )
            })}
          </div>

          {totalDishes > 1 && (
            <button
              type="button"
              onClick={onApplyGstToAll}
              className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-ink-secondary underline-offset-2 hover:text-[#141413] hover:underline md:min-h-[36px]"
            >
              Apply GST to all
            </button>
          )}
        </div>

        {dish.gstPreset === 'custom' && (
          <Input
            inputMode="decimal"
            value={dish.customGstInput}
            onChange={(e) => onUpdate({ customGstInput: e.target.value })}
            placeholder="Custom GST % (e.g. 2.5)"
            className="h-10 w-44 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] text-xs tabular-nums"
          />
        )}

        {basePaise && taxPaise !== null && (
          <p className="text-xs font-medium text-[#B45309] tabular-nums">
            +{formatPaiseToINR(taxPaise)} GST ={' '}
            {formatPaiseToINR(basePaise + taxPaise)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-secondary">
            Shared by ({dish.assignedIds.length})
          </span>
          <button
            type="button"
            onClick={() => onUpdate({ assignedIds: allParticipantIds })}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] px-2 text-xs font-medium text-ink-secondary underline-offset-2 hover:underline md:min-h-[36px] md:min-w-[36px]"
          >
            All
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {participants.map((p) => {
            const selected = dish.assignedIds.includes(p._id)
            return (
              <button
                key={p._id}
                type="button"
                onClick={() => onToggleFriend(p._id)}
                className={cn(
                  'min-h-[44px] rounded-[8px] border px-3 text-xs font-medium transition-colors md:min-h-[36px]',
                  selected
                    ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                    : 'border-[#E6E4DD] bg-[#FAF9F6] text-[#141413]',
                )}
              >
                {p.name}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
