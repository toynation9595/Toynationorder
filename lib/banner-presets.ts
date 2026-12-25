/** Banner constants and helpers shared by the admin form, the admin list and the public slider. */

export const BANNER_FOLDER = "toy-nation/banners";
export const BANNER_TITLE_MAX = 40;

export const BANNER_COLORS = ["orange", "pink", "teal", "purple", "amber"] as const;
export type BannerColor = (typeof BANNER_COLORS)[number];

/** Label text colour + swatch per preset. */
export const COLOR_CLASSES: Record<BannerColor, { text: string; swatch: string }> = {
  orange: { text: "text-tn-orange", swatch: "bg-tn-orange" },
  pink: { text: "text-tn-pink", swatch: "bg-tn-pink" },
  teal: { text: "text-tn-teal", swatch: "bg-tn-teal" },
  purple: { text: "text-brand", swatch: "bg-brand" },
  amber: { text: "text-amber-600", swatch: "bg-amber-500" },
};

export const LINK_TYPES = ["category", "product", "search"] as const;
export type BannerLinkType = (typeof LINK_TYPES)[number];

export function bannerHref(type: BannerLinkType, value: string): string {
  if (type === "category") return `/products?category=${encodeURIComponent(value)}`;
  if (type === "product") return `/products/${encodeURIComponent(value)}`;
  return `/products?q=${encodeURIComponent(value)}`;
}

export const FIT_MODES = ["fit", "crop"] as const;
export type BannerFitMode = (typeof FIT_MODES)[number];

export type BannerCrop = { cropX: number | null; cropY: number | null; cropW: number | null; cropH: number | null };

const CLD_BASE = () => `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload`;

export function hasCrop(c?: BannerCrop | null): c is { cropX: number; cropY: number; cropW: number; cropH: number } {
  return !!c && c.cropX !== null && c.cropY !== null && !!c.cropW && !!c.cropH;
}

/**
 * 12:7 banner photo.
 * fit: the whole photo, centred over a blurred copy of itself. (Cloudinary's b_blurred padding is
 * video-only, hence the layer; pg_1 keeps GIFs to one still frame, animated they are several MB.)
 * crop: the owner's crop when set, else smart crop (g_auto).
 */
export function bannerImageUrl(publicId: string, crop: BannerCrop & { fitMode: BannerFitMode }): string {
  if (crop.fitMode === "fit") {
    const layer = publicId.replaceAll("/", ":");
    return `${CLD_BASE()}/pg_1,c_fill,w_800,h_467/e_blur:1000/e_brightness:15/l_${layer}/pg_1,c_fit,w_800,h_467/fl_layer_apply,g_center/f_auto,q_auto/${publicId}`;
  }
  const t = hasCrop(crop)
    ? `c_crop,x_${crop.cropX},y_${crop.cropY},w_${crop.cropW},h_${crop.cropH}/c_fill,ar_12:7,w_800,f_auto,q_auto`
    : "c_fill,g_auto,ar_12:7,f_auto,q_auto,w_800";
  return `${CLD_BASE()}/${t}/${publicId}`;
}

/** Original, uncropped image (same pixel space as the crop coordinates) for the "Adjust crop" step. */
export function bannerOriginalUrl(publicId: string): string {
  return `${CLD_BASE()}/f_auto,q_auto/${publicId}`;
}

/** Today as YYYY-MM-DD in Asia/Kolkata. */
export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export type BannerStatus = "Live" | "Scheduled" | "Off" | "Expired";

export function bannerStatus(b: { isActive: boolean; startsAt: string | null; endsAt: string | null }, today = todayIST()): BannerStatus {
  if (!b.isActive) return "Off";
  if (b.endsAt && b.endsAt < today) return "Expired";
  if (b.startsAt && b.startsAt > today) return "Scheduled";
  return "Live";
}

/** "1,200+" for 1,234 products; exact number below 100. */
export function productCountLabel(n: number): string {
  if (n < 100) return String(n);
  return `${(Math.floor(n / 100) * 100).toLocaleString("en-IN")}+`;
}
