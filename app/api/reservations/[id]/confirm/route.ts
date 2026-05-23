import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const reservation = await prisma.$transaction(async (tx) => {
      const res = await tx.reservation.findUnique({
        where: { id },
        include: { product: true, warehouse: true },
      });

      if (!res) {
        throw new NotFoundError();
      }

      // Idempotent: already confirmed is a success
      if (res.status === "CONFIRMED") {
        return res;
      }

      // Expired check comes before RELEASED check so we give the precise 410
      // even if the background job has already flipped the status to RELEASED.
      if (res.expiresAt < new Date()) {
        throw new ExpiredError();
      }

      if (res.status === "RELEASED") {
        throw new ReleasedError();
      }

      // Atomically confirm: decrement both reservedUnits and totalUnits
      await tx.$executeRaw`
        UPDATE "Stock"
        SET    "reservedUnits" = GREATEST("reservedUnits" - ${res.units}, 0),
               "totalUnits"   = GREATEST("totalUnits"    - ${res.units}, 0)
        WHERE  "productId"    = ${res.productId}
          AND  "warehouseId"  = ${res.warehouseId}
      `;

      return tx.reservation.update({
        where: { id },
        data: { status: "CONFIRMED" },
        include: { product: true, warehouse: true },
      });
    });

    return NextResponse.json(formatReservation(reservation));
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
    }
    if (err instanceof ExpiredError) {
      return NextResponse.json(
        { error: "Reservation has expired." },
        { status: 410 }
      );
    }
    if (err instanceof ReleasedError) {
      return NextResponse.json(
        { error: "Reservation has already been released." },
        { status: 410 }
      );
    }

    console.error(`[POST /api/reservations/${id}/confirm]`, err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

class NotFoundError extends Error {}
class ExpiredError extends Error {}
class ReleasedError extends Error {}

function formatReservation(r: {
  id: string;
  productId: string;
  warehouseId: string;
  units: number;
  status: string;
  expiresAt: Date;
  createdAt: Date;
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
