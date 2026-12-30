import { useEffect, useState } from 'react';
import { Heart, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { formatRupiah, type Product } from '../types';
import { FoodImage } from './FoodImage';

interface ProductDetailModalProps {
  product: Product | null;
  wishlisted: boolean;
  onClose: () => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: Product, variantId: string | null, quantity: number) => Promise<void>;
  onBuyNow: (product: Product, variantId: string | null, quantity: number) => void;
}

export function ProductDetailModal({
  product,
  wishlisted,
  onClose,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
}: ProductDetailModalProps) {
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setActiveImgIdx(0);
    setQty(1);
    if (product?.variants && product.variants.length > 0) {
      const firstActive = product.variants.find((v) => v.isActive);
      setSelectedVariantId(firstActive ? firstActive.id : null);
    } else {
      setSelectedVariantId(null);
    }
  }, [product]);

  if (!product) return null;

  const images = product.images.length > 0 ? product.images : [];
  const activeImg = images[activeImgIdx] || images[0];
  const activeVariants = product.variants.filter((v) => v.isActive);
  const selectedVariant = activeVariants.find((v) => v.id === selectedVariantId);
  const unitPrice = Math.max(0, product.price + (selectedVariant?.priceDelta ?? 0));
  const availableStock = selectedVariant ? selectedVariant.stock : product.stock;

  const handleAdd = async () => {
    setSubmitting(true);
    try {
      await onAddToCart(product, selectedVariantId, qty);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white md:rounded-xl rounded-t-2xl border border-[#E6DBD0] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Gallery Side */}
        <div className="md:w-1/2 bg-[#F5EFE6] flex flex-col">
          <div className="relative aspect-[4/3] w-full">
            <FoodImage
              src={activeImg?.url}
              alt={activeImg?.altText || product.name}
              cropPreset={activeImg?.cropPreset || 'default'}
              className="w-full h-full"
            />
            <button
              type="button"
              onClick={onClose}
              className="md:hidden absolute top-3 right-3 p-2 rounded-full bg-white/90 text-[#2A1F1D] shadow-sm"
              aria-label="Tutup detail produk"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {images.length > 1 && (
            <div className="flex items-center gap-2 p-3 overflow-x-auto no-scrollbar bg-[#FCFBF9] border-t border-[#E6DBD0]">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImgIdx(idx)}
                  className={`w-16 h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-all ${
                    idx === activeImgIdx ? 'border-[#6B1626]' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <FoodImage
                    src={img.url}
                    alt={img.altText || product.name}
                    cropPreset={img.cropPreset || 'default'}
                    className="w-full h-full"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Contiguous Purchase Module */}
        <div className="md:w-1/2 p-5 md:p-7 flex flex-col justify-between overflow-y-auto">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#6C5D56] tracking-wide">
                  {product.categoryName || 'Menu MacarolbitesKU'}
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#2A1F1D] mt-1 leading-tight">
                  {product.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="hidden md:flex p-2 rounded-lg text-[#6C5D56] hover:bg-[#F5EFE6] transition-colors shrink-0"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-bold text-[#6B1626] tabular-nums">
                {formatRupiah(unitPrice)}
              </span>
              <span className="text-xs text-[#6C5D56] tabular-nums">
                {availableStock > 0 ? `Stok tersedia: ${availableStock}` : 'Stok habis'}
              </span>
            </div>

            <div className="border-t border-[#E6DBD0] pt-4">
              <p className="text-xs font-semibold text-[#2A1F1D] mb-1.5">Deskripsi</p>
              <p className="text-sm text-[#6C5D56] leading-relaxed whitespace-pre-line">
                {product.description || 'Belum ada deskripsi tambahan dari Admin.'}
              </p>
            </div>

            {activeVariants.length > 0 && (
              <div className="border-t border-[#E6DBD0] pt-4">
                <p className="text-xs font-semibold text-[#2A1F1D] mb-2">Pilih Variasi</p>
                <div className="flex flex-wrap gap-2">
                  {activeVariants.map((variant) => {
                    const active = variant.id === selectedVariantId;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={variant.stock <= 0}
                        onClick={() => {
                          setSelectedVariantId(variant.id);
                          setQty(1);
                        }}
                        className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                          active
                            ? 'bg-[#6B1626] border-[#6B1626] text-white'
                            : 'bg-white border-[#E6DBD0] text-[#2A1F1D] hover:border-[#6B1626]'
                        }`}
                      >
                        {variant.name}
                        {variant.priceDelta !== 0 &&
                          ` (${variant.priceDelta > 0 ? '+' : ''}${formatRupiah(variant.priceDelta)})`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#E6DBD0] pt-4">
              <span className="text-xs font-semibold text-[#2A1F1D]">Jumlah</span>
              <div className="flex items-center gap-3">
                <div className="flex items-center border border-[#E6DBD0] rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="p-2 text-[#2A1F1D] hover:bg-[#F5EFE6] transition-colors"
                    aria-label="Kurangi jumlah"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-sm font-semibold tabular-nums">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(Math.max(1, availableStock), q + 1))}
                    className="p-2 text-[#2A1F1D] hover:bg-[#F5EFE6] transition-colors"
                    aria-label="Tambah jumlah"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  className={`p-2.5 rounded-lg border transition-colors ${
                    wishlisted
                      ? 'border-[#6B1626] bg-[#F7ECED] text-[#6B1626]'
                      : 'border-[#E6DBD0] text-[#6C5D56] hover:text-[#6B1626]'
                  }`}
                  aria-label={wishlisted ? 'Hapus dari wishlist' : 'Simpan ke wishlist'}
                >
                  <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          </div>

          <div className="pt-5 mt-5 border-t border-[#E6DBD0] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#6C5D56]">
              <span>Subtotal</span>
              <span className="text-sm font-semibold text-[#2A1F1D] tabular-nums">
                {formatRupiah(unitPrice * qty)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={availableStock <= 0 || submitting}
                onClick={handleAdd}
                className="py-3 px-4 rounded-lg border border-[#6B1626] text-[#6B1626] hover:bg-[#F7ECED] text-sm font-semibold transition-colors disabled:opacity-45 flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4" />
                Keranjang
              </button>
              <button
                type="button"
                disabled={availableStock <= 0 || submitting}
                onClick={() => {
                  onBuyNow(product, selectedVariantId, qty);
                  onClose();
                }}
                className="py-3 px-4 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors disabled:opacity-45 whitespace-nowrap"
              >
                Beli Sekarang
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
