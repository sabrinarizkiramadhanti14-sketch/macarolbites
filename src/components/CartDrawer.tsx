import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatRupiah, type CartState } from '../types';
import { FoodImage } from './FoodImage';

interface CartDrawerProps {
  open: boolean;
  cart: CartState;
  isAuthenticated: boolean;
  onClose: () => void;
  onUpdateQty: (itemId: string, quantity: number) => void;
  onRemove: (itemId: string) => void;
  onCheckout: () => void;
  onRequireLogin: () => void;
}

export function CartDrawer({
  open,
  cart,
  isAuthenticated,
  onClose,
  onUpdateQty,
  onRemove,
  onCheckout,
  onRequireLogin,
}: CartDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang belanja"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white h-full flex flex-col border-l border-[#E6DBD0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6DBD0] bg-[#FCFBF9]">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#6B1626]" />
            <h2 className="font-display text-lg font-semibold text-[#2A1F1D]">
              Keranjang ({cart.totalCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#6C5D56] hover:bg-[#F5EFE6] transition-colors"
            aria-label="Tutup keranjang"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {!isAuthenticated ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <ShoppingBag className="w-10 h-10 text-[#6B1626]/35 mb-3" />
              <p className="text-sm font-semibold text-[#2A1F1D]">
                Masuk untuk menyimpan keranjang Anda
              </p>
              <p className="text-xs text-[#6C5D56] mt-1 mb-5">
                Keranjang belanja akan tersimpan permanen di akun Anda.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireLogin();
                }}
                className="px-5 py-2.5 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors"
              >
                Masuk / Daftar
              </button>
            </div>
          ) : cart.items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <ShoppingBag className="w-10 h-10 text-[#6B1626]/30 mb-3" />
              <p className="text-sm font-semibold text-[#2A1F1D]">Keranjang masih kosong</p>
              <p className="text-xs text-[#6C5D56] mt-1">
                Pilih menu Risol Macalognese, Add-Ons, atau Dessert favorit Anda.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E6DBD0]">
              {cart.items.map((item) => (
                <div key={item.id} className="py-4 first:pt-0 flex gap-3.5">
                  <FoodImage
                    src={item.imageUrl}
                    alt={item.productName}
                    cropPreset={item.cropPreset}
                    className="w-20 h-20 rounded-lg shrink-0 border border-[#E6DBD0]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#2A1F1D] truncate">
                          {item.productName}
                        </p>
                        {item.variantName && (
                          <p className="text-xs text-[#6C5D56] mt-0.5">{item.variantName}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        className="p-1 text-[#6C5D56] hover:text-[#8C1D2C] shrink-0"
                        aria-label={`Hapus ${item.productName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-sm font-semibold text-[#6B1626] tabular-nums mt-1">
                      {formatRupiah(item.unitPrice)}
                    </p>
                    <div className="flex items-center justify-between mt-2.5">
                      <div className="flex items-center border border-[#E6DBD0] rounded-md overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            item.quantity > 1
                              ? onUpdateQty(item.id, item.quantity - 1)
                              : onRemove(item.id)
                          }
                          className="p-1.5 hover:bg-[#F5EFE6] text-[#2A1F1D]"
                          aria-label="Kurangi"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-8 text-center text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= item.maxStock}
                          onClick={() => onUpdateQty(item.id, item.quantity + 1)}
                          className="p-1.5 hover:bg-[#F5EFE6] text-[#2A1F1D] disabled:opacity-40"
                          aria-label="Tambah"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-xs font-medium text-[#6C5D56] tabular-nums">
                        {formatRupiah(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {isAuthenticated && cart.items.length > 0 && (
          <div className="p-5 border-t border-[#E6DBD0] bg-[#FCFBF9] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#6C5D56]">Subtotal Produk</span>
              <span className="text-base font-bold text-[#2A1F1D] tabular-nums">
                {formatRupiah(cart.subtotal)}
              </span>
            </div>
            <p className="text-[11px] text-[#6C5D56]">
              Ongkos kirim dihitung otomatis pada halaman Checkout.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCheckout();
              }}
              className="w-full py-3 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors"
            >
              Lanjut ke Checkout
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
