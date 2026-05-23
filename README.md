# Allo Inventory — Take-Home Exercise

Multi-warehouse inventory reservation platform built with Next.js 15, Prisma, and PostgreSQL.

---

## Running locally

### 1. Prerequisites

- Node.js 18+
- A hosted PostgreSQL instance ([Neon](https://neon.tech), [Supabase](https://supabase.com), or [Railway](https://railway.app) all have free tiers)

### 2. Clone and install

```bash
git clone <repo-url>
cd allo-inventory
npm install
```

### 3. Environment variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description |
|---|---|
| `DATABASE_URL` | Pooled connection string (used at runtime). For Neon, append `?pgbouncer=true&connect_timeout=15` |
| `DIRECT_URL` | Non-pooled connection string (used by Prisma Migrate) |
| `CRON_SECRET` | Random secret protecting the `/api/cron/expire` endpoint (`openssl rand -hex 32`) |

### 4. Push schema and seed

```bash
npm run db:push    # applies schema without a migration history
npm run db:seed    # inserts 4 products, 2 warehouses, sample stock
```

For production, use `npm run db:migrate` instead of `db:push` to maintain a proper migration history.

### 5. Start the dev server

```bash
npm run dev        # http://localhost:3000
```

---

## Architecture decisions

### Concurrency safety — the core problem

Two shoppers can hit "Reserve" at the exact same millisecond for the last unit. The solution must guarantee exactly one succeeds.

**Approach: single atomic `UPDATE … WHERE`**

```sql
UPDATE "Stock"
SET    "reservedUnits" = "reservedUnits" + $units
WHERE  "productId"     = $productId
  AND  "warehouseId"   = $warehouseId
  AND  ("totalUnits" - "reservedUnits") >= $units
```

PostgreSQL acquires a row-level lock when executing this `UPDATE`. Two concurrent transactions targeting the same stock row are serialised by the database — the second one waits for the first to commit, then re-evaluates the `WHERE` clause against the now-updated row. If the first reservation took the last unit, the `WHERE` clause evaluates to false for the second, `rowsAffected` is 0, and we return `409`.

This is wrapped in a `prisma.$transaction` so the reservation row is created only if the stock update succeeded. No Redis, no optimistic retry loops — a single round-trip to the database is sufficient and correct.

**Why not `SELECT FOR UPDATE` + separate `UPDATE`?**

It would also work, but requires two statements inside a transaction. The single atomic `UPDATE` is simpler and equally safe.

**Why not a Redis distributed lock?**

Redis adds a deployment dependency and introduces failure modes (lock TTL, Redis downtime). For a single-database deployment, PostgreSQL's own row-level locking is the right tool. Redis would only add value in a sharded-database topology, which isn't required here.

### Reservation expiry

Two-layer strategy:

1. **Lazy cleanup on reserve** — before every `POST /api/reservations`, we release any expired PENDING reservations for that specific product/warehouse row (using `FOR UPDATE SKIP LOCKED` to avoid races with concurrent cleanup). This means stock is freed automatically the next time someone tries to buy the same item — no background job required.

2. **Hard expiry check on confirm** — `POST /reservations/:id/confirm` checks `expiresAt < now` directly and returns `410 Gone` even if the background cleanup hasn't run yet. Clients always get the correct answer regardless of cleanup timing.

The `/api/cron/expire` endpoint is also included in the codebase for completeness. It can be wired to an external scheduler (e.g. [cron-job.org](https://cron-job.org) — free, no sign-up) if a global sweep is preferred. It's not active in the current Vercel deployment because the Hobby plan restricts crons to once per day, which is too infrequent for 10-minute reservation windows.

### Stock accounting

```
availableUnits = totalUnits − reservedUnits
```

| Event | totalUnits | reservedUnits |
|---|---|---|
| Reserve | unchanged | +units |
| Release (cancel or expiry) | unchanged | −units |
| Confirm (payment success) | −units | −units |

`totalUnits` is only decremented on confirmation so it always reflects physical inventory. `reservedUnits` is a running tally of held-but-not-yet-purchased units.

### Idempotency (bonus)

The `Idempotency-Key` header value is stored in a `@unique` column on `Reservation`. On `POST /api/reservations`:

1. If the key is present and a reservation with that key already exists → return the cached reservation with `200`.
2. If the key is new → proceed with the reservation; store the key.
3. If two concurrent requests race through step 1 simultaneously with the same key, the database unique constraint causes one to get a `P2002` error → we catch it and fall back to a second lookup, returning the winning reservation.

This is pure-SQL idempotency — no Redis required for this scope.

### Data model

```
Product 1──* Stock *──1 Warehouse
Product 1──* Reservation *──1 Warehouse
```

`Stock.reservedUnits` is a **denormalised counter** — we could derive it by counting PENDING reservations, but that would require a `COUNT` query on every stock read and make the atomic `UPDATE … WHERE` impossible. The counter is maintained transactionally so it never drifts.

---

## Trade-offs and things I'd do differently with more time

**What I'd add**

- **Multi-unit validation**: the form currently allows reserving up to `availableUnits` but the API would also accept `units > 1` races gracefully because of the atomic update. I'd add a `maxPerCart` limit per product.
- **Real payment provider**: replace the "Confirm" button with a Stripe/Razorpay redirect and a webhook handler that calls `/confirm` server-side only on successful payment.
- **Websocket / Server-Sent Events**: push stock updates to open product pages so stock counts update in real time without a reload.
- **Rate limiting**: add IP-based rate limiting on `POST /api/reservations` to prevent reservation squatting.
- **Proper migration history**: use `prisma migrate dev` from day one rather than `db push`.
- **Test suite**: at minimum, a concurrent integration test that hammers `POST /api/reservations` from N parallel requests for 1 remaining unit and asserts exactly one `201` and N-1 `409`s.

**Choices that were deliberate scope reduction**

- No auth/session — reservations are created anonymously and identified by their UUID. In production you'd tie a reservation to a user session.
- No order/fulfilment model — the exercise ends at "confirmed"; a real system needs picking, packing, shipping, and returns.
- No `EXPIRED` status distinction — confirmed-released and expired-released both land in `RELEASED`. The confirm route checks `expiresAt` directly so the `410` is still precise; a separate status would let us surface better analytics.
- Currency stored as a plain `Float` — fine for demo purposes; production money should use `NUMERIC(12,2)` or integer cents.
