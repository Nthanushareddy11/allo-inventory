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

      // Idempotent: already released is fine
      if (res.status === "RELEASED") {
        return res;
      }

      if (res.status === "CONFIRMED") {
        throw new AlreadyConfirmedError();
      }

      // Return units to available stock
      await tx.$executeRaw`
        UPDATE "Stock"
        SET    "reservedUnits" = GREATEST("reservedUnits" - ${res.units}, 0)
        WHERE  "productId"    = ${res.productId}
          AND  "warehouseId"  = ${res.warehouseId}
      `;

      return tx.reservation.update({
        where: { id },
        data: { status: "RELEASED" },
        include: { product: true, warehouse: true },
      });
    });

    return NextResponse.json(formatReservation(reservation));
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
    }
    if (err instanceof AlreadyConfirmedError) {
      return NextResponse.json(
        { error: "Cannot release a confirmed reservation." },
        { status: 409 }
      );
    }

    console.error(`[POST /api/reservations/${id}/release]`, err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

class NotFoundError extends Error {}
class AlreadyConfirmedError extends Error {}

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
