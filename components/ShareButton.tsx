"use client";

import { useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { formatINR } from "@/lib/format";
import { shareImageUrl } from "@/lib/images";
import type { PublicProduct } from "@/lib/catalog";

type Props = { p: PublicProduct; variant?: "icon" | "button"; className?: string };

function caption(p: PublicProduct): string {
  return [
    `*${p.name}*`,
    `MRP: ${formatINR(p.shareRate)}${p.unit ? ` / ${p.unit}` : ""}`,
    `Barcode: ${p.barcode}`,
    "",
    `Buy now: ${window.location.origin}/products/${encodeURIComponent(p.barcode)}`,
  ].join("\n");
}

async function fetchPhoto(p: PublicProduct): Promise<File | null> {
  if (!p.image) return null;
  try {
    const res = await fetch(shareImageUrl(p.image), { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return new File([await res.blob()], "toy-nation.jpg", { type: "image/jpeg" });
  } catch {
    return null;
  }
}

/**
 * Shares the product photo with a caption (name, MRP = retail rate, barcode, Buy now link) through the device's
 * share menu. Browsers without one open WhatsApp with the caption; the link preview shows the photo.
 */
export default function ShareButton({ p, variant = "icon", className = "" }: Props) {
  const photo = useRef<File | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "again">("idle");

  async function share() {
    if (state === "busy") return;
    const text = caption(p);
    if (!navigator.share) {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
      return;
    }
    setState("busy");
    photo.current ??= await fetchPhoto(p);
    const files = photo.current ? [photo.current] : [];
    try {
      await navigator.share(files.length && navigator.canShare?.({ files }) ? { files, text } : { text });
      setState("idle");
    } catch (e) {
      // The photo took too long and the browser wants a fresh tap; it is ready now.
      setState(e instanceof DOMException && e.name === "NotAllowedError" ? "again" : "idle");
    }
  }

  const label = state === "again" ? "Tap again" : "Share";
  const look =
    variant === "button"
      ? "btn-outline h-12 gap-2 px-5"
      : "inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-full bg-white/90 px-2 text-xs font-semibold text-brand shadow outline-none hover:bg-white focus-visible:ring-4 focus-visible:ring-brand/40";
  return (
    <button type="button" onClick={share} aria-label={`${label}: ${p.name}`} aria-busy={state === "busy"} className={`${look} ${className}`}>
      <Share2 className={`h-4 w-4 ${state === "busy" ? "animate-pulse" : ""}`} aria-hidden />
      {(variant === "button" || state === "again") && label}
    </button>
  );
}
