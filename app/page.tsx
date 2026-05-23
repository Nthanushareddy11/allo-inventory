import { prisma } from "@/lib/prisma";
import { ProductCard } from "@/components/ProductCard";

// Always server-render: inventory data must be fresh and we need the DB at
// request time (not at build time, where DATABASE_URL may not be set).
export const dynamic = "force-dynamic";

async function getProducts() {
  return prisma.product.findMany({
    orderBy: { name: "asc" },
    include: {
      stocks: {
        include: { warehouse: true },
        orderBy: { warehouse: { name: "asc" } },
      },
    },
  });
}

export default async function HomePage() {
  const products = await getProducts();

  const formattedProducts = products.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    imageUrl: p.imageUrl,
    stocks: p.stocks.map((s) => ({
      warehouseId: s.warehouseId,
      warehouseName: s.warehouse.name,
      totalUnits: s.totalUnits,
      reservedUnits: s.reservedUnits,
      availableUnits: Math.max(0, s.totalUnits - s.reservedUnits),
    })),
  }));

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Products</h1>
        <p className="text-slate-500 mt-1">
          Reserve a product to hold it for 10 minutes while you complete payment.
        </p>
      </div>

      {formattedProducts.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          No products found. Run <code className="bg-slate-100 px-1 rounded">npm run db:seed</code> to add sample data.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {formattedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
