import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db, type ActivityType } from "@/lib/db";
import { shownName } from "@/lib/productName";
import { clampPage } from "@/lib/paging";

/*
 * Read side of activity tracking (Admin → Activity). Raw SQL with explicit aliases; timestamps come
 * back as epoch milliseconds. "Today" and "this week" (from Monday) are Asia/Kolkata.
 */

const ms = (col: string) => sql.raw(`(extract(epoch from ${col}) * 1000)::float8`);
const startOf = (unit: "day" | "week") =>
  sql.raw(`(date_trunc('${unit}', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`);

async function many<T>(q: SQL): Promise<T[]> {
  return (await db.execute(q)).rows as T[];
}

export type ActivitySummary = { activeToday: number; activeWeek: number; ordersWeek: number; failedWeek: number };

export async function activitySummary(): Promise<ActivitySummary> {
  const [r] = await many<ActivitySummary>(sql`
    select
      (select count(*)::int from users u where u.role = 'retailer' and u.last_seen_at >= ${startOf("day")}) as "activeToday",
      (select count(*)::int from users u where u.role = 'retailer' and u.last_seen_at >= ${startOf("week")}) as "activeWeek",
      (select count(*)::int from orders o where o.status <> 'cancelled' and o.created_at >= ${startOf("week")}) as "ordersWeek",
      (select count(*)::int from activity_events e where e.type = 'login_failed' and e.created_at >= ${startOf("week")}) as "failedWeek"`);
  return r;
}

export type RetailerActivity = {
  id: number;
  name: string;
  shopName: string;
  city: string;
  lastSeen: number | null;
  visits: number;
  lastOrder: number | null;
  inactive: boolean;
};

/** Inactive = no visit and no order for 14+ days (counted from account creation when there is neither). */
export async function retailerActivity(oldestFirst: boolean): Promise<RetailerActivity[]> {
  return many(sql`
    select u.id, u.name, u.shop_name as "shopName", u.city,
      ${ms("u.last_seen_at")} as "lastSeen",
      (select count(*)::int from activity_events e
        where e.user_id = u.id and e.type = 'visit' and e.created_at >= now() - interval '7 days') as visits,
      ${ms("lo.at")} as "lastOrder",
      greatest(u.last_seen_at, lo.at, u.created_at) < now() - interval '14 days' as inactive
    from users u
    left join lateral (select max(o.created_at) as at from orders o where o.user_id = u.id) lo on true
    where u.role = 'retailer'
    order by u.last_seen_at ${sql.raw(oldestFirst ? "asc nulls first" : "desc nulls last")}, u.shop_name, u.id`);
}

export type OpenCart = {
  id: number;
  name: string;
  shopName: string;
  mobile: string;
  items: number;
  value: number;
  updated: number;
};

/** Active retailers whose saved cart has not changed (or been ordered) for 24+ hours. */
export async function openCarts(): Promise<OpenCart[]> {
  return many(sql`
    select u.id, u.name, u.shop_name as "shopName", u.mobile,
      count(*)::int as items,
      sum(c.qty * p.wholesale_price)::float8 as value,
      ${ms("max(c.updated_at)")} as updated
    from cart_items c
    join users u on u.id = c.user_id
    join products p on p.barcode = c.barcode
    where u.role = 'retailer' and u.is_active
    group by u.id
    having max(c.updated_at) < now() - interval '24 hours'
    order by max(c.updated_at) desc`);
}

export type SearchRow = { query: string; times: number; last: number };

const searchRows = (zeroOnly: boolean, limit: number) =>
  many<SearchRow>(sql`
    select lower(e.data->>'query') as query, count(*)::int as times, ${ms("max(e.created_at)")} as last
    from activity_events e
    where e.type = 'search' and e.created_at >= now() - interval '30 days'
      ${zeroOnly ? sql`and (e.data->>'result_count')::int = 0` : sql``}
    group by 1
    order by times desc, last desc
    limit ${limit}`);

export async function searchReport() {
  const [top, zero] = await Promise.all([searchRows(false, 20), searchRows(true, 100)]);
  return { top, zero };
}

export type ProductRow = { barcode: string; name: string; n: number };
type RawProductRow = { barcode: string; display_name: string | null; erp_name: string | null; fallback: string | null; n: number };

const named = (rows: RawProductRow[]): ProductRow[] =>
  rows.map((r) => ({
    barcode: r.barcode,
    name: r.erp_name ? shownName(r.display_name, r.erp_name) : (r.fallback ?? r.barcode),
    n: r.n,
  }));

