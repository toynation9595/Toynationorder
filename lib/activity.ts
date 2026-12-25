import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db, activityEvents } from "@/lib/db";
import { deviceFromUserAgent } from "@/lib/device";

/*
 * Retailer activity tracking. Callers pass the user id from the session and only for retailers
 * (login_failed is the exception: any mobile). Writes run after the response is sent and every
 * failure is swallowed, so tracking can never block or break what the user is doing.
 * IP addresses are never stored.
 */

const MINUTE = 60_000;
const SEEN_EVERY = 5 * MINUTE; // last_seen_at write interval
const VISIT_GAP = 30 * MINUTE; // no activity for this long → next request is a new visit
const VIEW_DEDUPE = 10 * MINUTE;
const SEARCH_REPEAT = 10 * MINUTE; // same search again (re-render, refresh) is not a new search
const SEARCH_TYPING = MINUTE; // "rak" → "rakhi" while typing is one search
const CART_MERGE = 2 * MINUTE; // stepper clicks on one product add up to one event

type Meta = { at: Date; device: string };

async function defer(write: (m: Meta) => Promise<unknown>) {
  try {
    // Read before after(): headers() is not allowed inside it in Server Components.
    const meta = { at: new Date(), device: deviceFromUserAgent((await headers()).get("user-agent")) };
    after(async () => {
      try {
        await write(meta);
      } catch (e) {
        console.error("activity tracking failed", e);
      }
    });
  } catch (e) {
    console.error("activity tracking failed", e);
  }
}

const since = (m: Meta, ms: number) => new Date(m.at.getTime() - ms);

/** Called on every authenticated retailer request (getCurrentUser); writes at most once per 5 minutes. */
export async function trackSeen(userId: number, lastSeenAt: Date | null) {
  if (lastSeenAt && Date.now() - lastSeenAt.getTime() < SEEN_EVERY) return;
  await defer(async (m) => {
    // The row lock makes parallel requests agree on one winner, so a visit is recorded once.
    const { rows } = await db.execute<{ is_visit: boolean }>(sql`
      with old as (select id, last_seen_at from users where id = ${userId} for update)
      update users u set last_seen_at = ${m.at.toISOString()}::timestamptz
      from old
      where u.id = old.id
        and (old.last_seen_at is null or old.last_seen_at <= ${since(m, SEEN_EVERY).toISOString()}::timestamptz)
      returning (old.last_seen_at is null or old.last_seen_at <= ${since(m, VISIT_GAP).toISOString()}::timestamptz) as is_visit`);
    if (rows[0]?.is_visit) {
      await db.insert(activityEvents).values({ userId, type: "visit", device: m.device, createdAt: m.at });
    }
  });
}

export async function trackLogin(userId: number) {
  await defer((m) => db.insert(activityEvents).values({ userId, type: "login", device: m.device, createdAt: m.at }));
}

/** Any mobile number; userId is null when no such user exists. */
export async function trackLoginFailed(userId: number | null, mobile: string) {
  await defer((m) =>
    db.insert(activityEvents).values({ userId, type: "login_failed", data: { mobile }, device: m.device, createdAt: m.at })
  );
}

export async function trackSearch(userId: number, q: string, resultCount: number) {
  const query = q.slice(0, 100);
  await defer(async (m) => {
    const [last] = await db
      .select()
      .from(activityEvents)
      .where(
        and(
          eq(activityEvents.userId, userId),
          eq(activityEvents.type, "search"),
          gt(activityEvents.createdAt, since(m, SEARCH_REPEAT))
        )
      )
      .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
      .limit(1);
    const data = { query, result_count: resultCount };
    if (last) {
      const prev = String(last.data.query ?? "").toLowerCase();
      const next = query.toLowerCase();
      if (next === prev || (next.startsWith(prev) && last.createdAt > since(m, SEARCH_TYPING))) {
        await db.update(activityEvents).set({ data }).where(eq(activityEvents.id, last.id));
        return;
      }
    }
    await db.insert(activityEvents).values({ userId, type: "search", data, device: m.device, createdAt: m.at });
  });
}

export async function trackProductView(userId: number, barcode: string) {
  await defer(async (m) => {
    const [recent] = await db
      .select({ id: activityEvents.id })
      .from(activityEvents)
      .where(
        and(
          eq(activityEvents.userId, userId),
          eq(activityEvents.type, "product_view"),
          gt(activityEvents.createdAt, since(m, VIEW_DEDUPE)),
          sql`${activityEvents.data}->>'barcode' = ${barcode}`
        )
      )
      .limit(1);
    if (recent) return;
    await db
      .insert(activityEvents)
      .values({ userId, type: "product_view", data: { barcode }, device: m.device, createdAt: m.at });
  });
}

/** `added` = units added per product (the increase, not the new cart quantity). */
export async function trackCartAdds(userId: number, added: { barcode: string; qty: number }[]) {
  if (added.length === 0) return;
  await defer(async (m) => {
    if (added.length === 1) {
      const [{ barcode, qty }] = added;
      const [recent] = await db
        .select({ id: activityEvents.id, data: activityEvents.data })
        .from(activityEvents)
        .where(
          and(
            eq(activityEvents.userId, userId),
            eq(activityEvents.type, "cart_add"),
            gt(activityEvents.createdAt, since(m, CART_MERGE)),
            sql`${activityEvents.data}->>'barcode' = ${barcode}`
          )
        )
        .orderBy(desc(activityEvents.createdAt))
        .limit(1);
      if (recent) {
        await db
          .update(activityEvents)
          .set({ data: { barcode, qty: Number(recent.data.qty) + qty } })
          .where(eq(activityEvents.id, recent.id));
        return;
      }
    }
    await db.insert(activityEvents).values(
      added.map((l) => ({
        userId,
        type: "cart_add" as const,
        data: { barcode: l.barcode, qty: l.qty },
        device: m.device,
        createdAt: m.at,
      }))
    );
  });
}

export async function trackOrderPlaced(userId: number, orderNo: number, total: number) {
  await defer((m) =>
    db
      .insert(activityEvents)
      .values({ userId, type: "order_placed", data: { order_no: orderNo, total }, device: m.device, createdAt: m.at })
  );
}
