import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, products, productImages, categories } from "@/lib/db";
import { getPriceType } from "@/lib/auth";
import { priceFor, type PriceType } from "@/lib/pricing";
import { availableSql } from "@/lib/stock";
import { shownName } from "@/lib/productName";
import { pageCount } from "@/lib/paging";

/** Product as sent to the browser: ONE price to show, decided by the server. Keyed by barcode. */
export type PublicProduct = {
  barcode: string;
  code: string;
  name: string;
  unit: string;
  price: number;
  /** Always the RETAIL rate, for share captions: a retailer's share must not reveal wholesale. */
  shareRate: number;
  /** Units that can still be ordered (ERP stock minus reserved). */
  available: number;
  inStock: boolean;
  image: string | null;
  /** Primary image is a GIF → lists show its first frame (pg_1). */
  imageGif: boolean;
};

/** Same rules as cleanName() in lib/productName.ts, in SQL — used only for sorting by the shown name. */
// POSIX [[:space:]] instead of \s: no backslash escaping across the JS → SQL boundary.
const CLEAN_PREFIX_RE = "^(T[[:space:]]+[A-Za-z]{3}|BAH[[:space:]]+DBT|[A-Za-z])([[:space:]]+|$)";
export const shownNameSql = sql<string>`coalesce(
  nullif(btrim(${products.displayName}), ''),
  nullif(regexp_replace(btrim(${products.erpName}), ${CLEAN_PREFIX_RE}, ''), ''),
  btrim(${products.erpName})
)`;

export type PublicCategory = { id: number; name: string; slug: string; count: number; image: string | null; imageGif: boolean; bubbleImage: string | null; bubbleImageGif: boolean };

/*
 * Primary image of the first visible, in-stock product (by name) in the category that has an image.
 * Correlated subquery so all categories load in ONE query; explicit aliases avoid ambiguity with the
 * outer join on products.
 */
const categoryImage = sql<string | null>`(
  select pi.public_id from products p2
  join product_images pi on pi.barcode = p2.barcode
  where p2.category_id = "categories"."id" and p2.is_visible and p2.in_stock
  order by coalesce(p2.display_name, p2.erp_name), p2.barcode, pi.is_primary desc, pi.sort_order
  limit 1
)`;
const categoryImageGif = sql<boolean>`coalesce((
  select pi.format = 'gif' from products p2
  join product_images pi on pi.barcode = p2.barcode
  where p2.category_id = "categories"."id" and p2.is_visible and p2.in_stock
  order by coalesce(p2.display_name, p2.erp_name), p2.barcode, pi.is_primary desc, pi.sort_order
  limit 1
), false)`;

/** Story bubble photo: like categoryImage, but falls back to an out-of-stock product's photo. */
const bubbleImage = (field: "pi.public_id" | "pi.format = 'gif'") => sql.raw(`(
  select ${field} from products p2
  join product_images pi on pi.barcode = p2.barcode
  where p2.category_id = "categories"."id" and p2.is_visible
  order by p2.in_stock desc, coalesce(p2.display_name, p2.erp_name), p2.barcode, pi.is_primary desc, pi.sort_order
  limit 1
)`);

/** Visible product with available stock, in an active category (or uncategorised). */
const listable = and(
  eq(products.isVisible, true),
  sql`${availableSql} > 0`,
  or(isNull(products.categoryId), eq(categories.isActive, true))
)!;

const primaryImage = sql<string | null>`(
  select ${productImages.publicId} from ${productImages}
  where ${productImages.barcode} = ${products.barcode}
  order by ${productImages.isPrimary} desc, ${productImages.sortOrder} asc limit 1
)`;
const primaryImageGif = sql<boolean>`coalesce((
  select ${productImages.format} = 'gif' from ${productImages}
  where ${productImages.barcode} = ${products.barcode}
  order by ${productImages.isPrimary} desc, ${productImages.sortOrder} asc limit 1
), false)`;

type PublicRow = {
  product: PublicProduct;
  description: string | null;
  category: { name: string; slug: string } | null;
};

/**
 * The ONE query behind every product list the public site shows (home, catalogue, search,
 * product page, cart, checkout). It always returns `available` as a JS number and the
 * session's single price.
 */
async function queryPublicProducts(opts: {
  where?: SQL;
  orderBy?: SQL[];
  limit?: number;
  offset?: number;
}): Promise<PublicRow[]> {
  const pt = await getPriceType();
  let q = db
    .select({
      barcode: products.barcode,
      code: products.code,
      erpName: products.erpName,
      displayName: products.displayName,
      description: products.description,
      unit: products.unit,
      wholesalePrice: products.wholesalePrice,
      available: availableSql,
      image: primaryImage,
      imageGif: primaryImageGif,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(opts.where ? and(listable, opts.where) : listable)
    .orderBy(...(opts.orderBy ?? [asc(shownNameSql), asc(products.barcode)]))
    .$dynamic();
  if (opts.limit !== undefined) q = q.limit(opts.limit);
  if (opts.offset) q = q.offset(opts.offset);
  const rows = await q;
  return rows.map((r) => {
    const available = Number(r.available) || 0;
    return {
      product: {
        barcode: r.barcode,
        code: r.code,
        name: shownName(r.displayName, r.erpName),
        unit: r.unit,
        price: priceFor(r.wholesalePrice, pt),
        shareRate: priceFor(r.wholesalePrice, "retail"),
        available,
        inStock: available > 0,
        image: r.image,
        imageGif: !!r.imageGif,
      },
      description: r.description?.trim() || null,
      category: r.categoryName && r.categorySlug ? { name: r.categoryName, slug: r.categorySlug } : null,
    };
  });
}

/**
 * Search across the shown name, ERP name, code and barcode. The auto-cleaned name is a suffix of
 * the ERP name, so matching erp_name and display_name covers every shown name.
 */
export function productSearch(q: string): SQL {
  const like = `%${q}%`;
  return or(
    ilike(products.displayName, like),
    ilike(products.erpName, like),
    ilike(products.code, like),
    ilike(products.barcode, like)
  )!;
}

/** Active categories in their admin order: products page filter, home bubbles and tiles, stories. */
export async function getActiveCategories(): Promise<PublicCategory[]> {
  return db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      count: count(products.id),
      image: categoryImage,
      imageGif: categoryImageGif,
      bubbleImage: sql<string | null>`${bubbleImage("pi.public_id")}`,
      bubbleImageGif: sql<boolean>`coalesce(${bubbleImage("pi.format = 'gif'")}, false)`,
    })
    .from(categories)
    .leftJoin(
      products,
      and(eq(products.categoryId, categories.id), eq(products.isVisible, true), sql`${availableSql} > 0`)
    )
    .where(eq(categories.isActive, true))
    .groupBy(categories.id)
    .orderBy(asc(categories.sortOrder), asc(categories.id));
}

