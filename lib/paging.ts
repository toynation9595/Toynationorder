/** ?page= as a positive integer; anything invalid is page 1. */
export function parsePage(value: unknown): number {
  return typeof value === "string" && /^\d+$/.test(value) ? Math.max(1, Math.min(Number(value), 1_000_000)) : 1;
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Requested page kept within 1..last page. */
export function clampPage(value: unknown, total: number, pageSize: number): number {
  return Math.min(parsePage(value), pageCount(total, pageSize));
}
