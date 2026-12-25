/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ToyBrick } from "lucide-react";
import { cldUrl } from "@/lib/images";
import type { PublicCategory } from "@/lib/catalog";

const RINGS = ["border-tn-orange", "border-tn-pink", "border-tn-teal", "border-brand", "border-tn-yellow"];

/** Home page row of round category bubbles; each opens the category's story. */
export default function StoryBubbles({ cats }: { cats: PublicCategory[] }) {
  if (cats.length === 0) return null;
  return (
    <section className="bg-white">
      <div className="mx-auto max-w-7xl px-4 pb-6 pt-8 md:pt-10">
        <h2 className="mb-3 text-2xl font-semibold text-brand-dark">Browse as stories</h2>
        <ul className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 pt-1">
          {cats.map((c, i) => (
            <li key={c.id} className="w-20 shrink-0 md:w-24">
              <Link
                href={`/stories/${c.slug}`}
                aria-label={`${c.name} story`}
                className="group block rounded-xl text-center outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
              >
                <span
                  className={`mx-auto flex aspect-square w-full items-center justify-center overflow-hidden rounded-full border-[3px] bg-white p-1 ${RINGS[i % RINGS.length]}`}
                >
                  {c.image ? (
                    <img
                      src={cldUrl(c.image, 400, c.imageGif)}
                      alt=""
                      loading="lazy"
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <ToyBrick className="h-8 w-8 text-brand/40" aria-hidden />
                  )}
                </span>
                <span className="mt-1.5 line-clamp-2 text-xs font-medium capitalize leading-tight text-gray-800 group-hover:text-brand">
                  {c.name.toLowerCase()}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