type ListOptions = { q?: string; categoryId?: number; page?: number };
const LIST_PAGE_SIZE = 24;

/** One catalogue page; a page past the end returns the last page (see `page` in the result). */
export async function listProducts(opts: ListOptions): Promise<{
  products: PublicProduct[];
  total: number;
  page: number;
  pageSize: number;
  priceType: PriceType;
}> {
  const pageSize = LIST_PAGE_SIZE;
  const page = Math.max(1, opts.page ?? 1);
  const conds: SQL[] = [];
  if (opts.q) conds.push(productSearch(opts.q));
  if (opts.categoryId) conds.push(eq(products.categoryId, opts.categoryId));
  const where = conds.length ? and(...conds) : undefined;

  const [[{ total }], rows, priceType] = await Promise.all([
    db
      .select({ total: count() })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .where(where ? and(listable, where) : listable),
    queryPublicProducts({ where, limit: pageSize, offset: (page - 1) * pageSize }),
    getPriceType(),
  ]);
  const pages = pageCount(total, pageSize);
  if (page > pages) return listProducts({ ...opts, page: pages });
  return { products: rows.map((r) => r.product), total, page, pageSize, priceType };
}

/** Every listed product (of one category, or all), newest first — the full-screen story view. */
export async function storyProducts(categoryId?: number): Promise<PublicProduct[]> {
  const rows = await queryPublicProducts({
    where: categoryId === undefined ? undefined : eq(products.categoryId, categoryId),
    orderBy: [sql`${products.lastReceived} desc nulls last`, asc(shownNameSql), asc(products.barcode)],
  });
  return rows.map((r) => r.product);
}

/** Number of products the public site lists (visible, available, active or no category). */
export async function countPublicProducts(): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(products)
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(listable);
  return Number(total) || 0;
}

/** A few products for the home page, newest arrivals with images first. */
export async function featuredProducts(limit = 8): Promise<PublicProduct[]> {
  const rows = await queryPublicProducts({
    orderBy: [sql`${primaryImage} is null`, sql`${products.lastReceived} desc nulls last`, asc(shownNameSql)],
    limit,
  });
  return rows.map((r) => r.product);
}

/**
 * "You may also like" for the cart: in-stock products from the cart items' categories (newest first),
 * topped up with newest arrivals; never anything already in the cart.
 */
export async function recommendedProducts(cartBarcodes: string[], limit = 6): Promise<PublicProduct[]> {
  const exclude = [...new Set(cartBarcodes)];
  const notInCart = exclude.length ? notInArray(products.barcode, exclude) : undefined;
  const newest = [sql`${primaryImage} is null`, sql`${products.lastReceived} desc nulls last`, asc(shownNameSql)];

  const cats = exclude.length
    ? (
        await db
          .selectDistinct({ id: products.categoryId })
          .from(products)
          .where(and(inArray(products.barcode, exclude), isNotNull(products.categoryId)))
      ).map((r) => r.id!)
    : [];

  const picked = cats.length
    ? (await queryPublicProducts({ where: and(inArray(products.categoryId, cats), notInCart), orderBy: newest, limit })).map((r) => r.product)
    : [];
  if (picked.length < limit) {
    const skip = [...exclude, ...picked.map((p) => p.barcode)];
    const more = await queryPublicProducts({
      where: skip.length ? notInArray(products.barcode, skip) : undefined,
      orderBy: newest,
      limit: limit - picked.length,
    });
    picked.push(...more.map((r) => r.product));
  }
  return picked;
}

export async function getProductsByBarcodes(barcodes: string[]): Promise<PublicProduct[]> {
  if (barcodes.length === 0) return [];
  const rows = await queryPublicProducts({ where: inArray(products.barcode, barcodes) });
  return rows.map((r) => r.product);
}

export async function getProduct(barcode: string) {
  const [[r], priceType] = await Promise.all([
    queryPublicProducts({ where: eq(products.barcode, barcode), limit: 1 }),
    getPriceType(),
  ]);
  if (!r) return null;
  const images = await db
    .select({ publicId: productImages.publicId })
    .from(productImages)
    .where(eq(productImages.barcode, barcode))
    .orderBy(desc(productImages.isPrimary), asc(productImages.sortOrder));
  return {
    product: r.product,
    description: r.description,
    images: images.map((i) => i.publicId),
    category: r.category,
    priceType,
  };
}
