import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageCount } from "@/lib/paging";

/** Up to 7 pages: all. More: first, last, current ± side, null = gap. */
function pageItems(page: number, pages: number, side: number): (number | null)[] {
  const out: (number | null)[] = [];
  let prev = 0;
  for (let n = 1; n <= pages; n++) {
    if (pages > 7 && n !== 1 && n !== pages && Math.abs(n - page) > side) continue;
    if (n - prev > 1) out.push(null);
    out.push(n);
    prev = n;
  }
  return out;
}

const BUTTON =
  "flex h-10 min-w-10 items-center justify-center rounded-xl border text-sm font-semibold tabular-nums outline-none transition focus-visible:ring-4 focus-visible:ring-brand/30";
const OUTLINED = `${BUTTON} border-brand/30 bg-white text-brand hover:bg-brand-light`;

/**
 * Numbered pagination. `href` builds the URL of a page (keeping the filters); links jump to the
 * element with id="list", which every paginated list must have.
 */
export default function Pagination({
  page,
  total,
  pageSize,
  noun,
  href,
}: {
  page: number;
  total: number;
  pageSize: number;
  noun: string;
  href: (page: number) => string;
}) {
  const pages = pageCount(total, pageSize);
  if (pages <= 1) return null;
  const to = (n: number) => `${href(n)}#list`;

  const row = (side: number, className: string) => {
    const items = pageItems(page, pages, side);
    // Nine 40px buttons only just fit a phone: share out whatever space is left.
    const full = items.length === 7 && !items.includes(null);
    return (
      <ul className={`items-center ${full ? "mx-auto max-w-[400px] justify-between" : "justify-center gap-1"} ${className}`}>
        {page > 1 && (
          <li>
            <Link href={to(page - 1)} aria-label="Previous page" className={`${OUTLINED} md:gap-1 md:pl-2 md:pr-3`}>
              <ChevronLeft className="h-5 w-5" aria-hidden />
              <span className="hidden md:inline">Previous</span>
            </Link>
          </li>
        )}
        {items.map((n, i) => (
          <li key={n ?? `gap-${i}`}>
            {n === null ? (
              <span className="block w-4 text-center text-gray-500">…</span>
            ) : n === page ? (
              <span aria-current="page" className={`${BUTTON} border-brand bg-brand px-1 text-white`}>{n}</span>
            ) : (
              <Link href={to(n)} aria-label={`Page ${n}`} className={`${OUTLINED} px-1`}>{n}</Link>
            )}
          </li>
        ))}
        {page < pages && (
          <li>
            <Link href={to(page + 1)} aria-label="Next page" className={`${OUTLINED} md:gap-1 md:pl-3 md:pr-2`}>
              <span className="hidden md:inline">Next</span>
              <ChevronRight className="h-5 w-5" aria-hidden />
            </Link>
          </li>
        )}
      </ul>
    );
  };

  return (
    <nav aria-label="Pagination" className="mt-8">
      {row(1, "-mx-4 flex md:hidden")}
      {row(2, "hidden md:flex")}
      <p className="mt-3 text-center text-sm text-gray-500">
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} {noun}
      </p>
    </nav>
  );
}
