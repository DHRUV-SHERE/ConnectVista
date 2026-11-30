# API changes (frontend / admin wiring contract)

All paths are relative to `/api`. Auth is `Authorization: Bearer <accessToken>` (role always read from the DB).
Errors are always `{ success:false, message, errors? }` (400 validation, 401 auth, 403 role/ownership, 404, 409, 410, 500).
Every change below is **additive** unless marked **BREAKING**. Existing response keys were not renamed.

Common conventions
- Date filters: `from`, `to` accept `YYYY-MM-DD` or ISO. A date-only `to` is inclusive (end of that day, UTC). Invalid values are ignored.
- Pagination block (new list endpoints and every list marked "pagination"):
  `{ total, page, limit, pages, totalPages }` (`pages` and `totalPages` are the same number; older endpoints used one or the other).
- `limit` is clamped to 100 globally (default differs per endpoint).
- Search is case-insensitive, regex-escaped substring match.

---------------------------------------------------------------------------------------------------

## 1. Bookings (seeker / provider)

### Booking object additions (all booking responses: list, detail, create, accept, reject, cancel, complete, start, reschedule)
```
statusHistory: [{ status, at (ISO), by: 'seeker'|'provider'|'admin'|'system', note? }]
rescheduleRequest?: { status:'pending'|'accepted'|'rejected', proposedDate, proposedTime, previousDate, previousTime,
                      reason?, requestedAt, respondedAt?, responseNote? }
```
`statusHistory` is appended on create, accept, reject, start, complete (also via invoice generation), cancel and reschedule.
Old bookings without history are backfilled on read: `[{pending @createdAt by seeker}, {<current status> @completedAt||updatedAt}]`.

### PATCH `/bookings/:id/reschedule`  (seeker, booking owner)
Body: `{ bookingDate: ISO date (required), bookingTime: "HH:MM" (required), reason?: string<=500 }`
- Booking `pending`: the new slot is applied immediately (provider still has to accept the booking); provider is notified. `rescheduleApplied: true`.
- Booking `accepted`: a request with `rescheduleRequest.status = 'pending'` is stored, provider notified; booking date/time unchanged until the provider accepts. `rescheduleApplied: false`. Re-proposing replaces a pending request.
- Any other status -> 400. Past date -> 400. Same slot -> 400. Slot taken / outside provider working hours -> 400 (same rules as create).
Response 200: `{ success, message, data: <booking>, rescheduleApplied: boolean }`
Socket to provider: `booking:rescheduled` `{ booking:{id,status,date,time,previousDate,previousTime}, rescheduleStatus, notification }`

### PATCH `/bookings/:id/reschedule/respond`  (provider, booking owner)
Body: `{ action: 'accept'|'reject', note?: string<=500 }`
- 400 if there is no pending request. `accept` re-validates the slot (409 if it was taken meanwhile), then updates `bookingDate/bookingTime`.
Response 200: `{ success, message, data: <booking> }`
Socket to seeker: `booking:reschedule-accepted` | `booking:reschedule-rejected` `{ booking:{id,status,date,time}, notification }`

### PATCH `/bookings/:id/start`  (provider, booking owner)
`accepted|confirmed -> in-progress`. Response `{ success, message, data:<booking> }`. Socket to seeker `booking:started`.

### GET `/bookings/seeker` and GET `/bookings/provider`
New query params (existing `status`, `page`, `limit` still work; `limit` max is now 100):
| param | meaning |
|---|---|
| `status` | one status, comma list (`pending,accepted`), or `all` |
| `from`, `to` | range on `bookingDate` (`dateField=createdAt` switches to creation time) |
| `search` | 24-hex booking id, or counterpart name (seeker list: provider businessName/name; provider list: seeker name) |

Response shape unchanged: `{ success, data:{ bookings:[...], pagination:{page,limit,total,totalPages,pages}, stats? } }`
(`stats` = provider-wide totals, not filtered, as before.)

### GET `/bookings/provider/analytics`  (provider)  -- cached 60s per provider+params (`X-Cache` header)
Query: `from`, `to` (default last 30 days, max 366 days, else 400), `granularity=day|week|month` (default `day`; weeks start Monday; buckets in Asia/Kolkata).
Response 200:
```
{ success, data: {
  range: { from, to, granularity },
  earnings: { net, gross, platformFee, paidInvoices, onlineCredited, byMethod:[{method,net,gross,invoices}],
              pendingPayout, walletBalance },          // from paid Invoices in range (+ WalletTransaction online credits)
  bookings: { total, byStatus:{ pending, accepted, rejected, confirmed, 'in-progress', completed, cancelled, disputed } },  // by createdAt
  series: [{ date:'YYYY-MM-DD' (bucket start), bookings, completed, earnings(net), grossEarnings, platformFee }],  // zero-filled
  topServices: [{ name, count, revenue }],            // top 5 by revenue, from paid invoice line items
  repeatCustomers: { customers, repeatCustomers, rate },   // rate in percent
  responseTime: { averageMinutes|null, sampleSize },       // booking creation -> first provider accept/reject (needs statusHistory; old bookings excluded)
  rates: { completion, acceptance, cancellation }          // percent
} }
```

---------------------------------------------------------------------------------------------------

## 2. Seeker provider listing

