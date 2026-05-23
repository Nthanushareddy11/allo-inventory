import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  // Clean up in reverse dependency order
  await prisma.reservation.deleteMany();
  await prisma.stock.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  const london = await prisma.warehouse.create({
    data: { name: "London", location: "United Kingdom" },
  });

  const berlin = await prisma.warehouse.create({
    data: { name: "Berlin", location: "Germany" },
  });

  const headphones = await prisma.product.create({
    data: {
      name: "Wireless Headphones",
      description:
        "Over-ear noise-cancelling headphones with 40h battery life.",
      price: 149.99,
      imageUrl: null,
    },
  });

  const hub = await prisma.product.create({
    data: {
      name: "USB-C Hub (7-in-1)",
      description:
        "HDMI 4K, 100W PD, SD card reader, 3× USB-A, 1× USB-C data.",
      price: 49.99,
      imageUrl: null,
    },
  });

  const keyboard = await prisma.product.create({
    data: {
      name: "Mechanical Keyboard",
      description:
        "Tenkeyless layout, hot-swap sockets, RGB per-key backlighting.",
      price: 129.0,
      imageUrl: null,
    },
  });

  const monitor = await prisma.product.create({
    data: {
      name: '27" IPS Monitor',
      description: "2560×1440, 144 Hz, 1ms GTG, USB-C 65W PD.",
      price: 399.0,
      imageUrl: null,
    },
  });

  // Stock levels — chosen to create interesting edge cases:
  // keyboard in Berlin: 0 (out of stock); hub in London: 2 (low stock)
  const stockData = [
    { productId: headphones.id, warehouseId: london.id, totalUnits: 8 },
    { productId: headphones.id, warehouseId: berlin.id, totalUnits: 5 },
    { productId: hub.id, warehouseId: london.id, totalUnits: 2 },
    { productId: hub.id, warehouseId: berlin.id, totalUnits: 12 },
    { productId: keyboard.id, warehouseId: london.id, totalUnits: 4 },
    { productId: keyboard.id, warehouseId: berlin.id, totalUnits: 0 },
    { productId: monitor.id, warehouseId: london.id, totalUnits: 1 },
    { productId: monitor.id, warehouseId: berlin.id, totalUnits: 3 },
  ];

  for (const s of stockData) {
    await prisma.stock.create({ data: s });
  }

  // Seed one already-confirmed reservation to show history
  await prisma.$executeRaw`
    UPDATE "Stock"
    SET "reservedUnits" = 0,
        "totalUnits"    = "totalUnits" - 1
    WHERE "productId"   = ${headphones.id}
      AND "warehouseId" = ${london.id}
  `;

  await prisma.reservation.create({
    data: {
      productId: headphones.id,
      warehouseId: london.id,
      units: 1,
      status: "CONFIRMED",
      expiresAt: new Date(Date.now() - 5 * 60 * 1000), // already past
    },
  });

  console.log("Seed complete.");
  console.log(`  Warehouses: ${london.name}, ${berlin.name}`);
  console.log(
    `  Products: ${headphones.name}, ${hub.name}, ${keyboard.name}, ${monitor.name}`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
