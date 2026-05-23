import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { ReservationView } from "@/components/ReservationView";

interface Props {
  params: Promise<{ id: string }>;
}

async function getReservation(id: string) {
  return prisma.reservation.findUnique({
    where: { id },
    include: { product: true, warehouse: true },
  });
}

export default async function ReservationPage({ params }: Props) {
  const { id } = await params;
  const res = await getReservation(id);

  if (!res) {
    notFound();
  }

  const initial = {
    id: res.id,
    productName: res.product.name,
    warehouseName: res.warehouse.name,
    price: res.product.price,
    units: res.units,
    status: res.status as "PENDING" | "CONFIRMED" | "RELEASED",
    expiresAt: res.expiresAt.toISOString(),
    createdAt: res.createdAt.toISOString(),
  };

  return <ReservationView initial={initial} />;
}
