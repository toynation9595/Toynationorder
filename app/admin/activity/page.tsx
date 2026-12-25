import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { requireOwner } from "@/lib/auth";
import {
  activitySummary,
  loginReport,
  openCarts,
  productReport,
  retailerActivity,
  searchReport,
  type OpenCart,
  type ProductRow,
  type SearchRow,
} from "@/lib/activity-report";
import { formatDate, formatDateTime, formatINR, timeAgo } from "@/lib/format";
import { waLink } from "@/lib/orders";

export const dynamic = "force-dynamic";

export const metadata = { title: "Activity – Toy Nation Admin" };

const TABS = [
  { key: "retailers", label: "Retailers" },
  { key: "carts", label: "Carts not ordered" },
  { key: "searches", label: "Searches" },
  { key: "products", label: "Products" },
  { key: "logins", label: "Logins" },
] as const;

const THEAD = "bg-gray-50 text-xs uppercase text-gray-500";
const TH = "px-4 py-3";
const NUM = "px-4 py-3 text-right tabular-nums";

export default async function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  await requireOwner();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "retailers";
  const oldestFirst = sp.sort === "oldest";
  const s = await activitySummary();

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="mb-4 text-2xl font-semibold text-brand-dark">Activity</h1>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Retailers active today" value={s.activeToday} />
        <Stat label="Retailers active this week" value={s.activeWeek} note="Since Monday" />
        <Stat label="Orders this week" value={s.ordersWeek} note="Since Monday, all customers, not cancelled" />
        <Stat label="Failed logins this week" value={s.failedWeek} note="Since Monday" />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/activity?tab=${t.key}`}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              tab === t.key ? "bg-brand text-white" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-brand-light"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "retailers" && <RetailersTab oldestFirst={oldestFirst} />}
      {tab === "carts" && <CartsTab />}
      {tab === "searches" && <SearchesTab />}
      {tab === "products" && <ProductsTab />}
      {tab === "logins" && <LoginsTab />}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="card p-4">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="font-heading text-3xl font-semibold text-brand-dark">{value}</div>
      {note && <div className="text-xs text-gray-400">{note}</div>}
    </div>
  );
}

function Empty({ cols, children }: { cols: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="p-8 text-center text-gray-500">{children}</td>
    </tr>
  );
}

async function RetailersTab({ oldestFirst }: { oldestFirst: boolean }) {
  const rows = await retailerActivity(oldestFirst);
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className={THEAD}>
          <tr>
            <th className={TH}>Retailer</th>
            <th className={TH}>City</th>
            <th className={TH} aria-sort={oldestFirst ? "ascending" : "descending"}>
              <Link href={`/admin/activity?tab=retailers${oldestFirst ? "" : "&sort=oldest"}`} className="hover:text-brand">
                Last active {oldestFirst ? "▲" : "▼"}
              </Link>
            </th>
            <th className={`${TH} text-right`}>Visits (7 days)</th>
            <th className={TH}>Last order</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.length === 0 && <Empty cols={5}>No retailers yet.</Empty>}
          {rows.map((r) => (
            <tr key={r.id} className="relative hover:bg-brand-light/40">
              <td className={TH}>
                <Link
                  href={`/admin/activity/${r.id}`}
                  className="font-medium text-gray-900 after:absolute after:inset-0 hover:text-brand"
                >
                  {r.shopName || r.name}
                </Link>
                <div className="text-xs text-gray-500">{r.name}</div>
              </td>
              <td className={`${TH} text-gray-600`}>{r.city}</td>
              <td className={`${TH} text-gray-600`}>
                {r.lastSeen ? timeAgo(new Date(r.lastSeen)) : "No activity yet"}
                {r.inactive && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    Inactive 14+ days
                  </span>
                )}
              </td>
              <td className={NUM}>{r.visits}</td>
              <td className={`${TH} text-gray-600`}>{r.lastOrder ? formatDate(new Date(r.lastOrder)) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function reminder(c: OpenCart) {
  return [
    `Hello ${c.name}, greetings from Toy Nation!`,
    `You have ${c.items} item${c.items === 1 ? "" : "s"} saved in your cart. Whenever you are ready, you can place your order here: https://toynation.vercel.app/cart`,
    "Please let us know if you need any help. Thank you!",
  ].join("\n\n");
}

