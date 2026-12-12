# Kiska

Kiska is a real-time trip expense splitter for groups, supporting equal splits, participant subsets, and itemized bills with per-item GST. It computes exact paise-level balances and settles debts in the fewest possible UPI transfers.

## Database Schema

- **`rooms`**: Trip workspaces keyed by a short shareable room code (`roomKey`), title, currency (`INR`), and creation timestamp.
- **`participants`**: Members belonging to a room, storing display name, optional UPI ID (`vpa`), and active status.
- **`expenses`**: Recorded bills linked to a room and payer (`paidById`), supporting `equal`, `subset`, and `itemized` split modes with total amount in integer paise.
- **`expenseItems`**: Line items for `itemized` expenses, storing item name, base amount in paise, GST rate (`0`, `5`, `12`, `18`), and assigned participant IDs.
- **`settlements`**: Recorded payments between two participants in a room, tracked in integer paise with timestamp and settlement status.

## Splitting & Settlement Formula

1. **Integer Paise & Basis Points**: Currency inputs (`parseRupeesToPaise`) parse decimal strings directly to integer paise (`1 INR = 100 paise`), and GST rates (`parsePercentToBps`) parse percentages to integer basis points (`0 <= bps <= 10000`) with zero floating-point multiplication.
2. **Per-Item GST & Intra-Bill Fairness**: Each itemized dish calculates half-up integer tax `floor((base * gstBps + 5000) / 10000)` and splits `base + tax` across its selected diners (`floor(total / n)`), assigning `+1` remainder paise by fewest prior rounding paise in the bill, then non-payers before the payer, then `participantId`.
3. **Proportional Adjustments**: Optional bill surcharges or discounts distribute via Hamilton's Largest Remainder Method on non-negative `BigInt` remainders, clamped so `grandTotalPaise > 0` and every diner share stays `>= 0`.
4. **Net Balance**: For each participant `p`, `net[p] = (paid[p] - share[p]) + settlementsSent[p] - settlementsReceived[p]`, preserving `sum(net) === 0` without inflating total trip spend from repayments.
5. **Two-Pass Minimum Transfers**: `simplifyDebts` first cancels equal opposing pairs (`debt === credit`) in single transfers, then runs a sorted two-pointer greedy pass over remaining debtors and creditors with zero pass-through middlemen.

## Edge Cases Solved

- **Float truncation (`0.29 -> 28`)**: Verified across all `9,999` decimal strings from `0.01` to `99.99` with strict rejection of negatives, `NaN`, and `>2` decimal places.
- **Odd splits & multi-dish skew**: Splits like `₹100 / 3` sum strictly to `10000` paise, and 3 identical `₹100` dishes across 3 diners balance to `10000` paise each via cumulative bill-level rounding tracking.
- **Mixed per-item GST & over-discounts**: Fractional GST (`₹133.33 @ 5% -> 667 paise`) rounds half-up per item, while excessive discounts clamp cleanly so the bill remains positive and no diner owes a negative share.
- **Partial repayments & retroactive edits**: Repayments update net balances without changing total trip spend, and downward expense edits cleanly reverse transfer direction into a refund.
- **Debt chains & exact-pair cancellation**: Collapses transitive chains (`A -> B -> C`) and settles matching opposing balances in fewer transfers; verified across `1,000` randomized multi-mode trips.
- **UPI interoperability**: Differentiates VPAs from `8–10` digit UPI numbers and emits clean P2P `upi://pay` links with `%20` encoding and no merchant lock tags.
