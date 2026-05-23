import { prisma } from "./prisma";

/**
 * Atomically release all PENDING reservations whose expiresAt has passed.
 * Uses FOR UPDATE SKIP LOCKED so concurrent cron runs don't double-process rows.
 */
export async function releaseExpiredReservations(): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const expired = await tx.$queryRaw<
      Array<{
        id: string;
        productId: string;
        warehouseId: string;
        units: number;
      }>
    >`
      SELECT id, "productId", "warehouseId", units
      FROM "Reservation"
      WHERE status = 'PENDING'
        AND "expiresAt" < NOW()
      LIMIT 100
      FOR UPDATE SKIP LOCKED
    `;

    if (expired.length === 0) return 0;

    // Return each held unit back to available stock
    for (const r of expired) {
      await tx.$executeRaw`
        UPDATE "Stock"
        SET "reservedUnits" = GREATEST("reservedUnits" - ${r.units}, 0)
        WHERE "productId"   = ${r.productId}
          AND "warehouseId" = ${r.warehouseId}
      `;
    }

    const { count } = await tx.reservation.updateMany({
      where: { id: { in: expired.map((r) => r.id) } },
      data: { status: "RELEASED" },
    });

    return count;
  });
}
