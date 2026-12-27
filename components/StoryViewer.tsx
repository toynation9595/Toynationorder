/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { ProductImagePlaceholder } from "@/components/ProductCard";
import QtyStepper from "@/components/QtyStepper";
import ShareButton from "@/components/ShareButton";
import { useCart } from "@/lib/cart";
import { formatINR } from "@/lib/format";
import { cldUrl } from "@/lib/images";
import type { PublicProduct } from "@/lib/catalog";

const MAX_BARS = 30;
const TAP_SLOP = 10; // px of movement still counted as a tap
const SWIPE_X = 50;
const SWIPE_DOWN = 80;
const DOUBLE_TAP_MS = 220;
const DOUBLE_TAP_ZOOM = 2.5;
const MAX_ZOOM = 4;

type Point = { x: number; y: number };
/** Photo transform: translate(x, y) scale(s) around the centre of the photo area. */
type View = { s: number; x: number; y: number };
type Gesture = {
  pointers: Map<number, Point>;
  start: Point; // one finger: where the drag began; two fingers: their midpoint
  dist: number; // two fingers: distance at the start
  view: View;
  /** False once a second finger or a pan was involved: the release is then no tap or swipe. */
  single: boolean;
};

const REST: View = { s: 1, x: 0, y: 0 };

/** True when the previous history entry is a page of this site, so going back stays here. */
function cameFromSite(): boolean {
  const nav = (window as unknown as { navigation?: { canGoBack: boolean } }).navigation;
  if (nav) return nav.canGoBack; // counts same-origin entries only
  // Older browsers: the document was loaded on another page → the story was opened by a link here.
  const [load] = performance.getEntriesByType("navigation");
  return !!load && new URL(load.name).pathname !== window.location.pathname;
}

