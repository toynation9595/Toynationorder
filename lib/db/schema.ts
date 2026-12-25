import {
  pgTable,
  pgSequence,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  numeric,
  date,
  jsonb,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const orderNoSeq = pgSequence("order_no_seq", { startWith: 1001 });

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  mobile: text("mobile").notNull().unique(),
  name: text("name").notNull(),
  shopName: text("shop_name").notNull().default(""),
  city: text("city").notNull().default(""),
  pinHash: text("pin_hash").notNull(),
  role: text("role", { enum: ["owner", "retailer", "employee"] }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }), // retailers only; written at most once per 5 min
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    barcode: text("barcode").notNull().unique(),
    code: text("code").notNull(),
    erpName: text("erp_name").notNull(), // from the ERP import
    displayName: text("display_name"), // owner override; import never touches it
    description: text("description"), // owner-written; import never touches it
    unit: text("unit").notNull().default(""),
    wholesalePrice: numeric("wholesale_price", { precision: 10, scale: 2 }).notNull(), // ERP Sales Price
    stockQty: numeric("stock_qty", { precision: 12, scale: 3 }).notNull().default("0"),
    inStock: boolean("in_stock").notNull().default(false),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    isVisible: boolean("is_visible").notNull().default(true),
    lastReceived: date("last_received"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("products_category_idx").on(t.categoryId), index("products_code_idx").on(t.code)]
);

export const productImages = pgTable(
  "product_images",
  {
    id: serial("id").primaryKey(),
    barcode: text("barcode")
      .notNull()
      .references(() => products.barcode, { onDelete: "cascade", onUpdate: "cascade" }),
    publicId: text("public_id").notNull(),
    format: text("format"), // from the upload widget, e.g. "gif" (null for images uploaded before GIF support)
    isPrimary: boolean("is_primary").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("product_images_barcode_idx").on(t.barcode)]
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNo: integer("order_no")
      .notNull()
      .unique()
      .default(sql`nextval('order_no_seq')`),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    customerName: text("customer_name").notNull(),
    shopName: text("shop_name"), // optional for guests; NULL when not given
    mobile: text("mobile").notNull(),
    city: text("city").notNull().default(""),
    priceType: text("price_type", { enum: ["retail", "wholesale"] }).notNull(),
    status: text("status", {
      enum: ["new", "packing", "packed", "dispatched", "cancelled"],
    })
      .notNull()
      .default("new"),
    total: numeric("total", { precision: 12, scale: 3 }).notNull(), // items subtotal + packing_charge
    packingCharge: numeric("packing_charge", { precision: 12, scale: 3 }).notNull().default("0"), // wholesale: 1%
    notes: text("notes"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }), // legacy: no confirmation step any more
    packedBy: integer("packed_by").references(() => users.id, { onDelete: "set null" }),
    packingStartedAt: timestamp("packing_started_at", { withTimezone: true }),
    packedAt: timestamp("packed_at", { withTimezone: true }),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("orders_user_idx").on(t.userId), index("orders_mobile_idx").on(t.mobile)]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productCode: text("product_code").notNull(),
    barcode: text("barcode"), // null only for orders placed before the barcode switch
    productName: text("product_name").notNull(),
    unit: text("unit").notNull().default(""),
    qty: integer("qty").notNull(),
    rate: numeric("rate", { precision: 12, scale: 3 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 3 }).notNull(),
    packed: boolean("packed").notNull().default(false), // row done in the packing checklist (ticked or short)
    packedQty: integer("packed_qty"), // set for short rows while packing; = qty for ticked rows once packed
  },
  (t) => [index("order_items_order_idx").on(t.orderId), index("order_items_barcode_idx").on(t.barcode)]
);

/** Server-side cart for logged-in retailers (guests keep theirs in localStorage). */
export const cartItems = pgTable(
  "cart_items",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    barcode: text("barcode")
      .notNull()
      .references(() => products.barcode, { onDelete: "cascade", onUpdate: "cascade" }),
    qty: integer("qty").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.barcode] })] // unique (user_id, barcode)
);

export type ActivityType = "login" | "login_failed" | "visit" | "search" | "product_view" | "cart_add" | "order_placed";

/** Retailer activity (lib/activity.ts writes, lib/activity-report.ts reads). Kept 90 days. No IP addresses. */
export const activityEvents = pgTable(
  "activity_events",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }), // null: login_failed for an unknown mobile
    type: text("type").$type<ActivityType>().notNull(),
    data: jsonb("data").$type<Record<string, string | number>>().notNull().default({}),
    device: text("device").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("activity_events_user_idx").on(t.userId, t.createdAt),
    index("activity_events_type_idx").on(t.type, t.createdAt),
  ]
);

/** Key/value app settings, e.g. last_import_at (ISO timestamp of the last successful ERP import). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Home page hero slider. Live when is_active and today (Asia/Kolkata) is within starts_at..ends_at (nulls = open). */
export const banners = pgTable("banners", {
  id: serial("id").primaryKey(),
  imagePublicId: text("image_public_id").notNull(), // Cloudinary, folder toy-nation/banners
  fitMode: text("fit_mode", { enum: ["fit", "crop"] }).notNull().default("fit"), // fit: whole photo over a blurred copy
  // Crop mode: owner-chosen 12:7 crop in original-image pixels (null → c_fill,g_auto)
  cropX: integer("crop_x"),
  cropY: integer("crop_y"),
  cropW: integer("crop_w"),
  cropH: integer("crop_h"),
  label: text("label"),
  title: text("title").notNull(),
  linkText: text("link_text").notNull().default(""),
  linkType: text("link_type", { enum: ["category", "product", "search"] }).notNull(),
  linkValue: text("link_value").notNull(), // category slug / barcode / search text
  color: text("color", { enum: ["orange", "pink", "teal", "purple", "amber"] }).notNull().default("purple"),
  startsAt: date("starts_at"),
  endsAt: date("ends_at"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export { ORDER_STATUSES, type OrderStatus } from "../order-statuses";