/** Retailers only, last 30 days: views vs units ordered (cancelled orders excluded). */
export async function productReport() {
  const [viewed, ordered] = await Promise.all([
    many<RawProductRow>(sql`
      select v.barcode, p.display_name, p.erp_name, null as fallback, v.n
      from (
        select e.data->>'barcode' as barcode, count(*)::int as n
        from activity_events e
        where e.type = 'product_view' and e.created_at >= now() - interval '30 days'
        group by 1
      ) v
      left join products p on p.barcode = v.barcode
      order by v.n desc, v.barcode
      limit 20`),
    many<RawProductRow>(sql`
      select s.barcode, p.display_name, p.erp_name, s.fallback, s.n
      from (
        select oi.barcode, max(oi.product_name) as fallback, sum(oi.qty)::int as n
        from order_items oi
        join orders o on o.id = oi.order_id
        where o.user_id is not null and o.status <> 'cancelled' and oi.barcode is not null
          and o.created_at >= now() - interval '30 days'
        group by oi.barcode
      ) s
      left join products p on p.barcode = s.barcode
      order by s.n desc, s.barcode
      limit 20`),
  ]);
  return { viewed: named(viewed), ordered: named(ordered) };
}

export type LoginRow = {
  id: number;
  type: "login" | "login_failed";
  at: number;
  device: string;
  mobile: string | null;
  userId: number | null;
  role: string | null;
  name: string | null;
  shopName: string | null;
  alert: boolean;
};

/** Latest 100 logins and failures. alert = part of 3+ failures on one mobile within an hour. */
export async function loginReport(): Promise<LoginRow[]> {
  return many(sql`
    with failed as (
      select e.id, e.data->>'mobile' as mobile, e.created_at,
        count(*) over (partition by e.data->>'mobile' order by e.created_at
          range between interval '1 hour' preceding and current row) as in_hour
      from activity_events e where e.type = 'login_failed'
    ), flagged as (
      select f.id, max(f.in_hour) over (partition by f.mobile order by f.created_at
          range between current row and interval '1 hour' following) >= 3 as alert
      from failed f
    )
    select e.id, e.type, ${ms("e.created_at")} as at, e.device,
      coalesce(e.data->>'mobile', u.mobile) as mobile,
      u.id as "userId", u.role, u.name, u.shop_name as "shopName",
      coalesce(f.alert, false) as alert
    from activity_events e
    left join users u on u.id = e.user_id
    left join flagged f on f.id = e.id
    where e.type in ('login', 'login_failed')
    order by e.created_at desc, e.id desc
    limit 100`);
}

export type RetailerHeader = {
  id: number;
  name: string;
  shopName: string;
  city: string;
  mobile: string;
  isActive: boolean;
  lastSeen: number | null;
};

export async function retailerHeader(userId: number): Promise<RetailerHeader | null> {
  const [r] = await many<RetailerHeader>(sql`
    select u.id, u.name, u.shop_name as "shopName", u.city, u.mobile, u.is_active as "isActive",
      ${ms("u.last_seen_at")} as "lastSeen"
    from users u where u.id = ${userId} and u.role = 'retailer'`);
  return r ?? null;
}

export type TimelineEvent = {
  id: number;
  type: ActivityType;
  data: Record<string, string | number>;
  device: string;
  at: number;
  /** Shown product name for product_view / cart_add. */
  product: string | null;
};

const TIMELINE_PAGE = 50;

/** `requestedPage` is the raw ?page= value; the result says which page it became. */
export async function retailerTimeline(userId: number, requestedPage: unknown) {
  const where = sql`e.user_id = ${userId} and e.created_at >= now() - interval '90 days'`;
  const [{ total }] = await many<{ total: number }>(
    sql`select count(*)::int as total from activity_events e where ${where}`
  );
  const page = clampPage(requestedPage, total, TIMELINE_PAGE);
  const rows = await many<Omit<TimelineEvent, "product"> & { display_name: string | null; erp_name: string | null }>(sql`
      select e.id, e.type, e.data, e.device, ${ms("e.created_at")} as at, p.display_name, p.erp_name
      from activity_events e
      left join products p on p.barcode = e.data->>'barcode'
      where ${where}
      order by e.created_at desc, e.id desc
      limit ${TIMELINE_PAGE} offset ${(page - 1) * TIMELINE_PAGE}`);
  const events: TimelineEvent[] = rows.map((r) => ({
    id: r.id,
    type: r.type,
    data: r.data,
    device: r.device,
    at: r.at,
    product: r.erp_name ? shownName(r.display_name, r.erp_name) : null,
  }));
  return { events, total, page, pageSize: TIMELINE_PAGE };
}
