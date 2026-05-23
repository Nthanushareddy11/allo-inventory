"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/utils";

interface StockEntry {
  warehouseId: string;
  warehouseName: string;
  availableUnits: number;
  totalUnits: number;
  reservedUnits: number;
}

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stocks: StockEntry[];
}

export function ProductCard({ product }: { product: Product }) {
  const router = useRouter();

  const availableStocks = product.stocks.filter((s) => s.availableUnits > 0);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(
    availableStocks[0]?.warehouseId ?? ""
  );
  const [units, setUnits] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedStock = product.stocks.find(
    (s) => s.warehouseId === selectedWarehouseId
  );
  const maxUnits = selectedStock?.availableUnits ?? 0;
  const canReserve = maxUnits > 0 && selectedWarehouseId !== "";

  async function handleReserve() {
    if (!canReserve) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          warehouseId: selectedWarehouseId,
          units,
        }),
      });

      if (res.status === 409) {
        setError("Not enough stock available — another shopper may have just reserved the last unit.");
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }

      const reservation = await res.json();
      router.push(`/reservation/${reservation.id}`);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const hasAnyStock = product.stocks.some((s) => s.availableUnits > 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Product image placeholder */}
      <div className="h-40 bg-gradient-to-br from-indigo-50 to-slate-100 flex items-center justify-center">
        <span className="text-5xl select-none">
          {getProductEmoji(product.name)}
        </span>
      </div>

      <div className="p-5 flex flex-col gap-3 flex-1">
        <div>
          <h2 className="font-semibold text-slate-900 text-lg leading-tight">
            {product.name}
          </h2>
          {product.description && (
            <p className="text-sm text-slate-500 mt-1 line-clamp-2">
              {product.description}
            </p>
          )}
        </div>

        <p className="text-2xl font-bold text-indigo-600">
          {formatPrice(product.price)}
        </p>

        {/* Stock per warehouse */}
        <div className="space-y-1.5">
          {product.stocks.map((s) => (
            <div
              key={s.warehouseId}
              className="flex items-center justify-between text-sm"
            >
              <span className="text-slate-600">{s.warehouseName}</span>
              <StockBadge available={s.availableUnits} />
            </div>
          ))}
        </div>

        {/* Reserve form */}
        <div className="mt-auto pt-3 border-t border-slate-100 space-y-2">
          {hasAnyStock ? (
            <>
              <div className="flex gap-2">
                <select
                  value={selectedWarehouseId}
                  onChange={(e) => {
                    setSelectedWarehouseId(e.target.value);
                    setUnits(1);
                    setError(null);
                  }}
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {availableStocks.map((s) => (
                    <option key={s.warehouseId} value={s.warehouseId}>
                      {s.warehouseName} ({s.availableUnits} left)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={maxUnits}
                  value={units}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(maxUnits, parseInt(e.target.value) || 1));
                    setUnits(v);
                    setError(null);
                  }}
                  className="w-16 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 text-center focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                onClick={handleReserve}
                disabled={loading || !canReserve}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? "Reserving…" : "Reserve Now"}
              </button>
            </>
          ) : (
            <p className="text-sm text-slate-400 text-center py-2">
              Out of stock across all warehouses
            </p>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StockBadge({ available }: { available: number }) {
  if (available === 0) {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-400">
        Out of stock
      </span>
    );
  }
  if (available <= 2) {
    return (
      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
        {available} left
      </span>
    );
  }
  return (
    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
      {available} available
    </span>
  );
}

function getProductEmoji(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("bp") || lower.includes("blood pressure")) return "🩺";
  if (lower.includes("oximeter")) return "🫀";
  if (lower.includes("glucometer") || lower.includes("glucose")) return "💉";
  if (lower.includes("thermometer")) return "🌡️";
  if (lower.includes("nebulizer")) return "💨";
  if (lower.includes("first aid")) return "🩹";
  if (lower.includes("weighing") || lower.includes("scale")) return "⚖️";
  return "💊";
}