async function CartsTab() {
  const rows = await openCarts();
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className={THEAD}>
          <tr>
            <th className={TH}>Retailer</th>
            <th className={`${TH} text-right`}>Items</th>
            <th className={`${TH} text-right`}>Cart value (wholesale)</th>
            <th className={TH}>Last updated</th>
            <th className={TH}></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.length === 0 && <Empty cols={5}>No carts waiting for more than 24 hours.</Empty>}
          {rows.map((c) => (
            <tr key={c.id}>
              <td className={TH}>
                <Link href={`/admin/activity/${c.id}`} className="font-medium text-gray-900 hover:text-brand">
                  {c.shopName || c.name}
                </Link>
                <div className="text-xs text-gray-500">{c.name}</div>
              </td>
              <td className={NUM}>{c.items}</td>
              <td className={`${NUM} font-semibold`}>{formatINR(c.value)}</td>
              <td className={`${TH} text-gray-600`}>
                {formatDateTime(new Date(c.updated))}
                <div className="text-xs text-gray-400">{timeAgo(new Date(c.updated))}</div>
              </td>
              <td className={`${TH} text-right`}>
                <a
                  href={waLink(c.mobile, reminder(c))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn bg-[#25D366] px-3 py-1.5 text-white hover:bg-[#1ebe5b]"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SearchTable({ title, rows, empty }: { title: string; rows: SearchRow[]; empty: string }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-brand-dark">{title}</h2>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={TH}>Search</th>
              <th className={`${TH} text-right`}>Count</th>
              <th className={TH}>Last searched</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 && <Empty cols={3}>{empty}</Empty>}
            {rows.map((r) => (
              <tr key={r.query}>
                <td className={`${TH} break-all font-medium text-gray-900`}>{r.query}</td>
                <td className={NUM}>{r.times}</td>
                <td className={`${TH} text-gray-600`}>{formatDate(new Date(r.last))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function SearchesTab() {
  const { top, zero } = await searchReport();
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <SearchTable title="Top searches (30 days)" rows={top} empty="No searches yet." />
      <SearchTable title="Searches with no results (30 days)" rows={zero} empty="No searches without results." />
    </div>
  );
}

function ProductTable({ title, unit, rows, empty }: { title: string; unit: string; rows: ProductRow[]; empty: string }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-brand-dark">{title}</h2>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={TH}>Product</th>
              <th className={`${TH} text-right`}>{unit}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 && <Empty cols={2}>{empty}</Empty>}
            {rows.map((r) => (
              <tr key={r.barcode}>
                <td className={TH}>
                  <div className="font-medium text-gray-900">{r.name}</div>
                  <div className="font-mono text-xs text-gray-400">{r.barcode}</div>
                </td>
                <td className={NUM}>{r.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function ProductsTab() {
  const { viewed, ordered } = await productReport();
  return (
    <>
      <p className="mb-3 text-sm text-gray-500">Retailers only, last 30 days, top 20.</p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <ProductTable title="Most viewed" unit="Views" rows={viewed} empty="No product views yet." />
        <ProductTable title="Most ordered" unit="Units ordered" rows={ordered} empty="No retailer orders in this period." />
      </div>
    </>
  );
}

async function LoginsTab() {
  const rows = await loginReport();
  return (
    <>
      <p className="mb-3 text-sm text-gray-500">
        Latest 100. Amber: 3 or more failed attempts on the same mobile within an hour.
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={TH}>Time</th>
              <th className={TH}>Retailer / mobile tried</th>
              <th className={TH}>Result</th>
              <th className={TH}>Device</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.length === 0 && <Empty cols={4}>No logins recorded yet.</Empty>}
            {rows.map((r) => (
              <tr key={r.id} className={r.alert ? "bg-amber-100" : ""}>
                <td className={`${TH} text-gray-600`}>{formatDateTime(new Date(r.at))}</td>
                <td className={TH}>
                  <div className="font-medium text-gray-900">
                    {r.role === "retailer" ? (
                      <Link href={`/admin/activity/${r.userId}`} className="hover:text-brand">{r.shopName || r.name}</Link>
                    ) : r.name ? (
                      <>{r.name} <span className="font-normal text-gray-500">({r.role})</span></>
                    ) : (
                      "Unknown number"
                    )}
                  </div>
                  <div className="text-xs text-gray-500">+91 {r.mobile}</div>
                </td>
                <td className={TH}>
                  {r.type === "login" ? (
                    <span className="font-medium text-tn-teal">Logged in</span>
                  ) : (
                    <span className="font-medium text-red-600">Failed</span>
                  )}
                </td>
                <td className={`${TH} text-gray-600`}>{r.device}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
