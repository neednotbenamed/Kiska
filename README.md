# Kiska

Kiska splits shared trip expenses in INR across equal bills, subset splits, and itemized restaurant receipts with per-dish GST. Groups track exact paise balances in live rooms and settle remaining debts with camera-scannable UPI QR codes.

Stack: React, TypeScript, Tailwind CSS, Convex.

## Database schema

Room data lives across six Convex tables queried through indexes:

| Table | Indexes | Purpose and stored fields |
|---|---|---|
| `trips` | `by_code` | Room metadata: 6-character `code` omitting `0`, `O`, `1`, `I`, and `L`, `name`, `currency` (`INR`), optional `hostParticipantId`, `isDemo`, and `createdAt`. |
| `participants` | `by_trip`, `by_trip_nameLower` | Group members: `name`, `nameLower`, optional `upiId`, `avatarColor`, `isClaimed`, PBKDF2-SHA256 `passcodeHash` and `passcodeSalt`, `failedPinAttempts`, `pinLockedUntil`, and `role` (`host` or `member`). |
| `sessions` | `by_tokenHash`, `by_participant`, `by_trip` | Browser tab sessions storing SHA-256 `tokenHash`, `tripId`, `participantId`, and `expiresAt`. |
| `expenses` | `by_trip` | Expense records with `paidById`, `createdById`, `splitMode` (`equal`, `subset`, `itemized`), `subtotalPaise`, `totalTaxPaise`, `adjustmentPaise`, `totalPaise`, `expenseDate`, plus `participantIds` and `computedShares` snapshots. |
| `expenseItems` | `by_expense`, `by_trip` | Itemized receipt lines with `expenseId`, `name`, `basePaise`, `gstBps`, `taxPaise`, `totalPaise`, and `assignedParticipantIds`. |
| `settlements` | `by_trip` | Repayments between `fromParticipantId` and `toParticipantId` storing `amountPaise`, optional `note`, `createdById`, and `paidAt`. |

Storing `participantIds` and `computedShares` snapshots on each `expenses` row keeps historical splits intact when new friends join mid-trip, while `expenseItems` stores line-level dishes and GST separately for receipt inspection.

Public room reads and Bearer-token writes are also served by `convex/http.ts` at `POST /api/trips`, `GET /api/trips/:code`, `GET /api/trips/:code/dashboard`, `GET` and `POST /api/trips/:code/expenses`, and `GET` and `POST /api/trips/:code/settlements`.

## Splitting and settlement formula

Currency inputs parse from decimal strings into integer paise (`1 INR = 100 paise`) with `parseRupeesToPaise`, and tax rates convert to integer basis points (`0` to `10000` bps) with `parsePercentToBps`. Arithmetic stays in integers and `BigInt` throughout.

Equal and subset bills over `n` participants assign each person `floor(totalPaise / n)` plus `1` paisa for the first `totalPaise mod n` entries, ordering non-payers ahead of the payer and breaking ties by `participantId`.

Itemized receipts compute per-dish half-up integer tax from the item base and GST rate:

```text
taxPaise = floor((basePaise * gstBps + 5000) / 10000)
```

Each dish splits `basePaise + taxPaise` across its assigned diners, giving extra remainder paise to participants with fewer cumulative rounding paise earlier in the same bill (then non-payers, then `participantId`). Optional surcharges or discounts (`adjustmentPaise`) distribute proportionally across pre-adjustment diner shares using Hamilton's largest remainder method, clamped so bill totals stay positive and shares stay non-negative.

Each participant's net balance is computed from expenses and settlements:

```text
netPaise = (paidPaise - actualSharePaise) + settlementsSentPaise - settlementsReceivedPaise
```

Because repayments only move values between `settlementsSent` and `settlementsReceived`, `sum(net) = 0` holds across the room and `totalTripSpendPaise` reflects only logged expenses. The simplifier (`simplifyDebts`) runs in two passes: first matching equal opposing balances (`debt == credit`) in direct transfers, then greedily matching remaining sorted debtors and creditors without pass-through intermediaries.

## Edge cases

- Decimal strings such as `0.29` truncate to `28` under naive binary float scaling (`0.29 * 100 = 28.9999...`); integer string parsing rejects invalid decimals while matching every value from `0.01` to `99.99`.
- Sequential dishes on one bill can skew remainder paise toward whichever person sorts first; tracking prior rounding paise per bill keeps three `₹100` dishes across three diners at `₹100.00` each.
- Adding a friend mid-trip leaves earlier equal bills unchanged because each expense persists the `participantIds` active when created; friends referenced by any expense or settlement cannot be deleted.
- Partial repayments reduce only the active net debt up to `min(-net[from], net[to])`, rejecting overpayments on the server while keeping total trip spend unchanged.
- Editing a past expense downward after payments have been logged flips the creditor and debtor direction so the former recipient owes a refund.
- Locking accounts after five bad PIN guesses runs inside an internal mutation paired with the PBKDF2 verification action so failed-attempt counters commit even when login returns an error.
- UPI payouts enforce `<prefix>@<handle>` addresses (automatically extracting `pa` from pasted `upi://` links), encode literal `@` in `pa=` without bank-limit-triggering `upi://pay` browser links, and prompt for a bank or app extension when only a prefix is typed.
- Opening the interactive walkthrough always reuses canonical room `ARUN26` (`openArunachalDemoTrip`) and resets atomically (`resetArunachalDemoTrip`) by clearing child rows inside a single mutation.