### GET `/seeker/services/:categoryId/providers`  (seeker)
Existing: `lat`, `lng` (required), `radius`, `sortBy`, `page`, `limit`.
New query params:
| param | meaning |
|---|---|
| `minRating` | `rating.average >= x` |
| `minPrice`, `maxPrice` | bounds on the provider's service `minPrice` |
| `available=today` (or `true`) | provider's schedule is available on today's weekday (Asia/Kolkata); providers without a schedule count as available |
| `verified` | accepted for compatibility; the list is **always** verified-only |
| `sortBy` (alias `sort`) | `distance` (default), `rating`, `price` (= `price-low`), `price-low`, `price-high`, `experience`, `popular` (jobs completed, then review count) |

Each provider now also has `latitude`, `longitude` (numbers). Response: same shape; `data.pagination` gains `pages`; `data.searchParams` gains `filters:{minRating,minPrice,maxPrice,availableToday}`.

### GET `/seeker/providers/:providerId`
Additive: `data.provider.latitude/longitude`, `data.provider.location.latitude/longitude`. Reviews exclude admin-hidden ones.

---------------------------------------------------------------------------------------------------

## 3. Favourites  GET `/favorites`
Each `data[i].provider` additionally has `category` (provider's main service name or null), `isVerified` (bool), `latitude`, `longitude`. `rating` (number) and `ratingCount` were already present.

## 4. Provider profile / verification
- GET `/profile/provider`, PUT `/profile/provider`: `data.provider.latitude` and `data.provider.longitude` (null when unset or placeholder 0,0).
- GET `/profile/nearby` items: `latitude`, `longitude`.
- GET `/verification/status` (provider): 
  - `data.provider` gains `rejectionReason`, `reviewedAt`, `submittedAt`.
  - `data.verification` gains `submittedAt`, `reviewedAt`, `rejectionReason`; every `documents[i]` gains `submittedAt` (= uploadedAt), `reviewedAt`, `rejectionReason` (null when absent); `documents[i].status` is the per-document status.

---------------------------------------------------------------------------------------------------

## 5. Reviews

### GET `/reviews/mine`  (provider)
Query: `rating` (1-5), `needsReply=true|false`, `sort=newest|oldest|rating-high|rating-low`, `page`, `limit` (max 100, default 10).
Response: `{ success, data:{ reviews:[{..., seekerId:{name,profileImage}, bookingId:{bookingDate,bookingTime}, providerReply?:{text,repliedAt}}], summary, pagination } }`
`summary = { average, total, distribution:{1..5}, responseRate (percent of reviews with a reply), needsReplyCount }`.

### GET `/reviews/provider/:providerId` (public)
Additive: query `rating`; `data.summary` (same shape as above); `data.pagination.pages`. Admin-hidden reviews are excluded.

### PATCH `/reviews/:id/reply`  (provider) -- already existed, body `{ replyText }`
Now also marks `isReadByProvider`, notifies the seeker, refuses hidden reviews. (Reply endpoint verified present.)

---------------------------------------------------------------------------------------------------

## 6. Settings / sessions

### GET `/settings/notification-preferences`  (any authenticated user)
### PUT `/settings/notification-preferences`
PUT body (partial, at least one group): `{ channels?:{inApp,email,push,sms}, categories?:{booking,payment,review,promotion} }` (booleans).
Both return `{ success, data:{ channels:{inApp,email,push,sms}, categories:{booking,payment,review,promotion}, locked:['system','verification'] } }`.
Defaults: inApp/email/push true, sms false; booking/payment/review true, promotion false.
Enforcement: server-side notifications created through the notification service (booking, reschedule, review reply, payment, new review) are dropped when `channels.inApp` is false or the category is off. `system`, `verification`, `admin` are never suppressed. email/push/sms flags are stored only (no sender exists for them yet).

### POST `/auth/logout-all`  (any authenticated user)
Deletes every refresh token, increments `User.tokenVersion` (every outstanding access token, including the caller's, is rejected with 401 `Session expired. Please log in again.`), disconnects the user's sockets, clears the refresh cookie.
Response `{ success:true, message:'Logged out from all devices' }`. The client must redirect to login.
(Access tokens now carry claim `tv`; tokens issued before this release have no `tv` and stay valid until the next bump.)

---------------------------------------------------------------------------------------------------

## 7. Chat

### Socket events (Socket.IO, authenticated socket; payload `{ bookingId }`, optional ack callback)
| client emits | server relays to the other participant | ack |
|---|---|---|
| `typing` | `typing` `{ bookingId, userId }` | `{success}` |
| `stop_typing` | `stop_typing` `{ bookingId, userId }` | `{success}` |
| `mark_read` | `messages_read` `{ bookingId, readerId, readAt }` (only if something changed) | `{success, updated}` |

The sender must be the seeker or provider of that booking (DB-verified, cached 60s); otherwise ack `{success:false,message:'Not a participant of this booking'}` and nothing is relayed. Max 10 events/s per socket.

### POST `/chat/:bookingId/read`  (participant)
Marks the other party's messages read; emits `messages_read` to them. Response `{ success, data:{ updated } }`.

---------------------------------------------------------------------------------------------------

## 8. Invoice payment (online)  **BREAKING for provider "simulate QR"**

### POST `/invoices/complete-payment/:invoiceId`  -> now always **410 Gone** (`{success:false,message}`)
The provider can no longer self-confirm an online payment. Cash invoices are unchanged (paid at `POST /invoices/generate` with `paymentMethod:'cash'`, wallet deduction, provider-only ownership checks).

### POST `/invoices/:id/pay/order`  (seeker owning the invoice; rate limited)
No body. Invoice must be `paymentMethod:'online'`, `paymentStatus:'pending'`.
Amount is computed server-side: `grandTotal`, minus `visitingCharge` when the booking's visiting charge was already paid online (`paymentStatus:'visiting-paid'`). A recent open order (30 min, same amount) is reused.
Response 200: `{ success, data:{ orderId, amount (INR), currency:'INR', keyId, invoiceId, invoiceNumber } }`
If nothing is left to pay (amount < 1) the invoice is settled immediately and the response is `{ success, data:{ invoiceId, amount:0, currency:'INR', paid:true } }`.
Errors: 400 (cash invoice / not pending), 404 (not found or not yours).

### POST `/invoices/:id/pay/verify`  (seeker owning the invoice; rate limited)
Body: `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`
HMAC-verified, atomic claim (idempotent). Marks invoice `paid`, booking `fully-paid`, credits provider `pendingEarnings += netEarnings` (+ `totalEarnings`, `platformEarnings`, `totalJobsCompleted`), writes an `online_earning` WalletTransaction, notifies the provider.
Response 200: `{ success, message, data:{ invoiceId, paymentStatus:'paid', razorpayPaymentId } }`; 400 invalid signature; 404 unknown order.
The existing webhook `POST /payments/webhook` (payment.captured / order.paid) settles invoice payments too (same atomic claim, so callback + webhook is safe).

---------------------------------------------------------------------------------------------------

## 9. Admin  (all `/admin/*` require role admin; list responses are `{ success, data:[...], pagination }`)

### List endpoints -- new/standardised params
| endpoint | params |
|---|---|
| GET `/admin/users` | `role`, `status=active|inactive`, `search` (email, phone, profile name), `from`, `to`, `page`, `limit<=100` |
| GET `/admin/providers` | `status` (verificationStatus), `search` (businessName, name, email, phone), `from`, `to`, `page`, `limit` |
| GET `/admin/seekers` | `status=active|inactive`, `search` (name, email, phone), `from`, `to`, `page`, `limit` |
| GET `/admin/bookings` | `status`, `paymentStatus`, `search` (booking id, seeker name, provider name), `from`, `to` (on createdAt; `dateField=bookingDate` to switch), `page`, `limit` |
| GET `/admin/verifications` | `status`, `search` (provider name/email/phone), `from`, `to`, `page`, `limit`; documents carry `submittedAt` |
| GET `/contact` (admin) | `status`, `search`, `from`, `to`, `page`, `limit<=100` |
| GET `/support` (admin) | `status`, `category`, `priority`, `search` (title, description, provider name), `from`, `to`, `page`, `limit<=100` |

`pagination` is `{ total, page, limit, pages, totalPages }` everywhere (older admin lists lacked `limit`).

### GET `/admin/stats/dashboard`  (cached 60s, `X-Cache`)
```
{ success, data: {
  counts: { users:{total,active,inactive,seekers,providers,admins}, providers:{total,verified,pending,rejected}, seekers,
            bookings:{total,today,completed}, pendingVerifications, openSupportTickets, pendingContacts },
  revenue: { platformFees, subscriptions, total },
  revenueByMonth: [{ label:'YYYY-MM', year, month, bookings, subscriptions, total }],   // last 12 months, chronological, zero-filled
  bookingsByStatus: { <status>: n },
  userGrowthByMonth: [{ label, year, month, seekers, providers, total }],               // last 12 months
  planMix: [{ name, value }],                                                            // active subscriptions per plan
  recentActivity: [{ type:'booking'|'signup'|'verification'|'support'|'contact', id, title, detail, at }],  // 15 newest
  pendingVerificationQueue: [{ id, provider:{id,businessName,name,email,phone}|null, documents, submittedAt }],  // oldest first, max 10
  generatedAt } }
```
The old `GET /admin/dashboard/stats` is unchanged except `pendingVerifications` now counts `overallStatus:'pending'` (it previously used a non-existent field and always returned 0).

### GET `/admin/revenue`  (fixed)
Query: `period=7days|30days|6months|12months` (default `6months`; anything else = 12 months), optional `from`/`to` override.
- `monthlyRevenue` now covers exactly the requested range, in chronological order across year boundaries. Rows: `{ _id: <month number, kept>, year, label:'YYYY-MM', total, bookings, subscriptions, bookingsCount, subsCount }`.
- New: `data.period`, `data.range`, and `data.dailyRevenue:[{date,total,bookings,subscriptions}]` when the range is <= 31 days.
- `totalRevenue`, `subscriptionRevenue`, `recentTransactions` are filtered by the range; `planDistribution` stays all-time.

### PATCH `/admin/users/:id/status`  body `{ isActive }`  (changed)
Suspending (`false`) now deletes the user's refresh tokens, bumps `tokenVersion` (access tokens die immediately) and disconnects their sockets. 400 if the admin targets their own account. Response unchanged: `{ success, data:<user> }`.

### POST `/admin/users/bulk-status`
Body `{ ids:[24-hex]<=100 (unique), isActive:boolean, reason? }`. Admin accounts are skipped. Same revocation as above; reactivation notifies the user.
Response `{ success, message, data:{ requested, matched, modified, skipped:[ids not found/admin] } }`.

### POST `/admin/verifications/bulk`
Body `{ ids:[ProviderVerification ids]<=100, status:'approved'|'rejected', reason (required, >=3 chars, when rejected) }`.
Sets overall status + every still-pending document, syncs `ServiceProvider.verificationStatus/isVerified`, notifies each provider (`category:'verification'`).
Response `{ success, message, data:{ requested, updated, notFound:[ids] } }`.

### PATCH `/admin/verifications/:id`  (existing, behaviour extended)
Body unchanged `{ status:'pending'|'approved'|'rejected', reason? }`. Pending documents follow the overall decision (already-decided documents keep theirs); provider is now notified.

### PATCH `/admin/verifications/:id/documents/:docId`
Body `{ status:'approved'|'rejected', reason (required when rejected) }`. Stores per-document `status/reviewedAt/rejectionReason`, then recomputes overall: any rejected -> `rejected`; all approved -> `approved` (provider becomes verified); else `pending`. Provider notified on overall change or document rejection.
Response `{ success, data:{ verification, overallStatus } }`.

### Review moderation
- GET `/admin/reviews`: `rating`, `flagged=true|false`, `hidden=true|false`, `providerId`, `search` (text, seeker name, provider name), `from`, `to`, `page`, `limit` -> `{ data:[review + seekerId{name,profileImage} + providerId{businessName,name}], pagination }`.
  Review fields added: `isFlagged, flagReason, flaggedBy, flaggedAt, isHidden, hiddenReason, hiddenBy, hiddenAt`.
- PATCH `/admin/reviews/:id/flag` body `{reason?}` / PATCH `/admin/reviews/:id/unflag` -> `{ success, message, data:<review> }`.
- PATCH `/admin/reviews/:id/hide` body `{reason?}` / PATCH `/admin/reviews/:id/unhide` / DELETE `/admin/reviews/:id` (soft delete = hide) -> `{ success, message, data:<review>, providerRating:{average,count,breakdown} }`.
  Hiding/unhiding recomputes the provider's `rating` from visible reviews. Hidden reviews disappear from public/provider review lists and summaries.

### Service catalog CRUD
- GET `/admin/services`: `search`, `category`, `isActive`, `from`, `to`, `page`, `limit` -> `{ data:[Service], pagination }`.
- POST `/admin/services` body `{ name (2-150, unique), category (free text, 2-100; use a catalog category id to append a sub-service to it, anything else creates a new category), description?, icon?, isActive? }` -> 201 `{ success, message, data:<Service> }`; 409 on duplicate name.
- PUT `/admin/services/:id` same fields, all optional (>=1) -> `{ success, message, data }`.
- DELETE `/admin/services/:id` -> if any provider offers it (`ProviderService.mainService.name` / `subServices.name` equals the name) it is deactivated: `{ success, message, data:{ softDeleted:true, providersUsing, service } }`; otherwise deleted: `{ data:{ softDeleted:false, providersUsing:0 } }`.
- Active admin services are merged into `/service-catalog/categories`, `/service-catalog/categories/:id/sub-services` and `/seeker/services`. The public catalog caches are invalidated on every mutation.
- `Service.category` is no longer restricted to the old 11-value enum.

### GET `/admin/notifications`
Query `isRead`, `from`, `to`, `page`, `limit`. Response:
`{ success, data:[Notification(category:'admin')], pagination, unreadCount, pending:{ verifications, supportTickets, contacts, total } }`
Events written for every active admin: new provider verification upload, new support ticket (`metadata.kind:'support'`), new contact message (`metadata.kind:'contact'`). `actionUrl` values: `/admin/verification`, `/admin/support`, `/admin/contacts`. Mark read via the existing `PATCH /notifications/:id/read` etc. (admin is a normal user there). `pending` gives live queue counts so older (pre-release) work items still show.
`Notification.category` enum now includes `'admin'`.

---------------------------------------------------------------------------------------------------

## 10. Hardening round 2 (payments, auth, slots, payouts)

### Auth
- `POST /auth/forgot-password`: the reset token is returned in the response **only** when `EXPOSE_RESET_TOKEN=true` (exact string). It is never inferred from `NODE_ENV`. With SMTP configured the link is emailed; otherwise the generic response is returned.
- `POST /auth/reset-password`: now revokes every session of the user (refresh tokens deleted, `tokenVersion` bumped so old access tokens die, sockets dropped). No tokens are issued; the user logs in again.
- `PUT /auth/change-password`: revokes all sessions, then starts a fresh one for the caller. Response (additive): `{ success, message, data:{ accessToken } }` plus a new `refreshToken` cookie. The old access token stops working immediately, so a client that **ignores** `data.accessToken` still stays logged in: its next request gets 401, the normal refresh flow uses the new cookie and succeeds. Clients may store `data.accessToken` directly to skip that round trip.
- `POST /auth/refresh-token`: rotation now has a **10 second grace window**. Re-sending a just-rotated token (two tabs, lost response) is re-issued normally. Re-use outside the window revokes all sessions of the user (`401`, `Refresh token reuse detected`). A valid-signature token that is unknown (logged out / revoked) gets `401 Session expired`. A refresh racing with logout-all / password change is discarded (`401`).

### Bookings
- Slots are normalised: `bookingTime` is stored zero-padded `HH:MM`, `Booking.slotDate` (new, `YYYY-MM-DD`) is the Asia/Kolkata calendar day; weekday/availability checks use that day. `bookingDate` is unchanged. Partial unique index `{providerId, slotDate, bookingTime}` for statuses `pending|accepted|confirmed|in-progress`.
- `POST /bookings`, `PATCH /bookings/:id/reschedule`, `PATCH /bookings/:id/reschedule/respond`: a slot taken by a concurrent request now returns **409** `This time slot is already booked`. The friendly pre-check still answers 400 (409 on respond) as before.
- `PATCH /bookings/:id/start`: a still-pending reschedule request is closed (`rescheduleRequest.status='rejected'`, note explains).
- `PATCH /bookings/:id/cancel` and `/reject`: if the booking was paid online (`paymentStatus` `visiting-paid`/`paid`) its captured Payment is flagged `refundRequired` (see Admin refunds).
- `GET /bookings/:id`: no longer 500s when the populated seeker/provider profile was deleted.
- Booking object additions: `slotDate`, `visitingPaidAmount`.
- `POST /bookings/:id/create-payment-order`: reuses an open (<30 min, same amount) order instead of creating a new one (same response shape).
- `POST /bookings/:id/verify-payment`: verifies with Razorpay (`payments.fetch`: captured, same order, amount and currency). New outcomes: `502` gateway lookup failed (retry), `409` payment not captured yet, and `409 { data:{ refundRequired:true } }` when the booking could no longer accept the money (cancelled/rejected/already paid); the payment is then flagged for refund.

### Invoices
- `POST /invoices/generate`: **order of operations changed** (the invoice insert is the lock; wallet deduction and booking update follow, with compensation). A concurrent duplicate gets `409` and never touches the wallet; if the booking changed meanwhile `409 Booking changed while generating the invoice`. Invoice additions: `visitingPaidAmount`, `amountDue` (what the customer still owes; for cash this is what the provider collects). A booking already `visiting-paid` stays `visiting-paid` for online invoices (no longer reset to `pending`); cash invoices set `fully-paid`. For cash invoices the visiting charge already collected online is credited to the provider's `pendingEarnings` in the same atomic update.
- `POST /invoices/:id/pay/order`: payable = `grandTotal - visitingPaidAmount`, independent of `paymentStatus`. `payable <= 0` settles without Razorpay (`{ paid:true, amount:0 }`). `0 < payable < 1` is **rounded up to Rs 1** (Razorpay minimum), so the response `amount` can be 1.
- `POST /invoices/:id/pay/verify`: same Razorpay verification as bookings; `409 { data:{ refundRequired:true } }` if the invoice was already settled by another payment.

### Payments (all flows: booking, invoice, wallet top-up, subscription)
- `Payment` gains `effectState` (`claimed` -> `applied`), `refundRequired`, `refundReason`, `refundStatus` (`processing|refunded|failed`), `refundId`, `refundedAt`, `refundedBy`, `refundNote`, `refundError`. Rows without `effectState` are legacy and treated as applied.
- Effects are idempotent (provider credit guarded atomically per payment, ledger row and subscription keyed by unique `paymentId`). A failed/crashed effect is **no longer rolled back to pending**: the payment stays `success/claimed` and the next verify call or webhook re-runs the effect. A retry of verify therefore returns the real result instead of `alreadyProcessed`.
- Webhook additionally requires `currency == INR` and `status == captured`.
- Subscription: early renewal now extends from the current `endDate` (remaining days are kept). Admin subscription list (`GET /subscriptions/all`): `totalRevenue` / `monthlyRevenue` count only `type:'subscription'` payments.

### Admin: refunds (admin only)
- `GET /admin/payments/refund-required?status=open|processing|failed|refunded|all&from&to&page&limit` -> `{ success, data:[Payment + userId{email,phone}], pagination }`. Default `open` = flagged and not yet refunded.
- `POST /admin/payments/:id/refund` body `{ note? }` -> calls Razorpay `payments.refund` for the full amount. Idempotent: already refunded -> `200 { data:{ alreadyRefunded:true } }`; concurrent call -> `409`; payment not flagged -> `400`; gateway error -> `502` (status `failed`, retry allowed; a retry first checks Razorpay for an already-processed refund). On success `Payment.refundStatus='refunded'`, `refundRequired=false`, and a refunded booking gets `paymentStatus:'refunded'`, `visitingPaidAmount:0`. Response `{ success, message, data:{ payment, refundId, alreadyRefunded } }`.

### Invoice / payment / payout views (round 3)
- `GET /invoices/:id` (seeker or provider owner; anyone else `404`, bad id `400`) -> `{ success, data }` = the invoice (`providerId`/`seekerId` populated with name/contact) plus:
  `breakdown { items, serviceCharge, visitingCharge, visitingPaid, extraCharge (booking urgent surcharge, informational, not billed), discount (always 0, no discount model), subTotal, grandTotal, amountDue, payable, platformFee*, netEarnings* }` (`*` provider/admin only; stripped for the seeker),
  `booking { _id, serviceName, bookingDate, bookingTime, status, paymentStatus, serviceAddress, priority }`, `payments[]` (booking + invoice payments; seekers only see their own; gateway ids only for admin), `refund { required, status }`, `timeline[{ at, label }]`.
- `GET /admin/invoices?status&method&providerId&search(invoice no.)&from&to&page&limit` -> `{ data, summary { gross, platformFees }, pagination }`; `GET /admin/invoices/:id` -> same shape as above (admin audience, includes gateway ids).
- `GET /admin/payments?type&status&refund=required|refunded&search(razorpay id)&from&to&page&limit` -> `{ data, summary { captured }, pagination }` (signature never returned); `GET /admin/payments/:id`.
- `GET /wallet/payouts` (provider) -> own payout requests, newest first (latest 50), bank number masked to `accountLast4`. Statuses: `pending` (requested), `processing` (approved), `completed` (paid, has `transactionReference`), `failed` (rejected, `remarks` = reason, funds returned).
- `GET /admin/payouts/:id` -> payout (bank snapshot) + provider wallet (`walletBalance`, `pendingEarnings`, `totalEarnings`) + last payout ledger rows.
- Notifications: a payout request notifies all admins (`category:'admin'`, `actionUrl:/admin/payouts`) and confirms to the provider; a payment flagged `refundRequired` notifies admins and the payer; an admin refund notifies the payer. (Provider payout status changes were already notified.)
- Admin app: new Payments (invoices / payments / refunds tabs, refund action) and Payouts (queue, detail, approve / mark paid with bank reference / reject with reason) pages.

### Provider payouts
- `POST /wallet/request-payout`: reserves exactly the amount read (`$inc`), then creates the PayoutRequest + ledger row; any failure restores the funds and removes partial records.
- `GET /admin/payouts?status=pending|processing|completed|failed&providerId&from&to&page&limit` -> `{ success, data:[PayoutRequest + providerId{name,businessName}], summary:{ <status>:{count,amount} }, pagination }`.
- `PATCH /admin/payouts/:id` body `{ status:'processing'|'completed'|'processed'|'failed', note?, transactionReference? }` (`processed` = `completed`). Allowed: pending -> processing|completed|failed, processing -> completed|failed; terminal states are final (`409`); repeating the same status is a no-op `200`. `failed` atomically returns the amount to the provider's `pendingEarnings` exactly once (retry-safe, ledger row type `payout_reversal`). The provider is notified (`category:'payment'`). `PayoutRequest` gains `processedBy`, `processedAt`, `fundsReturned`.

### Verification (provider documents)
- `POST /verification/upload`: a re-upload **replaces** the document of the same `documentType` (the old one is removed), so only the latest upload per type exists. An already-verified provider keeps `isVerified=true` while adding/refreshing documents; `isVerified` becomes false / status `pending` only if the provider was not verified, or the upload resubmits a rejected document / follows an overall rejection. The verification itself returns to `pending` for admin review.
- Admin per-document review computes the overall status from the latest document of each type only.

### Other fixes
- Seeker location search: the `$lookup` used a non-existent field (`provider`) and never matched; now `providerId`.
- `POST /reviews`: duplicate (race) -> `409`; the provider rating is recomputed atomically from the reviews. `GET /reviews/booking/:id` returns `403` (not 500) for a user with neither seeker nor provider profile.
- Admin user lists no longer include `resetPasswordToken`, `resetPasswordExpires`, `tokenVersion` (the reset fields are now `select:false` on User).
- All `/admin/*` routes collapse array / object query params to the first scalar value (no more CastError 500 on `?status=a&status=b`).
- `POST /admin/users/bulk-status` and `/admin/verifications/bulk`: id matching is case-insensitive.
- `POST /ai/chat`: still anonymous, plus a per-IP **daily** cap (429 `Daily AI assistant limit reached...`).

---------------------------------------------------------------------------------------------------

## 11. Completeness sweep: account self-service, time off, reports, support, audit log
All additive. Errors keep the `{ success:false, message, errors? }` shape.

### Account (seeker + provider, any authenticated user)
| Method / path | Body / notes |
|---|---|
| `PUT /settings/profile` | `{ name?, phone?, businessName?, businessLocation? }` (>=1 field). Phone is stored on the User; the rest on the role profile. Was a 404 that the provider Settings page called. |
| `PUT /settings/password` | same body/response as `PUT /auth/change-password` (alias; returns a fresh `accessToken`, other sessions revoked). |
| `PUT /settings/email` | `{ email, password }`; 400 wrong password, 409 e-mail in use. Sets `isEmailVerified=false`. |
| `GET /settings/download-data` | `{ success, data:{ exportedAt, account, profile, bookings, reviews, favourites/services/schedule, notifications, supportRequests, reports } }` (own data only, no secrets). Rate limited. |
| `DELETE /settings/account` | `{ password }`. Soft delete: User deactivated + e-mail/phone anonymised, sessions revoked, provider unlisted (`isVerified=false`). 409 while bookings are open (`pending/accepted/confirmed/in-progress`) or a provider still has wallet / pending earnings; 403 for admins. |
| `GET /auth/sessions` | `{ data:[{ id, device (user-agent), ip, createdAt, current }] }` (rotated-out tokens are not listed; `current` needs the refresh cookie). |
| `DELETE /auth/sessions/:id` | Signs one device out (404 if not yours). |
| `GET /settings` (changed) | `billing.currentPlan` is now `{ plan, amount, duration, endDate }` from the active Subscription (was always null) and `billing.recentInvoices` lists the last 5 subscriptions `{ plan, amount, status, createdAt }`. |
| `GET /auth/profile` (changed) | `user` now includes `phone`; `user.name` falls back to the profile name. |

### Seeker saved addresses (seeker)
`GET /seeker/addresses`, `POST /seeker/addresses` (`{ label?, street, city, state, pinCode, isDefault? }`, max 10, first is default), `PUT /seeker/addresses/:id` (partial; `isDefault:true` moves the default), `DELETE /seeker/addresses/:id`. Every call returns the full list in `data`.

### Provider time off (holiday / leave calendar)
- `GET /profile/provider/time-off` -> `{ data:[{ date:'YYYY-MM-DD', reason? }] }` (upcoming only).
- `PUT /profile/provider/time-off` body `{ days:[{ date, reason? }] }` replaces the list (max 120, past/duplicate days dropped). Response also has `conflicts` = existing active bookings on those days (they are not cancelled).
- Enforced in booking create / reschedule: 400 `Provider is on leave on this date (reason)`. `ProviderSchedule.isAvailable=false` now also blocks new bookings (`Provider is not accepting bookings right now`); before it only hid the provider from the "available today" filter.
- `GET /seeker/providers/:id` -> `data.schedule.timeOff: ['YYYY-MM-DD', ...]` (upcoming) so the booking UI can grey out dates.

### Reports / complaints (seeker, provider)
- `POST /reports` `{ targetType:'review'|'booking'|'provider'|'seeker', targetId, reason, details? }`; reasons `inappropriate|fake|abusive|spam|no-show|overcharge|poor-service|safety|other`. Rules: review = only the reviewed provider; booking = either party of that booking; provider = a seeker who has booked them; seeker = a provider who has served them. 409 if the caller already has an open report on the item. Reporting a review also flags it (`isFlagged`) in the admin review queue. Admins get a notification (`/reports`).
- `GET /reports/mine` (paginated).
- Admin: `GET /admin/reports?status&targetType&search&from&to&page&limit` -> `{ data, pagination, counts:{open,resolved,dismissed} }`; `PATCH /admin/reports/:id` `{ status?, adminNote?, hideReview? }` (hideReview hides the review and recalculates the rating). The reporter is notified of the outcome.
- `GET /admin/stats/dashboard` -> `counts.openReports`; `GET /admin/notifications` -> `pending.reports` (and `pending.total` includes it).

### Support tickets for seekers
`POST /support`, `GET /support/my-requests`, `GET /support/my-requests/:id` now accept role `seeker` as well as `provider`. Ticket fields added: `requesterUserId`, `requesterRole` (`seeker|provider`), `requesterName`; `providerId` is optional. Admin list populates `requesterUserId.email` and `?search=` also matches `requesterName`.
- `DELETE /support/my-requests/:id` (new): requester withdraws a ticket (409 while `in-progress`).
- `PATCH /support/:id` (admin) now notifies the requester when the status changes or admin notes are added (action url `/user/support` or `/service-provider/support-requests`).

### Admin audit log
Every successful state-changing `/admin/*` request (POST/PUT/PATCH/DELETE) is recorded. `GET /admin/audit-logs?method&search&from&to&page&limit` -> `{ data:[{ adminId, adminEmail, method, path, action, targetId, statusCode, summary, ip, createdAt }], pagination }`. Secret-looking body keys are dropped; entries expire after one year.

### Admin moderation visibility
- Hiding/restoring a review (`/admin/reviews/:id/hide|unhide|DELETE`) notifies the review author and the provider.
- Re-activating a user (`PATCH /admin/users/:id/status {isActive:true}`) sends the user an "Account reactivated" notification.
- `GET /subscriptions/all` (admin) now supports `status`, `plan`, `duration`, `search` (provider name), `from`, `to` and returns `counts:{active,cancelled,expired}`.

### Custom ("Other") services requested by providers
- `POST /service-catalog/provider/service` with `categoryKey:'other'` now requires `customServiceName` (400 otherwise; before, the name was silently dropped), stores it in `customService.name` (status `pending`) and notifies admins.
- Admin: `GET /admin/service-requests?status=pending|approved|rejected&search&from&to&page&limit` -> `{ data:[ProviderService + providerId{businessName,userId{email,phone}}], pagination, counts:{pending,approved,rejected} }`; `PATCH /admin/service-requests/:id` `{ status:'approved'|'rejected', note? }`. Approval adds the name to the catalog (category `other`, catalog cache refreshed). The provider is notified either way. `ProviderService.customService` gained `name`, `reviewNote`, `reviewedAt`.

### Admin announcements
`POST /admin/broadcast` `{ audience:'all'|'seekers'|'providers', title (3-100), message (3-500), actionUrl? ('/path') }` -> `{ data:{ sent, audience } }`. In-app notification (category `system`, always delivered) to every active user of the audience.

### Other fixes
- `DELETE /verification/document/:documentId` (provider) was implemented but never routed (the verification page's delete button 404'd). Now routed; a Cloudinary failure no longer blocks the delete.
- Favourites are keyed by the ServiceSeeker id (as the schema declares). Legacy rows keyed by the User id are migrated the first time that seeker calls any `/favorites` endpoint.
- `POST /bookings` for a user with no seeker profile created an invalid profile (missing gender / empty required address -> 500). It now creates `gender:'other'` with placeholder address, like `/auth/profile`.
- `GET /ai/status` (public) -> `{ data:{ available:boolean } }` (true when `GEMINI_API_KEY` is set) so the UI can hide AI features instead of hitting a 503.

### Chat attachments and notification preferences
- `POST /chat/:bookingId/upload` (multipart, field `file`; participant only; 8 MB; JPG/PNG/WebP/PDF; 30 uploads / 10 min per user; closed for cancelled/rejected bookings) -> `201 { data:{ fileUrl, fileType, fileName, size } }`. Errors: 400 bad type / no file, 403 not a participant, 404, 413 too large. Images go to Cloudinary `connectvista/chat` (max 1600px), PDFs are stored as raw files.
- `POST /chat/send`: `message` may be empty when `attachments` (max 5, each `{ fileUrl (https), fileType (image/jpeg|png|webp|application/pdf), fileName, size? }`) is given. `GET /chat/conversations` returns `lastMessage: 'Sent an attachment'` for attachment-only messages.
- `GET|PUT /notifications/preferences` is an alias of `/settings/notification-preferences` (same body: `{ channels:{inApp,email,push,sms}, categories:{booking,payment,review,chat,promotion} }`, partial updates). New category `chat` (default on) mutes the chat bell notification when off; `system`, `verification`, `admin` are never muted.

## New indexes (created automatically when `AUTO_INDEX=true`; otherwise run `syncIndexes`)
Booking `{providerId,bookingDate:-1}`, `{seekerId,bookingDate:-1}`, `{providerId,seekerId}`, `{status,createdAt:-1}`;
Payment `{invoiceId,status}` (sparse); Review `{providerId,isHidden,rating,createdAt:-1}`, `{isFlagged,isHidden,createdAt:-1}`;
Notification `{category,createdAt:-1}`; User `{email,createdAt:-1}`; ProviderVerification `{overallStatus,createdAt:-1}`;
ProviderSupportRequest `{status,createdAt:-1}`; ContactSubmission `{createdAt:-1}`.
Round 2: Booking `uniq_active_provider_slot` = unique partial `{providerId,slotDate,bookingTime}` where `slotDate` exists and status in (pending,accepted,confirmed,in-progress) (**MongoDB >= 6.0**; run `node src/scripts/backfillSlotDates.js [--dry-run]` once for legacy bookings);
WalletTransaction unique partial `{paymentId,type}`; Subscription unique partial `{paymentId}`; Payment `{refundRequired,createdAt:-1}`, `{status,effectState}`.

## Environment
- `EXPOSE_RESET_TOKEN` is now strictly opt-in (`true`); NODE_ENV no longer enables it.
- Optional: `AI_DAILY_LIMIT_ANON` (default 30) and `AI_DAILY_LIMIT_USER` (default 200) = `/ai/chat` requests per IP per 24h.

---------------------------------------------------------------------------------------------------

## 12. E-mail verification, transactional mail, admin events, hardening
All additive unless stated.

### E-mail change now needs confirmation (when a mail provider is configured)
- `PUT /settings/email` `{ email, password }`: with Brevo/SMTP configured the login e-mail is **not** changed immediately. A 24h single-use link is sent to the NEW address (`<FRONTEND_URL>/verify-email/<64-hex token>`); response `data: { email (unchanged), pendingEmail, verificationSent:true }`. Without a mail provider (local dev) the change applies immediately as before (`pendingEmail:null, verificationSent:false`, `isEmailVerified=false`).
- NEW `POST /auth/verify-email` `{ token }` (public, sensitive rate limit): applies the pending change, sets `isEmailVerified=true`. 400 invalid/expired/used token, 409 address taken meanwhile.
- **Frontend needed:** a `/verify-email/:token` page that POSTs the token and shows the message; Settings should show `pendingEmail` ("check your inbox") instead of assuming the change happened.
- User model: `pendingEmail`, `emailChangeToken` (hash, select:false), `emailChangeExpires` (select:false).

### Transactional e-mail (fire-and-forget, never blocks or fails a request)
Welcome (signup), booking accepted, invoice ready (cash = "payment recorded"), e-mail change verification. Informational mails respect `notificationPreferences.channels.email === false`; verification mail is always sent. Service: `services/transactionalEmail.js` on top of `emailService.sendEmail`.

### Admin notifications
- New: provider signup (`/admin/verification`), subscription purchased (`/admin/subscriptions`, created once even if the webhook and client verify both run; the provider also gets a "Subscription active" notification). Report notifications now link to `/admin/reports`.
- `GET /admin/notifications` `pending` gained `payouts`, `refunds`, `serviceRequests` (included in `total`); `supportTickets` now counts `open` + `in-progress` (matches the dashboard).
- `GET /admin/stats/dashboard` `counts` gained `pendingPayouts`, `refundRequired`, `pendingServiceRequests`, `activeSubscriptions`.

### Bookings show the service
Booking has `serviceName` / `serviceCategory` (set on create from the provider's service). `serviceId` in `GET /bookings/seeker`, `/bookings/provider`, `/bookings/:id` and booking action responses is always `{ name, category, icon? }` (populated Service, else derived from the stored/provider service; legacy bookings are resolved on read).

### Payout amount
`POST /wallet/request-payout` accepts optional `{ amount }` (>0, <= pendingEarnings, >= `minPayoutAmount`); omitted = all pending (unchanged). 400 responses for amount problems carry `errors:[{field:'amount',message}]`.

### Errors and request ids
- Every response has `X-Request-Id` (an inbound id matching `[A-Za-z0-9._-]{8,64}` is reused); error JSON includes `requestId`.
- Validation (Joi and Mongoose, including signup) returns `message` (first problem) plus `errors:[{field,message}]`.
- Profile edit routes (`PUT /auth/profile`, `/seeker/profile`, `/profile/provider`) now type-check known fields (400 instead of a cast 500); unknown keys still pass through.
- `GET /notifications` already supports `isRead` and `category` with correct `pagination.total` (covered by tests).

### New env vars (see .env.example)
`RATE_LIMIT_SIGNUP`, `RATE_LIMIT_SENSITIVE`, `RATE_LIMIT_PUBLIC_FORM`, `RATE_LIMIT_PAYMENT`, `RATE_LIMIT_AI_PER_MIN` (plus existing `RATE_LIMIT_GLOBAL`, `RATE_LIMIT_AUTH`, `AI_DAILY_LIMIT_*`). Invalid / non-positive values fall back to the defaults.
`MAX_UPLOAD_MB` (default 5): per-file upload limit for verification documents and business images; the 'File too large' message reports the real limit.
