# Kiska

Kiska tracks shared group trip expenses in INR across equal splits, participant subsets, and itemized restaurant receipts with per-dish GST. Groups compute exact paise balances inside live rooms and settle remaining debts with camera-scannable UPI QR codes.

Stack: React, TypeScript, Tailwind CSS, Convex.
Live app: pending deployment.

## Database schema

Workspace data lives across six Convex tables queried through declared indexes. Every query and mutation scopes documents to a room `tripId` backed by runtime argument validators.

### `trips`

Stores one record per trip workspace, indexed by `by_code` on `code`.

- `code` (`string`): 6-character uppercase room key chosen from an unambiguous alphabet omitting `0`, `O`, `1`, `I`, and `L`. `ARUN26` is reserved exclusively for the interactive demo room so random room generation never collides with it.
- `name` (`string`): Trip title normalized to trimmed single spacing (at most 80 characters).
- `currency` (`"INR"`): Fixed currency literal for integer-paisa calculations.
- `hostParticipantId` (optional `Id<"participants">`): References the participant with `role: "host"`, patched right after seeding the initial member row.
- `isDemo` (`boolean`): Marks the canonical `ARUN26` demo room (allowing the quick header perspective bar and displaying `Demo PIN: 1111` cues).
- `createdAt` (`number`): Creation timestamp in epoch milliseconds.

### `participants`

Stores room members indexed by `by_trip` (`tripId`) and `by_trip_nameLower` (`tripId`, `nameLower`).

- `tripId` (`Id<"trips">`): Parent trip foreign key.
- `name` (`string`) and `nameLower` (`string`): Display name (up to 60 characters) and its lowercased key used to enforce case-insensitive uniqueness inside each room.
- `upiId` (optional `string`): Normalized lowercase `<prefix>@<handle>` payment address validated via `parseUpiId`.
- `avatarColor` (`string`): Palette swatch assigned deterministically from member order.
- `isClaimed` (`boolean`), `passcodeHash` (optional `string`), `passcodeSalt` (optional `string`), `failedPinAttempts` (`number`), `pinLockedUntil` (optional `number`): Authentication state storing 50,000-iteration PBKDF2-SHA256 digests paired with 16-byte random salts.
- `role` (`"host" | "member"`): Authorizes Host PIN resets (`hostResetParticipantPin`).

The `sanitizeParticipant` helper removes `passcodeHash`, `passcodeSalt`, `failedPinAttempts`, and `pinLockedUntil` before any query, mutation, or HTTP endpoint returns participant objects.

### `sessions`

Stores active client sessions indexed by `by_tokenHash` (`tokenHash`), `by_participant` (`participantId`), and `by_trip` (`tripId`).

- `tokenHash` (`string`): SHA-256 hex digest of the raw 32-byte client token held in `sessionStorage`.
- `tripId` (`Id<"trips">`) and `participantId` (`Id<"participants">`): Bind the session to one room and one claimed participant.
- `createdAt` (`number`) and `expiresAt` (`number`): 30-day expiry window revoked on logout, Host PIN reset, or demo reset.

### `expenses`

Stores logged bills indexed by `by_trip` (`tripId`).

- `tripId` (`Id<"trips">`), `paidById` (`Id<"participants">`), `createdById` (`Id<"participants">`): Link the bill to its room, payer, and creator.
- `splitMode` (`"equal" | "subset" | "itemized"`): Identifies how member shares were computed.
- `subtotalPaise` (`number`), `totalTaxPaise` (`number`), `adjustmentPaise` (`number`), `totalPaise` (`number`): Server-computed monetary breakdown in integer paise.
- `participantIds` (`Id<"participants">[]`) and `computedShares` (`{ participantId, sharePaise, roundingDeltaPaise }[]`): Immutable snapshots captured when the bill is written or edited. Storing snapshots directly on `expenses` preserves historical shares if members join, rename, or reset later.
- `expenseDate` (`string`), `createdAt` (`number`), `updatedAt` (`number`): ISO date label (`YYYY-MM-DD`) and mutation timestamps.

### `expenseItems`

Stores child dish rows for itemized bills indexed by `by_expense` (`expenseId`) and `by_trip` (`tripId`). Room reads load `expenses` and `expenseItems` in two parallel `by_trip` queries and join them in memory.

- `expenseId` (`Id<"expenses">`) and `tripId` (`Id<"trips">`): Parent expense and room keys (cascade-deleted when an expense is edited or removed).
- `name` (`string`): Line item label.
- `basePaise` (`number`), `gstBps` (`number`), `taxPaise` (`number`), `totalPaise` (`number`): Pre-tax cost, tax rate in basis points (`0` to `10000`), half-up integer tax, and total (`basePaise + taxPaise`).
- `assignedParticipantIds` (`Id<"participants">[]`): Subset of diners sharing that individual dish.

