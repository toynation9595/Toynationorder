const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
});

export function formatINR(value: number | string): string {
  return inr.format(Number(value));
}

export function orderLabel(orderNo: number): string {
  return `TN-${orderNo}`;
}

export const MOBILE_RE = /^[6-9]\d{9}$/;

export function formatDate(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function formatDateTime(d: Date | string): string {
  return new Date(d).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

/** 24-hour time in Asia/Kolkata, e.g. "10:12". */
export function formatTime(d: Date | string): string {
  return new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** "just now", "5 minutes ago", "2 hours ago", "3 days ago". */
export function timeAgo(d: Date | string): string {
  const mins = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 1) return "just now";
  const [n, unit] = mins < 60 ? [mins, "minute"] : mins < 1440 ? [Math.floor(mins / 60), "hour"] : [Math.floor(mins / 1440), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}
