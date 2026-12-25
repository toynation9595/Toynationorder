import { NextResponse } from "next/server";
import { lt, sql } from "drizzle-orm";
import { db, activityEvents } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Daily Vercel cron (vercel.json); Vercel sends CRON_SECRET as a bearer token. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const res = await db.delete(activityEvents).where(lt(activityEvents.createdAt, sql`now() - interval '90 days'`));
  return NextResponse.json({ deleted: res.rowCount ?? 0 });
}