### `settlements`

Stores repayments between friends indexed by `by_trip` (`tripId`).

- `tripId` (`Id<"trips">`), `fromParticipantId` (`Id<"participants">`), `toParticipantId` (`Id<"participants">`): Room and direction of repayment.
- `amountPaise` (`number`), `note` (optional `string`), `createdById` (`Id<"participants">`), `paidAt` (`number`): Recorded amount, optional payment reference (such as `"GPay"` or `"Cash"`), attribution, and timestamp.

### REST HTTP endpoints

Public reads and Bearer-token writes run through `convex/http.ts` with CORS headers (`OPTIONS` returns `204`). Domain errors map directly to HTTP statuses (`401` for missing or invalid Bearer tokens, `403` for PIN lockouts, wrong PINs, or non-host PIN resets, `404` for unknown rooms or routes, and `400` for validation or overpayment rejections).

| Method | Path | Authentication | Purpose and status codes |
|---|---|---|---|
| `POST` | `/api/trips` | Public | Creates a new room with Host profile, hashed PIN, and session token (`201`, `400`). |
| `GET` | `/api/trips/:code` | Public | Returns room metadata and sanitized participants (`200`, `404`). |
| `GET` | `/api/trips/:code/dashboard` | Public | Returns total trip spend, per-member net balances, audit breakdowns, and simplified transfers (`200`, `404`). |
| `GET` | `/api/trips/:code/expenses` | Public | Lists room expenses with attached itemized child rows (`200`, `404`). |
| `POST` | `/api/trips/:code/expenses` | `Authorization: Bearer <token>` | Validates inputs server-side and creates an equal, subset, or itemized expense (`201`, `400`, `401`, `404`). |
| `GET` | `/api/trips/:code/settlements` | Public | Lists recorded repayments in reverse chronological order (`200`, `404`). |
| `POST` | `/api/trips/:code/settlements` | `Authorization: Bearer <token>` | Records an overpayment-guarded repayment between two room members (`201`, `400`, `401`, `404`). |

## Splitting and settlement formula

All accounting logic runs in pure TypeScript under `shared/math/` with zero browser or Convex dependencies. Both the UI previews and Convex database mutations call the same functions.

### Integer-paisa and basis-point parsing

`parseRupeesToPaise` avoids IEEE-754 floating-point scaling (`Number(raw) * 100`) by reading whole-rupee and two-digit fractional substrings separately and combining them in integer arithmetic (`1 INR = 100 paise`). `parsePercentToBps` converts tax percentages the same way into integer basis points (`0 <= gstBps <= 10000`, so `5% = 500` bps and `2.5% = 250` bps).

Every calculation helper verifies `Number.isSafeInteger` on inputs and sums, rejecting negative values, blank participant lists, duplicate IDs, or inputs with three or more decimal places.

### Equal and subset splits

Splitting `totalPaise` across `n` unique participants computes:

```text
q = floor(totalPaise / n)
r = totalPaise mod n
```

Every participant starts with quotient `q`. The `r` remainder paise (`0 <= r < n`) are distributed `+1` paisa at a time (`roundingDeltaPaise = 1`) after sorting participants by:

1. Ascending prior rounding count accumulated earlier in the same bill (`priorRoundingCounts`).
2. Non-payers sorted ahead of `paidById`.
3. Ascending lexicographic order on `participantId`.

Putting non-payers first yields predictable tie-breaking on single bills, while carrying cumulative bill-level rounding counts prevents leftover pennies from compounding onto one member on multi-dish bills.

### Itemized GST and proportional adjustments

For each line item on an itemized bill, integer half-up GST is added before splitting across that item's assigned diners (`assignedParticipantIds`):

```text
taxPaise  = floor((basePaise * gstBps + 5000) / 10000)
dishTotal = basePaise + taxPaise
```

A diner who eats only `5%` GST dishes bears zero tax from another diner's `18%` GST dish. Item subtotals (`itemsSharePaise[p]`) sum across every dish for each diner, forming the weights for `allocateProportionalPaise`.

When a bill adds a surcharge (`adjustmentPaise > 0`) or applies a discount (`adjustmentPaise < 0`), `allocateProportionalPaise` distributes the adjustment via Hamilton's largest remainder method using `BigInt` multiplication to avoid signed remainder quirks and 53-bit integer overflow:

```text
numerator[p] = BigInt(|adjustmentPaise|) * BigInt(itemsSharePaise[p])
base[p]      = Number(numerator[p] / BigInt(itemsTotalPaise))
rem[p]       = numerator[p] mod BigInt(itemsTotalPaise)
```

Remaining `|adjustmentPaise| - sum(base)` units go `+1` at a time sorted by descending `rem[p]` (ties broken by ascending `participantId`). Discounts are clamped at `max(extraChargePaise, -(itemsTotalPaise - 1))` so `grandTotalPaise >= 1` paisa and every participant's combined share (`itemsSharePaise + adjustmentSharePaise`) stays `>= 0`.

### Net balance identity

Each participant `p` starts with paid minus owed across all logged bills, then adds repayments sent and subtracts repayments received:

```text
netPaise[p] = (paidPaise[p] - actualSharePaise[p]) + settlementsSentPaise[p] - settlementsReceivedPaise[p]
```

Because each settlement shifts an identical `k` paise from sender `settlementsSentPaise` into receiver `settlementsReceivedPaise`, two invariants hold after every expense edit, settlement, or undo:

- `sum(netPaise) = 0` across all participants in the room.
- `totalTripSpendPaise` equals the sum of logged expenses alone and remains constant as friends pay one another back.

Participants with `netPaise > 0` are creditors, and participants with `netPaise < 0` are debtors.

### Two-pass minimum-payment debt simplification

`simplifyDebts` asserts `sum(netPaise) = 0`, separates debtors (`|netPaise|`) and creditors (`netPaise`), sorts both descending by magnitude (tie-breaking on ascending `participantId`), and matches balances in two deterministic passes:

1. Pass 1 cancels exact opposing pairs where an unsettled debtor equals an unsettled creditor (`debt == credit`), clearing both in a single payment.
2. Pass 2 scans remaining sorted debtors and creditors with two pointers, transferring `min(remainingDebt, remainingCredit)` per step until every net balance reaches zero.

Senders always come from `net < 0` and receivers always come from `net > 0`, which avoids transitive hops (`A -> B -> C`) and caps the transfer count at `N - 1` across `N` active members.

### Settlement progress calculation

Both the room header progress bar and the Home screen walkthrough card measure repayment progress through `computeSettlementProgress`:

```text
totalPoolPaise = settledPaise + remainingPaise
settledPercent = (settledPaise / totalPoolPaise) * 100
```

Because `totalPoolPaise` sums already-logged settlements with pending simplified transfers, paying back half of a trip moves the settled percentage upward monotonically even as individual debtor and creditor transfer lines shrink.

### Worked Arunachal Pradesh trip example

The canonical `ARUN26` trip demonstrates all three split modes together across four friends:

1. Tawang Roadside Momos (Equal across 4): Aarav pays `₹400.00` (`40000` paise). Each friend's share is `₹100.00`.
2. Shared Sumo Cab (Subset of 3): Bhavya pays `₹900.00` (`90000` paise) for Bhavya, Charan, and Diya. Those three owe `₹300.00` each; Aarav owes `₹0.00`.
3. Bomdila Restaurant (Itemized GST): Charan pays `₹1,110.00` (`111000` paise) across three dishes:
   - Thukpa (`₹600.00` base + `5%` GST = `₹630.00`) split across Aarav, Bhavya, and Charan = `₹210.00` each.
   - Special Platter (`₹400.00` base + `18%` GST = `₹472.00`) assigned only to Diya = `₹472.00`.
   - Bottled Water (`₹8.00` base + `0%` GST = `₹8.00`) split across all 4 = `₹2.00` each.

Combining all three bills produces exact zero-sum net balances:

| Member | Paid | Itemized / trip share | Net balance |
|---|---|---|---|
| Aarav | `₹400.00` | `₹100.00 + ₹0.00 + ₹212.00 = ₹312.00` | `+₹88.00` (`+8800`) |
| Bhavya | `₹900.00` | `₹100.00 + ₹300.00 + ₹212.00 = ₹612.00` | `+₹288.00` (`+28800`) |
| Charan | `₹1,110.00` | `₹100.00 + ₹300.00 + ₹212.00 = ₹612.00` | `+₹498.00` (`+49800`) |
| Diya | `₹0.00` | `₹100.00 + ₹300.00 + ₹474.00 = ₹874.00` | `-₹874.00` (`-87400`) |

Total trip spend is `₹2,410.00` (`241000` paise), `8800 + 28800 + 49800 - 87400 = 0`, and `simplifyDebts` settles the trip in three transfers (`Diya -> Charan ₹498.00`, `Diya -> Bhavya ₹288.00`, `Diya -> Aarav ₹88.00`).

