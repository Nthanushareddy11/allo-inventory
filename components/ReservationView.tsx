"use client";

import { useEffect, useState, useCallback } from "react";
import { formatPrice, formatCountdown } from "@/lib/utils";

interface ReservationData {
  id: string;
  productName: string;
  warehouseName: string;
  price: number;
  units: number;
  status: "PENDING" | "CONFIRMED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
}

const TTL_MS = 10 * 60 * 1000;

export function ReservationView({
  initial,
}: {
  initial: ReservationData;
}) {
  const [reservation, setReservation] = useState(initial);
  const [timeLeft, setTimeLeft] = useState(
    formatCountdown(new Date(initial.expiresAt))
  );
  const [progressPct, setProgressPct] = useState(100);
  const [loading, setLoading] = useState<"confirm" | "release" | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  // Live countdown tick
  useEffect(() => {
    if (reservation.status !== "PENDING") return;

    const tick = () => {
      const expiresAt = new Date(reservation.expiresAt);
      const msLeft = Math.max(0, expiresAt.getTime() - Date.now());
      setTimeLeft(formatCountdown(expiresAt));
      setProgressPct(Math.round((msLeft / TTL_MS) * 100));

      if (msLeft === 0) {
        setReservation((prev) => ({ ...prev, status: "RELEASED" }));
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [reservation.status, reservation.expiresAt]);

  const handleConfirm = useCallback(async () => {
    setLoading("confirm");
    setApiError(null);
    try {
      const res = await fetch(`/api/reservations/${reservation.id}/confirm`, {
        method: "POST",
      });
      const data = await res.json();

      if (res.status === 410) {
        setApiError(data.error ?? "Reservation has expired.");
        setReservation((prev) => ({ ...prev, status: "RELEASED" }));
        return;
      }
      if (!res.ok) {
        setApiError(data.error ?? "Confirmation failed. Please try again.");
        return;
      }

      setReservation((prev) => ({ ...prev, status: "CONFIRMED" }));
    } catch {
      setApiError("Network error. Please check your connection.");
    } finally {
      setLoading(null);
    }
  }, [reservation.id]);

  const handleRelease = useCallback(async () => {
    setLoading("release");
    setApiError(null);
    try {
      const res = await fetch(`/api/reservations/${reservation.id}/release`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok) {
        setApiError(data.error ?? "Release failed. Please try again.");
        return;
      }

      setReservation((prev) => ({ ...prev, status: "RELEASED" }));
    } catch {
      setApiError("Network error. Please check your connection.");
    } finally {
      setLoading(null);
    }
  }, [reservation.id]);

  const isExpired =
    reservation.status !== "CONFIRMED" &&
    new Date(reservation.expiresAt) < new Date() &&
    reservation.status !== "RELEASED";

  return (
    <div className="max-w-lg mx-auto">
      <a
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-indigo-600 transition-colors mb-6"
      >
        ← Back to products
      </a>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Status banner */}
        <StatusBanner status={reservation.status} />

        <div className="p-6 space-y-5">
          {/* Countdown — only shown when pending and not expired */}
          {reservation.status === "PENDING" && !isExpired && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600 font-medium">
                  Reservation expires in
                </span>
                <span
                  className={`font-mono font-bold text-lg ${
                    progressPct < 20 ? "text-red-600" : "text-slate-900"
                  }`}
                >
                  {timeLeft}
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-1000 ${
                    progressPct < 20 ? "bg-red-500" : "bg-indigo-500"
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Reservation details */}
          <div className="space-y-3">
            <h1 className="text-xl font-semibold text-slate-900">
              {reservation.productName}
            </h1>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <span className="text-slate-500">Warehouse</span>
              <span className="text-slate-900 font-medium">
                {reservation.warehouseName}
              </span>

              <span className="text-slate-500">Units</span>
              <span className="text-slate-900 font-medium">
                {reservation.units}
              </span>

              <span className="text-slate-500">Unit price</span>
              <span className="text-slate-900 font-medium">
                {formatPrice(reservation.price)}
              </span>

              <span className="text-slate-500">Total</span>
              <span className="text-slate-900 font-bold text-base">
                {formatPrice(reservation.price * reservation.units)}
              </span>

              <span className="text-slate-500">Reservation ID</span>
              <span className="text-slate-400 font-mono text-xs break-all">
                {reservation.id}
              </span>
            </div>
          </div>

          {/* Error message */}
          {apiError && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {apiError}
            </div>
          )}

          {/* Actions */}
          {reservation.status === "PENDING" && !isExpired && (
            <div className="flex gap-3 pt-1">
              <button
                onClick={handleConfirm}
                disabled={loading !== null}
                className="flex-1 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading === "confirm" ? "Processing…" : "Confirm purchase"}
              </button>
              <button
                onClick={handleRelease}
                disabled={loading !== null}
                className="flex-1 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading === "release" ? "Cancelling…" : "Cancel"}
              </button>
            </div>
          )}

          {reservation.status === "PENDING" && isExpired && (
            <p className="text-sm text-slate-500 text-center">
              This reservation has expired.{" "}
              <a href="/" className="text-indigo-600 hover:underline">
                Browse products
              </a>
            </p>
          )}

          {reservation.status === "RELEASED" && (
            <p className="text-sm text-slate-500 text-center">
              <a href="/" className="text-indigo-600 hover:underline">
                Browse products
              </a>{" "}
              to make a new reservation.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBanner({
  status,
}: {
  status: "PENDING" | "CONFIRMED" | "RELEASED";
}) {
  if (status === "CONFIRMED") {
    return (
      <div className="bg-emerald-600 px-6 py-3 flex items-center gap-2">
        <span className="text-white text-lg">✓</span>
        <span className="text-white font-medium">Payment confirmed — order placed!</span>
      </div>
    );
  }
  if (status === "RELEASED") {
    return (
      <div className="bg-slate-500 px-6 py-3">
        <span className="text-white font-medium">Reservation cancelled or expired</span>
      </div>
    );
  }
  return (
    <div className="bg-indigo-600 px-6 py-3">
      <span className="text-white font-medium">Reservation pending — complete payment below</span>
    </div>
  );
}
