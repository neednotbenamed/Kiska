import { parsePercentToBps, parseRupeesToPaise } from '../../../../shared/math'
import type { Id } from '../../../../convex/_generated/dataModel'
import { paiseToInputString } from '@/lib/format'
import type { WorkspaceExpense } from '@/lib/types'

export type GstPreset = 0 | 5 | 12 | 18 | 'custom'

export interface DraftDishRow {
  localId: string
  name: string
  baseInput: string
  gstPreset: GstPreset
  customGstInput: string
  assignedIds: Id<'participants'>[]
  animateOnMount?: boolean
}

export function makeDishId(): string {
  return `dish-${Math.random().toString(36).slice(2, 9)}`
}

function bpsToPreset(gstBps: number): { preset: GstPreset; custom: string } {
  if (gstBps === 0) return { preset: 0, custom: '' }
  if (gstBps === 500) return { preset: 5, custom: '' }
  if (gstBps === 1200) return { preset: 12, custom: '' }
  if (gstBps === 1800) return { preset: 18, custom: '' }
  return { preset: 'custom', custom: String(gstBps / 100) }
}

export function resolveDishGstBps(row: DraftDishRow): number | null {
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

export function tryParsePositiveRupees(raw: string): number | null {
  try {
    const p = parseRupeesToPaise(raw)
    return p > 0 ? p : null
  } catch {
    return null
  }
}

export function buildInitialDishes(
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
