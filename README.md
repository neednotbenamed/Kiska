# Kiska

Kiska is a real-time trip expense splitter for groups, supporting equal splits, participant subsets, and itemized bills with per-item GST. It computes exact paise-level balances and settles debts in the fewest possible UPI transfers.

## Database Schema

- **`trips`** (`by_code`): Trip workspaces keyed by a unique 6-character uppercase code omitting `0/O/1/I/L`, title, `INR` currency, `hostParticipantId`, `isDemo` flag, and creation timestamp.
- **`participants`** (`by_trip`, `by_trip_nameLower`): Trip members storing display name, normalized `nameLower`, optional validated `upiId`, `isClaimed` state, salted PBKDF2-SHA256 `passcodeHash` / `passcodeSalt`, brute-force lockout counters (`failedPinAttempts`, `pinLockedUntil`), and `role` (`host | member`).
- **`sessions`** (`by_tokenHash`, `by_participant`, `by_trip`): Per-room 32-byte session tokens stored strictly as SHA-256 hashes with expiry timestamps.
- **`expenses`** (`by_trip`): Server-authoritative bills (`equal | subset | itemized`) storing `paidById`, `createdById`, immutable `participantIds` snapshots, `subtotalPaise`, `totalTaxPaise`, `adjustmentPaise`, `totalPaise`, `computedShares`, and `expenseDate`.
- **`expenseItems`** (`by_expense`, `by_trip`): Itemized line entries storing `name`, `basePaise`, `gstBps`, `taxPaise`, `totalPaise`, and `assignedParticipantIds`.
- **`settlements`** (`by_trip`): Recorded repayments between two participants (`fromParticipantId`, `toParticipantId`, `amountPaise`, optional `note`, `paidAt`).

## Splitting & Settlement Formula

1. **Integer Paise & Basis Points**: Currency inputs (`parseRupeesToPaise`) parse decimal strings directly to integer paise (`1 INR = 100 paise`), and GST rates (`parsePercentToBps`) parse percentages to integer basis points (`0 <= bps <= 10000`) with zero floating-point multiplication.
2. **Per-Item GST & Intra-Bill Fairness**: Each itemized dish calculates half-up integer tax `floor((base * gstBps + 5000) / 10000)` and splits `base + tax` across its selected diners (`floor(total / n)`), assigning `+1` remainder paise by fewest prior rounding paise in the bill, then non-payers before the payer, then `participantId`.
3. **Proportional Adjustments**: Optional bill surcharges or discounts distribute via Hamilton's Largest Remainder Method on non-negative `BigInt` remainders, clamped so `grandTotalPaise > 0` and every diner share stays `>= 0`.
4. **Net Balance**: For each participant `p`, `net[p] = (paid[p] - share[p]) + settlementsSent[p] - settlementsReceived[p]`, preserving `sum(net) === 0` without inflating total trip spend from repayments.
5. **Two-Pass Minimum Transfers**: `simplifyDebts` first cancels equal opposing pairs (`debt === credit`) in single transfers, then runs a sorted two-pointer greedy pass over remaining debtors and creditors with zero pass-through middlemen.

## REST HTTP Surface

- `POST /api/trips` — Create a trip room and host session (`201`)
- `GET /api/trips/:code` — Fetch room metadata and sanitized participants (`200`)
- `GET /api/trips/:code/dashboard` — Fetch live trip spend, net balances, audit breakdown, and simplified transfers (`200`)
- `GET /api/trips/:code/expenses` & `POST /api/trips/:code/expenses` — List or create server-validated expenses (Bearer token required on writes)
- `GET /api/trips/:code/settlements` & `POST /api/trips/:code/settlements` — List or record overpayment-guarded settlements (Bearer token required on writes)

## Edge Cases Solved

- **Float truncation (`0.29 -> 28`)**: Verified across all `9,999` decimal strings from `0.01` to `99.99` with strict rejection of negatives, `NaN`, and `>2` decimal places.
- **Odd splits & multi-dish skew**: Splits like `₹100 / 3` sum strictly to `10000` paise, and 3 identical `₹100` dishes across 3 diners balance to `10000` paise each via cumulative bill-level rounding tracking.
- **Mixed per-item GST & over-discounts**: Fractional GST (`₹133.33 @ 5% -> 667 paise`) rounds half-up per item, while excessive discounts clamp cleanly so the bill remains positive and no diner owes a negative share.
- **Partial repayments, overpayment & retroactive edits**: Repayments update net balances without changing total trip spend, overpayments above `min(-net[from], net[to])` are rejected, and downward expense edits cleanly reverse transfer direction into a refund.
- **Debt chains & exact-pair cancellation**: Collapses transitive chains (`A -> B -> C`) and settles matching opposing balances in fewer transfers; verified across `1,000` randomized multi-mode trips.
- **PIN lockout, claiming & UPI protection**: Five consecutive failed PIN checks lock verification for 60s across atomic action/mutation boundaries; host PIN reset revokes sessions and enables case-insensitive re-claiming without losing balances; payout UPI updates require PIN verification in non-demo rooms; participants referenced in expenses or settlements cannot be deleted.
- **Role-aware settlements & camera-first UPI QR**: Partitions minimum transfers strictly into `You Owe` (`Pay via QR` / `Mark Paid`), `Owed to You` (`Show My QR` / `Mark Received`), and `Other Group Transfers` (`Copy Reminder` / `Record`), avoids unsigned browser `upi://pay` deep-link buttons that trigger bank-limit blocks, enforces strict VPA (`<prefix>@<handle>`) validation with an inline bank/app extension picker when a prefix lacks `@handle`, extracts `pa` from pasted `upi://` links, and preserves literal `@` in `pa=` across Universal and Pre-filled Amount QRs.