## Edge cases solved

### Decimal string parsing and input limits

In IEEE-754 floating point, `0.29 * 100` evaluates to `28.999999999999996`, which truncates to `28` paise under `Math.floor`. Parsing rupees and tax rates straight from decimal substrings prevents binary float drift across all `9,999` values from `"0.01"` through `"99.99"`, while rejecting negative numbers, `NaN`, blank fields, and values with more than two decimal places.

### Multi-dish rounding fairness

On a restaurant bill with three separate `₹100.00` (`10000` paise) items each shared among three friends, resetting tie-breaking per dish would hand every `+1` leftover paisa to the first sorted friend (`₹100.02`, `₹99.99`, `₹99.99`). Passing cumulative `priorRoundingCounts` from dish to dish rotates each extra paisa across diners so every friend pays `₹100.00` (`3334 + 3333 + 3333`).

### Over-discount clamping

Applying a `₹2,000` discount to a `₹500` itemized bill would produce negative totals and invert balances if applied unchecked. Clamping adjustments at `-(itemsTotalPaise - 1)` paired with non-negative `BigInt` Hamilton allocation keeps the receipt positive (`>= 1` paisa) and ensures every member's share stays at or above zero.

### Mid-trip roster additions and Host PIN resets

Adding an unclaimed member mid-trip or calling `hostResetParticipantPin` preserves historical equal splits because each `expenses` row retains frozen `participantIds` and `computedShares` snapshots. After a Host PIN reset, sessions for that friend are deleted and the friend re-claims their profile case-insensitively with a new PIN while retaining prior paid and shared totals. Deleting a participant referenced by any existing expense or settlement is blocked on the server.

### Partial repayments, overpayments, and downward bill edits

Recording a `₹300.00` partial payment toward a `₹498.00` transfer drops remaining debt to `₹198.00` while keeping `totalTripSpendPaise` fixed at `₹2,410.00`. Server guards block any repayment larger than `min(-net[from], net[to])`. If an expense is edited downward after repayments have already been recorded, `netPaise` crosses zero and reverses the payment direction so the former recipient owes a refund.

### Brute-force PIN lockouts inside Convex actions

Convex mutations roll back all database writes when they throw an error. Both `loginWithPin` and `updateOwnUpiDetails` therefore execute as Convex actions that call internal mutations (`attemptPinLogin`, `attemptUpdateOwnUpiDetails`), returning `{ ok: false, code: "PIN_LOCKED" | "INVALID_PIN" }` on wrong attempts. That allows `failedPinAttempts` increments and the 60-second `pinLockedUntil` lockout after five bad attempts to commit atomically before the outer action throws `ConvexError`.

### VPA-only UPI URIs and role-aware Settle Up

`UpiIdInput` and backend validators accept `<prefix>@<handle>` handles matching `VPA_REGEX`, extract `pa` automatically when a user pastes a raw `upi://` link, and reveal an Indian bank and UPI app extension picker (`UPI_HANDLE_DIRECTORY`) whenever a prefix is typed without `@handle`.

`buildUpiPaymentLinks` emits two QR payloads preserving literal `@` in `pa=` and `%20` spaces (capped at 50 ASCII characters in `tn=`, with zero merchant parameters such as `mc`, `tr`, `orgid`, or `mode`):

```text
Universal QR:    upi://pay?pa=charan@oksbi&pn=Charan&cu=INR
Fixed-Amount QR: upi://pay?pa=charan@oksbi&pn=Charan&am=498.00&cu=INR&tn=Kiska%20Settlement
```

The QR modal renders only camera-scannable QR codes alongside copy and download actions, omitting browser `upi://` links that trigger bank-limit blocks on personal transfers. Meanwhile, the Settle Up panel splits active payments by session identity into `You owe` (`Pay via QR`, `Mark Paid`), `Owed to you` (`Show My QR`, `Mark Received`), and `Other group payments` (`Copy Reminder`, `Record`).

### Canonical demo lifecycle and explicit logout

Opening the walkthrough always resolves to `ARUN26` (`openArunachalDemoTrip`) with Charan set as `host` and each profile seeded with a unique-salt hash for PIN `"1111"`. Live walkthrough edits reflect immediately on the Home screen via `getDemoSummary`, explicit `Sign Out` marks client logout state synchronously before clearing the token so `RoomEntryGate` stays open for testing PIN `"1111"` entry or reclaiming a Host-reset profile, and `resetArunachalDemoTrip` deletes child records inside one transaction to restore the initial ledger.
