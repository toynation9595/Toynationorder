/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cldUrl } from "@/lib/images";
import type { PublicCategory, PublicProduct } from "@/lib/catalog";

const RINGS = ["border-tn-orange", "border-tn-pink", "border-tn-teal", "border-brand", "border-tn-yellow"];
const ARROW =
  "absolute top-10 z-10 hidden h-10 w-10 items-center justify-center rounded-full bg-white text-brand shadow-[0_2px_12px_rgba(61,44,110,0.25)] outline-none hover:bg-brand-light focus-visible:ring-4 focus-visible:ring-brand/30 md:flex";

/**
 * Home page row of round bubbles: "All" (every product, with the newest arrival's photo), then one per
 * active category (same list as the products page filter).
 * In-stock categories open their story; the others have a grey ring and open the category grid.
 */
export default function StoryBubbles({ cats, newest }: { cats: PublicCategory[]; newest: PublicProduct | null }) {
  const row = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    const resize = new ResizeObserver(update); // also reports once on observe
    resize.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      resize.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [cats.length]);

  if (cats.length === 0) return null;

  const bubbles = [
    ...(newest
      ? [{ key: "all", name: "All", label: "All products story", href: "/stories/all", ring: "border-brand-dark", image: newest.image, gif: newest.imageGif }]
      : []),
    ...cats.map((c, i) => {
      const story = c.count > 0;
      return {
        key: String(c.id),
        name: c.name,
        label: story ? `${c.name} story` : c.name,
        href: story ? `/stories/${c.slug}` : `/products?category=${c.slug}`,
        ring: story ? RINGS[i % RINGS.length] : "border-gray-300",
        image: c.bubbleImage,
        gif: c.bubbleImageGif,
      };
    }),
  ];

  function scroll(dir: 1 | -1) {
    const el = row.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <section className="bg-white">
      <div className="mx-auto max-w-7xl px-4 pb-6 pt-8 md:pt-10">
        <h2 className="mb-3 text-2xl font-semibold text-brand-dark">Browse as stories</h2>
        <div className="relative -mx-4">
          <ul
            ref={row}
            className="flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {bubbles.map((b) => (
              <li key={b.key} className="w-20 shrink-0 snap-start md:w-24">
                <Link
                  href={b.href}
                  aria-label={b.label}
                  className="group block rounded-xl text-center outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
                >
                  <span
                    className={`mx-auto flex aspect-square w-full items-center justify-center overflow-hidden rounded-full border-[3px] bg-white p-1 ${b.ring}`}
                  >
                    {b.image ? (
                      <img
                        src={cldUrl(b.image, 400, b.gif)}
                        alt=""
                        loading="lazy"
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center rounded-full bg-brand-light font-heading text-3xl font-semibold uppercase text-brand">
                        {b.name.trim().charAt(0)}
                      </span>
                    )}
                  </span>
                  <span className="mt-1.5 line-clamp-2 break-words text-xs font-medium capitalize leading-tight text-gray-800 group-hover:text-brand">
                    {b.name.toLowerCase()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {more.right && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-white to-transparent md:hidden"
            />
          )}
          {more.left && (
            <button type="button" onClick={() => scroll(-1)} aria-label="Previous categories" className={`${ARROW} left-1`}>
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
          )}
          {more.right && (
            <button type="button" onClick={() => scroll(1)} aria-label="More categories" className={`${ARROW} right-1`}>
              <ChevronRight className="h-6 w-6" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
