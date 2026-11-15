"use client";

import { useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { bannerOriginalUrl, hasCrop, type BannerCrop } from "@/lib/banner-presets";

type Props = {
  publicId: string;
  crop: BannerCrop;
  onApply: (c: BannerCrop) => void;
  onClose: () => void;
};

/** Re-crop the original Cloudinary image at 12:7; coordinates are in original-image pixels. */
export default function CropDialog({ publicId, crop, onApply, onClose }: Props) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-3 text-lg font-semibold text-brand-dark">Adjust crop</h2>
        <div className="relative h-[55vh] max-h-[420px] overflow-hidden rounded-xl bg-gray-900">
          <Cropper
            image={bannerOriginalUrl(publicId)}
            crop={pos}
            zoom={zoom}
            aspect={12 / 7}
            onCropChange={setPos}
            onZoomChange={setZoom}
            onCropComplete={(_, px) => setArea(px)}
            initialCroppedAreaPixels={
              hasCrop(crop) ? { x: crop.cropX, y: crop.cropY, width: crop.cropW, height: crop.cropH } : undefined
            }
          />
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm text-gray-700">
          Zoom
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-brand"
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-outline">Cancel</button>
          <button
            type="button"
            disabled={!area}
            onClick={() => {
              if (!area) return;
              onApply({
                cropX: Math.max(0, Math.round(area.x)),
                cropY: Math.max(0, Math.round(area.y)),
                cropW: Math.max(1, Math.round(area.width)),
                cropH: Math.max(1, Math.round(area.height)),
              });
            }}
            className="btn-primary"
          >
            Apply crop
          </button>
        </div>
      </div>
    </div>
  );
}
