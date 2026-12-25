"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db, banners, productImages, products } from "@/lib/db";
import { requireOwner } from "@/lib/auth";
import { destroyImage } from "@/lib/cloudinary";
import { shownName } from "@/lib/productName";
import {
  BANNER_COLORS,
  BANNER_FOLDER,
  BANNER_TITLE_MAX,
  FIT_MODES,
  LINK_TYPES,
  type BannerColor,
  type BannerFitMode,
  type BannerLinkType,
} from "@/lib/banner-presets";

function done() {
  revalidatePath("/admin/banners");
  revalidatePath("/");
}

/**
 * Deletes a banner photo from Cloudinary only when it was uploaded for banners and no banner uses it
 * any more. Product photos shown on a banner live in another folder and are never deleted here.
 */
async function dropPhoto(publicId: string) {
  if (!publicId.startsWith(`${BANNER_FOLDER}/`)) return;
  const [used] = await db.select({ id: banners.id }).from(banners).where(eq(banners.imagePublicId, publicId));
  if (!used) await destroyImage(publicId).catch(() => {});
}

export type BannerInput = {
  imagePublicId: string;
  fitMode: BannerFitMode;
  cropX: number | null;
  cropY: number | null;
  cropW: number | null;
  cropH: number | null;
  label: string;
  title: string;
  linkText: string;
  linkType: BannerLinkType;
  linkValue: string;
  color: BannerColor;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function clean(input: BannerInput) {
  const title = input.title.trim();
  const linkValue = input.linkValue.trim();
  const startsAt = DATE_RE.test(input.startsAt) ? input.startsAt : null;
  const endsAt = DATE_RE.test(input.endsAt) ? input.endsAt : null;
  if (!input.imagePublicId) return { error: "Please upload a photo." };
  if (!FIT_MODES.includes(input.fitMode)) return { error: "Choose Fit or Crop." };
  if (!title) return { error: "Title is required." };
  if (title.length > BANNER_TITLE_MAX) return { error: `Title can be at most ${BANNER_TITLE_MAX} characters.` };
  if (!LINK_TYPES.includes(input.linkType)) return { error: "Choose a link type." };
  if (!linkValue) return { error: "Choose where the banner links to." };
  if (!BANNER_COLORS.includes(input.color)) return { error: "Choose a colour." };
  if (startsAt && endsAt && endsAt < startsAt) return { error: "“Show until” must be on or after “Show from”." };
  // Crop: all four non-negative integers (w/h > 0), else none (smart crop).
  const nums = [input.cropX, input.cropY, input.cropW, input.cropH];
  const okCrop = nums.every((n) => Number.isInteger(n) && (n as number) >= 0) && input.cropW! > 0 && input.cropH! > 0;
  return {
    values: {
      imagePublicId: input.imagePublicId,
      fitMode: input.fitMode,
      cropX: okCrop ? input.cropX : null,
      cropY: okCrop ? input.cropY : null,
      cropW: okCrop ? input.cropW : null,
      cropH: okCrop ? input.cropH : null,
      label: input.label.trim() || null,
      title,
      linkText: input.linkText.trim(),
      linkType: input.linkType,
      linkValue,
      color: input.color,
      startsAt,
      endsAt,
      isActive: !!input.isActive,
    },
  };
}

/** Create (id null) or update a banner. A replaced photo is removed from Cloudinary. */
export async function saveBanner(id: number | null, input: BannerInput): Promise<{ error?: string }> {
  await requireOwner();
  const r = clean(input);
  if (!r.values) return { error: r.error };
  if (!r.values.imagePublicId.startsWith(`${BANNER_FOLDER}/`)) {
    // Not a banner upload: must be this banner's current photo or an existing product photo.
    const [[photo], [current]] = await Promise.all([
      db.select({ id: productImages.id }).from(productImages).where(eq(productImages.publicId, r.values.imagePublicId)).limit(1),
      db.select({ id: banners.id }).from(banners).where(eq(banners.imagePublicId, r.values.imagePublicId)).limit(1),
    ]);
    if (!photo && !current) return { error: "Please upload a photo." };
  }
  if (id) {
    const [old] = await db.select({ img: banners.imagePublicId }).from(banners).where(eq(banners.id, id));
    if (!old) return { error: "Banner not found." };
    await db.update(banners).set({ ...r.values, updatedAt: new Date() }).where(eq(banners.id, id));
    if (old.img !== r.values.imagePublicId) await dropPhoto(old.img);
  } else {
    const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${banners.sortOrder}), 0)` }).from(banners);
    await db.insert(banners).values({ ...r.values, sortOrder: Number(max) + 1 });
  }
  done();
  redirect("/admin/banners");
}

/** Removes an uploaded photo the form did not save (replaced or abandoned in the form). */
export async function discardUpload(publicId: string) {
  await requireOwner();
  await dropPhoto(publicId);
}

export async function deleteBanner(form: FormData) {
  await requireOwner();
  const id = Number(form.get("id"));
  const [b] = await db.select({ img: banners.imagePublicId }).from(banners).where(eq(banners.id, id));
  if (!b) return;
  await db.delete(banners).where(eq(banners.id, id));
  await dropPhoto(b.img);
  done();
}

export async function toggleBanner(form: FormData) {
  await requireOwner();
  const id = Number(form.get("id"));
  await db
    .update(banners)
    .set({ isActive: sql`not ${banners.isActive}`, updatedAt: new Date() })
    .where(eq(banners.id, id));
  done();
}

export async function moveBanner(form: FormData) {
  await requireOwner();
  const id = Number(form.get("id"));
  const dir = form.get("dir") === "up" ? -1 : 1;
  const list = await db.select({ id: banners.id }).from(banners).orderBy(asc(banners.sortOrder), asc(banners.id));
  const i = list.findIndex((b) => b.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.transaction(async (tx) => {
    for (let k = 0; k < list.length; k++) {
      await tx.update(banners).set({ sortOrder: k + 1 }).where(eq(banners.id, list[k].id));
    }
  });
  done();
}

/** Barcode lookup for the "Product" link type. */
export async function lookupProduct(barcode: string): Promise<{ name: string } | null> {
  await requireOwner();
  const code = barcode.trim();
  if (!code) return null;
  const [p] = await db
    .select({ displayName: products.displayName, erpName: products.erpName })
    .from(products)
    .where(eq(products.barcode, code));
  return p ? { name: shownName(p.displayName, p.erpName) } : null;
}

/** "Use product photo": the product's primary image, referenced by the same public_id (no re-upload). */
export async function productPhoto(barcode: string): Promise<{ publicId?: string; error?: string }> {
  await requireOwner();
  const code = barcode.trim();
  const [p] = await db.select({ id: products.id }).from(products).where(eq(products.barcode, code));
  if (!p) return { error: "No product with this barcode." };
  const [img] = await db
    .select({ publicId: productImages.publicId })
    .from(productImages)
    .where(eq(productImages.barcode, code))
    .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder))
    .limit(1);
  return img ? { publicId: img.publicId } : { error: "This product has no photo yet." };
}
