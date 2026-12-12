# Kiska

Kiska is a real-time trip expense splitter for groups, supporting equal splits, participant subsets, and itemized bills with per-item GST. It computes exact paise-level balances and settles debts in the fewest possible UPI transfers.

## Database Schema

- **`rooms`**: Trip workspaces keyed by a short shareable room code (`roomKey`), title, currency (`INR`), and creation timestamp.
- **`participants`**: Members belonging to a room, storing display name, optional UPI ID (`vpa`), and active status.
- **`expenses`**: Recorded bills linked to a room and payer (`paidById`), supporting `equal`, `subset`, and `itemized` split modes with total amount in integer paise.
- **`expenseItems`**: Line items for `itemized` expenses, storing item name, base amount in paise, GST rate (`0`, `5`, `12`, `18`), and assigned participant IDs.
- **`settlements`**: Recorded payments between two participants in a room, tracked in integer paise with timestamp and settlement status.

## Splitting & Settlement Formula

1. **Integer Paise Arithmetic**: All currency values are converted to integer paise (`1 INR = 100 paise`) prior to calculation to prevent floating-point drift.
2. **Per-Item GST & Share Allocation**: For itemized bills, each line item computes `gross = base + round(base * gstRate / 100)` and divides `gross` across its `k` selected participants (`floor(gross / k)` with deterministic `1`-paisa remainder distribution).
3. **Net Balance**: For each participant `p`, `net[p] = totalPaid[p] - totalShare[p] + settlementsPaid[p] - settlementsReceived[p]`, where the sum across all participants is `0`.
4. **Minimum-Transfer Debt Simplification**: Participants are partitioned into creditors (`net > 0`) and debtors (`net < 0`), sorted by magnitude, and greedily matched (`min(credit, -debt)`) to produce at most `N - 1` transfers.

## Edge Cases Solved

- **Zero-sum remainder rounding**: Odd-paise splits (e.g., `₹100 / 3`) distribute remaining paise deterministically so total shares always equal the exact bill total.
- **Mixed GST rates on one receipt**: Food (`5%`), specialty items (`18%`), and exempt items (`0%`) calculate tax per line item before splitting among only the consumers of that item.
- **Partial-group subsets**: Expenses such as shared cabs exclude non-participating trip members without distorting overall room totals.
- **Over-settlement & mid-trip edits**: Editing, deleting, or adding expenses recomputes net balances and pending UPI transfers immediately without stale settlement state.
