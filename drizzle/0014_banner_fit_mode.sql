ALTER TABLE "banners" ADD COLUMN "fit_mode" text DEFAULT 'fit' NOT NULL;--> statement-breakpoint
UPDATE "banners" SET "fit_mode" = 'crop' WHERE "crop_x" IS NOT NULL AND "crop_y" IS NOT NULL AND "crop_w" IS NOT NULL AND "crop_h" IS NOT NULL;
