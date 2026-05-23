import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CreateReservationSchema } from "@/lib/schemas";
import { Prisma } from "@prisma/client";

const RESERVATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = CreateReservationSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { productId, warehouseId, units } = parsed.data;
  const idempotencyKey = request.headers.get("Idempotency-Key") ?? undefined;

  // Idempotency: return cached result if this key was already processed.
  if (idempotencyKey) {
    const existing = await prisma.reservation.findUnique({
      where: { idempotencyKey },
      include: { product: true, warehouse: true },
    });
    if (existing) {
      return NextResponse.json(formatReservation(existing), { status: 200 });
    }
  }

  // Lazy expiry cleanup: release any expired reservations for this stock row
  // before attempting to reserve. This returns held units to available stock
  // without needing a cron job — expired stock frees itself on the next attempt.
  await prisma.$transaction(async (tx) => {
    const expired = await tx.$queryRaw<
      Array<{ id: string; units: number }>
    >`
      SELECT id, units FROM "Reservation"
      WHERE  "productId"   = ${productId}
        AND  "warehouseId" = ${warehouseId}
        AND  status        = 'PENDING'
        AND  "expiresAt"   < NOW()
      FOR UPDATE SKIP LOCKED
    `;
    if (expired.length === 0) return;
    for (const r of expired) {
      await tx.$executeRaw`
        UPDATE "Stock"
        SET    "reservedUnits" = GREATEST("reservedUnits" - ${r.units}, 0)
        WHERE  "productId"    = ${productId}
          AND  "warehouseId"  = ${warehouseId}
      `;
    }
    await tx.reservation.updateMany({
      where: { id: { in: expired.map((r) => r.id) } },
      data: { status: "RELEASED" },
    });
  });

  try {
    const reservation = await prisma.$transaction(async (tx) => {
      // Atomic increment: only succeeds when (totalUnits - reservedUnits) >= units.
      // PostgreSQL's row-level locking on the UPDATE guarantees exactly one
      // concurrent request wins when two race for the last unit.
      const rowsAffected = await tx.$executeRaw`
        UPDATE "Stock"
        SET    "reservedUnits" = "reservedUnits" + ${units}
        WHERE  "productId"     = ${productId}
          AND  "warehouseId"   = ${warehouseId}
          AND  ("totalUnits" - "reservedUnits") >= ${units}
      `;

      if (rowsAffected === 0) {
        // Either the stock row doesn't exist or there isn't enough stock.
        throw new InsufficientStockError();
      }

      return tx.reservation.create({
        data: {
          productId,
          warehouseId,
          units,
          expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
        include: { product: true, warehouse: true },
      });
    });

    return NextResponse.json(formatReservation(reservation), { status: 201 });
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return NextResponse.json(
        { error: "Not enough stock available for this product/warehouse." },
        { status: 409 }
      );
    }

    // Handle the race where two requests with the same idempotency key both
    // pass the initial check above simultaneously.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002" &&
      idempotencyKey
    ) {
      const existing = await prisma.reservation.findUnique({
        where: { idempotencyKey },
        include: { product: true, warehouse: true },
      });
      if (existing) {
        return NextResponse.json(formatReservation(existing), { status: 200 });
      }
    }

    console.error("[POST /api/reservations]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

class InsufficientStockError extends Error {}

function formatReservation(r: {
  id: string;
  productId: string;
  warehouseId: string;
  units: number;
  status: string;
  expiresAt: Date;
  createdAt: Date;
  idempotencyKey?: string | null;
  product: { name: string; price: number };
  warehouse: { name: string };
}) {
  return {
    id: r.id,
    productId: r.productId,
    warehouseId: r.warehouseId,
    productName: r.product.name,
    warehouseName: r.warehouse.name,
    price: r.product.price,
    units: r.units,
    status: r.status,
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
  };
}
