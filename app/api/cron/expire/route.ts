import { NextRequest, NextResponse } from "next/server";
import { releaseExpiredReservations } from "@/lib/cleanup";

// Called every minute by Vercel Cron (configured in vercel.json).
// Protected by a shared secret so the endpoint can't be abused publicly.
export async function GET(request: NextRequest) {
  const auth = request.headers.get("Authorization");
  const expected = `Bearer ${process.env.CRON_SECRET}`;

  if (!process.env.CRON_SECRET || auth !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const released = await releaseExpiredReservations();
  return NextResponse.json({ released });
}
