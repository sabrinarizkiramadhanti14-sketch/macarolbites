import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import type { CropPreset } from '../types';

interface FoodImageProps {
  src?: string;
  alt: string;
  cropPreset?: CropPreset;
  className?: string;
  imgClassName?: string;
}

const CROP_STYLES: Record<CropPreset, string> = {
  default: 'object-center scale-100',
  tl: 'object-[22%_22%] scale-[1.85]',
  tr: 'object-[78%_22%] scale-[1.85]',
  bl: 'object-[22%_78%] scale-[1.85]',
  br: 'object-[78%_78%] scale-[1.85]',
  left: 'object-[16%_62%] scale-[1.95]',
  center: 'object-[50%_62%] scale-[1.95]',
  right: 'object-[84%_62%] scale-[1.95]',
};

export function FoodImage({
  src,
  alt,
  cropPreset = 'default',
  className = '',
  imgClassName = '',
}: FoodImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F5EFE6] text-[#6B1626]/70 select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <UtensilsCrossed className="w-7 h-7 mb-1.5 opacity-60" />
        <span className="text-[11px] font-medium px-3 text-center leading-tight line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#F5EFE6] ${className}`}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-transform duration-300 ${CROP_STYLES[cropPreset] || CROP_STYLES.default} ${imgClassName}`}
      />
    </div>
  );
}