export default function StoryViewer({
  categoryName,
  gridHref,
  products,
}: {
  categoryName: string;
  gridHref: string;
  products: PublicProduct[];
}) {
  const router = useRouter();
  const cart = useCart();
  const [current, setIndex] = useState(0);
  const [view, setView] = useState<View>(REST);
  const [drag, setDrag] = useState<Point>({ x: 0, y: 0 });
  const [touching, setTouching] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pendingTap = useRef<{ timer: ReturnType<typeof setTimeout>; at: Point } | null>(null);
  const closing = useRef(false);

  const total = products.length;
  const index = Math.min(current, total - 1);
  const p = products[index];
  const firstBar = Math.floor(index / MAX_BARS) * MAX_BARS;
  const bars = Math.min(MAX_BARS, total - firstBar);

  function close() {
    if (closing.current) return;
    closing.current = true;
    if (cameFromSite()) router.back();
    else router.replace(gridHref);
  }

  function go(step: 1 | -1) {
    const to = index + step;
    if (to >= total) return close();
    if (to < 0) return;
    setIndex(to);
    setView(REST);
  }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      if (e.target instanceof HTMLInputElement) return; // moving the caret in the quantity box
      e.preventDefault();
      go(e.key === "ArrowRight" ? 1 : -1);
    } else if (e.key === "Tab") {
      const items = [...(dialog.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input") ?? [])];
      if (items.length === 0) return;
      const at = items.indexOf(document.activeElement as HTMLElement);
      const leaving = e.shiftKey ? at <= 0 : at === -1 || at === items.length - 1;
      if (leaving) {
        e.preventDefault();
        items[e.shiftKey ? items.length - 1 : 0].focus();
      }
    }
  });

  useEffect(() => {
    dialog.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden"; // the page behind must not scroll
    const handler = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", handler);
    return () => {
      root.style.overflow = overflow;
      window.removeEventListener("keydown", handler);
      if (pendingTap.current) clearTimeout(pendingTap.current.timer);
    };
  }, []);

  // Preload the next two photos.
  useEffect(() => {
    for (const next of products.slice(index + 1, index + 3)) {
      if (next.image) new Image().src = cldUrl(next.image, 1080);
    }
  }, [index, products]);

  /** Pointer position relative to the centre of the photo area. */
  function local(e: React.PointerEvent): Point {
    const r = photo.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  /** Keep the zoomed photo from being dragged out of the frame. */
  function bounded(v: View): View {
    const r = photo.current!.getBoundingClientRect();
    const mx = ((v.s - 1) * r.width) / 2;
    const my = ((v.s - 1) * r.height) / 2;
    return { s: v.s, x: Math.max(-mx, Math.min(mx, v.x)), y: Math.max(-my, Math.min(my, v.y)) };
  }

  /** (Re)start measuring from the fingers currently down. */
  function measure(pointers: Map<number, Point>, single: boolean) {
    const [a, b] = [...pointers.values()];
    gesture.current = {
      pointers,
      start: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a,
      dist: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
      view,
      single,
    };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const pointers = gesture.current?.pointers ?? new Map<number, Point>();
    if (pointers.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, local(e));
    measure(pointers, pointers.size === 1);
    setDrag({ x: 0, y: 0 });
    setTouching(true);
  }

  function onPointerMove(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g?.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, local(e));
    const [a, b] = [...g.pointers.values()];
    if (b) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = Math.max(1, Math.min(MAX_ZOOM, (g.view.s * Math.hypot(a.x - b.x, a.y - b.y)) / (g.dist || 1)));
      const k = s / g.view.s; // keeps the point under the fingers in place
      setView(bounded({ s, x: mid.x - (g.start.x - g.view.x) * k, y: mid.y - (g.start.y - g.view.y) * k }));
      return;
    }
    const dx = a.x - g.start.x;
    const dy = a.y - g.start.y;
    if (g.view.s > 1) {
      if (Math.hypot(dx, dy) > TAP_SLOP) g.single = false;
      setView(bounded({ s: g.view.s, x: g.view.x + dx, y: g.view.y + dy }));
    } else if (g.single) {
      setDrag(Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: Math.max(0, dy) });
    }
  }

  function onPointerEnd(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g?.pointers.has(e.pointerId)) return;
    const at = local(e);
    g.pointers.delete(e.pointerId);
    if (g.pointers.size > 0) return measure(g.pointers, false); // one finger of a pinch lifted: keep panning
    gesture.current = null;
    setTouching(false);
    setDrag({ x: 0, y: 0 });
    if (e.type === "pointercancel" || !g.single) {
      if (view.s < 1.05) setView(REST);
      return;
    }
    const dx = at.x - g.start.x;
    const dy = at.y - g.start.y;
    if (Math.hypot(dx, dy) <= TAP_SLOP) tap(at);
    else if (g.view.s > 1) return;
    else if (Math.abs(dx) > Math.abs(dy)) {
      if (Math.abs(dx) >= SWIPE_X) go(dx < 0 ? 1 : -1);
    } else if (dy >= SWIPE_DOWN) close();
  }

  const singleTap = useRef<(at: Point) => void>(() => {});
  useEffect(() => {
    // Runs after the double-tap delay, so it must see the latest index and zoom.
    singleTap.current = (at) => {
      if (view.s > 1) return;
      const width = photo.current?.clientWidth ?? 0;
      if (at.x > width * 0.1) go(1); // right 40%
      else if (at.x < -width * 0.1) go(-1); // left 40%
    };
  });

  function tap(at: Point) {
    const first = pendingTap.current;
    pendingTap.current = null;
    if (first) {
      clearTimeout(first.timer);
      if (Math.hypot(at.x - first.at.x, at.y - first.at.y) < 40) {
        const s = DOUBLE_TAP_ZOOM;
        setView(view.s > 1 ? REST : bounded({ s, x: at.x * (1 - s), y: at.y * (1 - s) }));
        return;
      }
      singleTap.current(first.at); // two quick taps in different places are two taps
    }
    const timer = setTimeout(() => {
      pendingTap.current = null;
      singleTap.current(at);
    }, DOUBLE_TAP_MS);
    pendingTap.current = { timer, at };
  }

  const navButton =
    "absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-brand-dark shadow outline-none hover:bg-white focus-visible:ring-4 focus-visible:ring-brand/40 aria-disabled:opacity-30";

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={`${categoryName} story`}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex justify-center overscroll-contain bg-[#17122b] outline-none"
    >
      <div className="flex h-dvh w-full max-w-[480px] flex-col overflow-hidden bg-gray-100">
        <div className="px-3 pt-[calc(0.625rem+env(safe-area-inset-top))]">
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: bars }, (_, i) => (
              <span
                key={i}
                className={`h-1 min-w-0 flex-1 rounded-full transition-colors motion-reduce:transition-none ${
                  firstBar + i <= index ? "bg-brand" : "bg-gray-300"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 py-1.5">
            <div className="min-w-0 flex-1">
              <div className="truncate font-heading font-semibold capitalize leading-tight text-brand-dark">
                {categoryName.toLowerCase()}
              </div>
              <div className="text-xs tabular-nums text-gray-600">{index + 1} of {total}</div>
            </div>
            {cart.lines.length > 0 && (
              <Link href="/cart" className="shrink-0 rounded-lg px-2 py-2 text-sm font-semibold text-brand hover:underline">
                View cart ({cart.lines.length})
              </Link>
            )}
            <button
              type="button"
              onClick={close}
              aria-label="Close story"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-dark outline-none hover:bg-black/5 focus-visible:ring-4 focus-visible:ring-brand/40"
            >
              <X className="h-6 w-6" aria-hidden />
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          <div
            ref={photo}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            className="absolute inset-0 cursor-pointer touch-none select-none overflow-hidden"
          >
            <div
              className={`h-full w-full ${touching ? "" : "transition-transform duration-200 motion-reduce:transition-none"}`}
              style={{ transform: `translate(${view.x + drag.x}px, ${view.y + drag.y}px) scale(${view.s})` }}
            >
              {p.image ? (
                <img
                  key={p.barcode}
                  src={cldUrl(p.image, 1080)}
                  alt={p.name}
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              ) : (
                <ProductImagePlaceholder />
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Previous product"
            aria-disabled={index === 0}
            className={`${navButton} left-2`}
          >
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label={index === total - 1 ? "Finish story" : "Next product"}
            className={`${navButton} right-2`}
          >
            <ChevronRight className="h-6 w-6" aria-hidden />
          </button>
        </div>

        <div className="rounded-t-3xl bg-white px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-4 shadow-[0_-4px_20px_rgba(61,44,110,0.12)]">
          <div aria-live="polite">
            <h1 className="line-clamp-2 min-h-[2.75rem] text-lg font-semibold leading-snug text-gray-900">{p.name}</h1>
            <div className="mt-1 flex items-end justify-between gap-3">
              <div className="min-w-0 text-sm text-gray-500">
                <div className="truncate font-mono text-xs text-gray-500">{p.barcode}</div>
                <div>{p.unit}</div>
                <div className="font-medium text-tn-teal">Stock: {p.available}</div>
              </div>
              <div className="shrink-0 font-heading text-2xl font-semibold text-brand-dark">{formatINR(p.price)}</div>
            </div>
          </div>
          <div className="mt-3 flex items-start gap-3">
            <ShareButton key={`share-${p.barcode}`} p={p} variant="button" className="shrink-0" />
            <div className="min-w-0 flex-1">
              <QtyStepper key={p.barcode} barcode={p.barcode} max={p.available} size="lg" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
