import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database...");

  await prisma.reservation.deleteMany();
  await prisma.stock.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  const mumbai = await prisma.warehouse.create({
    data: { name: "Mumbai", location: "Maharashtra" },
  });

  const delhi = await prisma.warehouse.create({
    data: { name: "Delhi", location: "Delhi NCR" },
  });

  const bangalore = await prisma.warehouse.create({
    data: { name: "Bangalore", location: "Karnataka" },
  });

  const bpMonitor = await prisma.product.create({
    data: {
      name: "Digital BP Monitor",
      description:
        "Automatic upper-arm blood pressure monitor with irregular heartbeat detection and memory for 2 users.",
      price: 2499,
    },
  });

  const oximeter = await prisma.product.create({
    data: {
      name: "Pulse Oximeter",
      description:
        "Fingertip SpO2 and pulse rate monitor. Results in under 10 seconds. Includes lanyard and batteries.",
      price: 899,
    },
  });

  const glucometer = await prisma.product.create({
    data: {
      name: "Glucometer Kit",
      description:
        "Blood glucose monitoring system with 25 test strips, lancing device, and 10 lancets.",
      price: 1299,
    },
  });

  const thermometer = await prisma.product.create({
    data: {
      name: "Infrared Thermometer",
      description:
        "Non-contact forehead thermometer. Fever alert, 1-second reading, 32-memory recall.",
      price: 799,
    },
  });

  const nebulizer = await prisma.product.create({
    data: {
      name: "Mesh Nebulizer",
      description:
        "Portable silent mesh nebulizer for asthma and respiratory care. USB-C rechargeable.",
      price: 3499,
    },
  });

  const firstAid = await prisma.product.create({
    data: {
      name: "First Aid Kit (85-piece)",
      description:
        "OSHA-compliant kit for home and travel. Includes bandages, antiseptic wipes, gloves, and CPR mask.",
      price: 599,
    },
  });

  // Stock levels — varied to create interesting edge cases:
  // thermometer in Bangalore: 0 (out of stock)
  // nebulizer in Delhi: 1 (last unit)
  const stockData = [
    { productId: bpMonitor.id, warehouseId: mumbai.id, totalUnits: 12 },
    { productId: bpMonitor.id, warehouseId: delhi.id, totalUnits: 8 },
    { productId: bpMonitor.id, warehouseId: bangalore.id, totalUnits: 5 },

    { productId: oximeter.id, warehouseId: mumbai.id, totalUnits: 20 },
    { productId: oximeter.id, warehouseId: delhi.id, totalUnits: 15 },
    { productId: oximeter.id, warehouseId: bangalore.id, totalUnits: 3 },

    { productId: glucometer.id, warehouseId: mumbai.id, totalUnits: 6 },
    { productId: glucometer.id, warehouseId: delhi.id, totalUnits: 9 },
    { productId: glucometer.id, warehouseId: bangalore.id, totalUnits: 4 },

    { productId: thermometer.id, warehouseId: mumbai.id, totalUnits: 7 },
    { productId: thermometer.id, warehouseId: delhi.id, totalUnits: 2 },
    { productId: thermometer.id, warehouseId: bangalore.id, totalUnits: 0 },

    { productId: nebulizer.id, warehouseId: mumbai.id, totalUnits: 4 },
    { productId: nebulizer.id, warehouseId: delhi.id, totalUnits: 1 },
    { productId: nebulizer.id, warehouseId: bangalore.id, totalUnits: 6 },

    { productId: firstAid.id, warehouseId: mumbai.id, totalUnits: 30 },
    { productId: firstAid.id, warehouseId: delhi.id, totalUnits: 25 },
    { productId: firstAid.id, warehouseId: bangalore.id, totalUnits: 18 },
  ];

  for (const s of stockData) {
    await prisma.stock.create({ data: s });
  }

  // One confirmed reservation to show history
  await prisma.$executeRaw`
    UPDATE "Stock"
    SET "totalUnits" = "totalUnits" - 1
    WHERE "productId"   = ${oximeter.id}
      AND "warehouseId" = ${mumbai.id}
  `;

  await prisma.reservation.create({
    data: {
      productId: oximeter.id,
      warehouseId: mumbai.id,
      units: 1,
      status: "CONFIRMED",
      expiresAt: new Date(Date.now() - 5 * 60 * 1000),
    },
  });

  console.log("Seed complete.");
  console.log(`  Warehouses: Mumbai, Delhi, Bangalore`);
  console.log(
    `  Products: BP Monitor, Pulse Oximeter, Glucometer, Thermometer, Nebulizer, First Aid Kit`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
