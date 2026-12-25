"use client";

import { Analytics } from "@vercel/analytics/next";

/** Vercel Web Analytics for public pages only: /admin and /staff views are dropped. */
export default function WebAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => (/^\/(admin|staff)(\/|$)/.test(new URL(event.url, window.location.origin).pathname) ? null : event)}
    />
  );
}
