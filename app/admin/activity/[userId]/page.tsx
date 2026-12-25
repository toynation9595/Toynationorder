import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { retailerHeader, retailerTimeline, type TimelineEvent } from "@/lib/activity-report";
import { formatDate, formatINR, formatTime, orderLabel, timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = { title: "Retailer activity – Toy Nation Admin" };

function describe(e: TimelineEvent): string {
  const d = e.data;
  const product = e.product ?? String(d.barcode ?? "");
  switch (e.type) {
    case "visit":
      return `Visited · ${e.device}`;
    case "login":
      return `Logged in · ${e.device}`;
    case "login_failed":
      return `Failed login · ${e.device}`;
    case "search":
      return `Searched '${d.query}' (${d.result_count} result${Number(d.result_count) === 1 ? "" : "s"})`;
    case "product_view":
      return `Viewed ${product}`;
    case "cart_add":
      return `Added ${d.qty} × ${product} to cart`;
    case "order_placed":
      return `Placed ${orderLabel(Number(d.order_no))} · ${formatINR(d.total)}`;
  }
}

export default async function RetailerTimelinePage({ params, searchParams }: PageProps<"/admin/activity/[userId]">) {
  await requireOwner();
  const { userId } = await params;
  if (!/^\d{1,9}$/.test(userId)) notFound();
  const id = Number(userId);
  const page = Math.max(1, Math.floor(Number((await searchParams).page)) || 1);

  const [r, { events, pages }] = await Promise.all([retailerHeader(id), retailerTimeline(id, page)]);
  if (!r) notFound();

  const days: { day: string; events: TimelineEvent[] }[] = [];
  for (const e of events) {
    const day = formatDate(new Date(e.at));
    if (days.at(-1)?.day !== day) days.push({ day, events: [] });
    days.at(-1)!.events.push(e);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin/activity" className="text-sm text-brand hover:underline">← Activity</Link>

      <div className="card mb-5 mt-3 flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h1 className="text-2xl font-semibold text-brand-dark">{r.shopName || r.name}</h1>
          <p className="text-sm text-gray-500">{r.name} · +91 {r.mobile} · {r.city}</p>
          {!r.isActive && <p className="mt-1 text-sm font-medium text-gray-500">Account deactivated</p>}
        </div>
        <div className="text-sm">
          <div className="text-gray-500">Last active</div>
          <div className="font-medium text-gray-900">{r.lastSeen ? timeAgo(new Date(r.lastSeen)) : "No activity yet"}</div>
        </div>
      </div>

      {days.length === 0 && <div className="card p-10 text-center text-gray-500">No activity in the last 90 days.</div>}
      <div className="space-y-5">
        {days.map((g) => (
          <section key={g.day}>
            <h2 className="mb-2 text-sm font-semibold text-gray-600">{g.day}</h2>
            <ul className="card divide-y divide-gray-100">
              {g.events.map((e) => (
                <li key={e.id} className="flex gap-4 px-4 py-2.5 text-sm">
                  <span className="shrink-0 tabular-nums text-gray-500">{formatTime(new Date(e.at))}</span>
                  <span
                    className={`min-w-0 break-words ${
                      e.type === "order_placed"
                        ? "font-semibold text-tn-teal"
                        : e.type === "login_failed"
                          ? "text-red-600"
                          : "text-gray-900"
                    }`}
                  >
                    {describe(e)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link href={`/admin/activity/${id}?page=${page - 1}`} className="btn-outline">← Newer</Link>}
          <span className="text-gray-500">Page {page} of {pages}</span>
          {page < pages && <Link href={`/admin/activity/${id}?page=${page + 1}`} className="btn-outline">Older →</Link>}
        </div>
      )}
    </div>
  );
}
