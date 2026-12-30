import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Loader2,
  Package,
  QrCode,
  Upload,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import {
  formatDateId,
  formatRupiah,
  getStatusColorClass,
  ORDER_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  type BankAccount,
  type Order,
} from '../types';
import { FoodImage } from './FoodImage';

interface OrderDetailViewProps {
  orderId: string;
  bankAccount: BankAccount;
  onBack: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const PROGRESS_STEPS: { key: Order['status']; label: string }[] = [
  { key: 'confirmed', label: 'Diterima' },
  { key: 'preparing', label: 'Diproses' },
  { key: 'packing', label: 'Dikemas' },
  { key: 'shipped', label: 'Dikirim' },
  { key: 'completed', label: 'Selesai' },
];

export function OrderDetailView({
  orderId,
  bankAccount,
  onBack,
  onNotify,
}: OrderDetailViewProps) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState('');
  const [trackingInfo, setTrackingInfo] = useState<string | null>(null);

  const loadOrder = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}`);
      setOrder(res.order);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memuat pesanan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const handleSimulateQris = async () => {
    if (!order) return;
    setActionLoading(true);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${order.id}/simulate-qris`, {
        method: 'POST',
      });
      setOrder(res.order);
      onNotify('success', 'Konfirmasi pembayaran QRIS (SIMULASI) dikirim ke Admin.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memproses simulasi.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !proofFile) return;
    setActionLoading(true);
    try {
      const formData = new FormData();
      formData.append('proof', proofFile);
      formData.append('note', proofNote);
      const res = await apiFetch<{ order: Order }>(`/api/orders/${order.id}/payment-proof`, {
        method: 'POST',
        body: formData,
      });
      setOrder(res.order);
      setProofFile(null);
      setProofNote('');
      onNotify('success', 'Bukti transfer berhasil diunggah. Menunggu verifikasi Admin.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal mengunggah bukti.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!order) return;
    setActionLoading(true);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${order.id}/cancel`, {
        method: 'POST',
      });
      setOrder(res.order);
      onNotify('info', 'Pesanan dibatalkan dan stok produk telah dikembalikan.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal membatalkan pesanan.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmReceived = async () => {
    if (!order) return;
    setActionLoading(true);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${order.id}/confirm-received`, {
        method: 'POST',
      });
      setOrder(res.order);
      onNotify('success', 'Terima kasih! Pesanan telah selesai.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal mengonfirmasi pesanan.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckTracking = async () => {
    if (!order?.trackingNumber) return;
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/integrations/shipping/track?resi=${encodeURIComponent(order.trackingNumber)}`,
      );
      setTrackingInfo(res.message);
    } catch {
      setTrackingInfo('Pelacakan otomatis belum tersedia. Periksa nomor resi pada situs ekspedisi.');
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      onNotify('info', `${label} disalin.`);
    });
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 flex items-center justify-center text-[#6C5D56] gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#6B1626]" />
        <span className="text-sm">Memuat detail pesanan...</span>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#6C5D56] hover:text-[#6B1626] mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </button>
        <div className="p-8 rounded-xl bg-white border border-[#E6DBD0] text-center">
          <p className="text-sm text-[#6C5D56]">Pesanan tidak ditemukan.</p>
        </div>
      </div>
    );
  }

  const currentStepIdx = PROGRESS_STEPS.findIndex((s) => s.key === order.status);

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-6 py-6 md:py-10 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#6C5D56] hover:text-[#6B1626]"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali
        </button>
        <button
          type="button"
          onClick={loadOrder}
          className="text-xs font-medium text-[#6B1626] hover:underline"
        >
          Muat ulang status
        </button>
      </div>

      {/* Header Summary */}
      <div className="bg-white rounded-xl border border-[#E6DBD0] p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#6C5D56]">Nomor Pesanan</p>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="font-display text-xl md:text-2xl font-semibold text-[#2A1F1D] tabular-nums">
                {order.orderNumber}
              </h1>
              <button
                type="button"
                onClick={() => copyText(order.orderNumber, 'Nomor pesanan')}
                className="p-1 text-[#6C5D56] hover:text-[#6B1626]"
                aria-label="Salin nomor pesanan"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6C5D56] mt-1">{formatDateId(order.createdAt)}</p>
          </div>
          <div className="text-left sm:text-right">
            <p className={`text-sm font-bold ${getStatusColorClass(order.status)}`}>
              {ORDER_STATUS_LABEL[order.status]}
            </p>
            <p className="text-xs text-[#6C5D56] mt-0.5">
              {PAYMENT_METHOD_LABEL[order.paymentMethod]} · {PAYMENT_STATUS_LABEL[order.paymentStatus]}
            </p>
          </div>
        </div>

        {/* Stepper */}
        {order.status !== 'cancelled' && (
          <div className="pt-4 border-t border-[#E6DBD0]">
            <div className="grid grid-cols-5 gap-2">
              {PROGRESS_STEPS.map((step, idx) => {
                const done = currentStepIdx >= idx;
                return (
                  <div key={step.key} className="text-center">
                    <div
                      className={`h-1.5 rounded-full mb-2 transition-colors ${
                        done ? 'bg-[#6B1626]' : 'bg-[#EAE0D2]'
                      }`}
                    />
                    <span
                      className={`text-[11px] font-medium ${
                        done ? 'text-[#2A1F1D]' : 'text-[#6C5D56]'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Payment Action Panel */}
      {order.status !== 'cancelled' &&
        order.paymentMethod === 'qris_sim' &&
        order.paymentStatus === 'unpaid' && (
          <div className="bg-[#F5EFE6] rounded-xl border border-[#E6DBD0] p-5 md:p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#6B1626]">MODE SIMULASI</p>
                <h2 className="font-display text-lg font-semibold text-[#2A1F1D] mt-0.5">
                  Pembayaran QRIS (SIMULASI)
                </h2>
                <p className="text-xs text-[#6C5D56] mt-1 leading-relaxed">
                  Tampilan ini adalah simulasi pembayaran. Tidak ada dana asli yang ditarik sampai kredensial Midtrans dikonfigurasi.
                </p>
              </div>
              <span className="text-lg font-bold text-[#6B1626] tabular-nums whitespace-nowrap">
                {formatRupiah(order.totalAmount)}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 bg-white p-4 rounded-lg border border-[#E6DBD0]">
              <div className="w-36 h-36 rounded-lg bg-[#FCFBF9] border border-[#E6DBD0] flex flex-col items-center justify-center shrink-0">
                <QrCode className="w-20 h-20 text-[#2A1F1D]" />
                <span className="text-[10px] font-bold text-[#6B1626] mt-1">SIMULASI QRIS</span>
              </div>
              <div className="space-y-3 text-center sm:text-left">
                <p className="text-xs text-[#6C5D56] leading-relaxed">
                  Klik tombol di bawah untuk menandai pesanan sebagai telah dibayar dalam mode SIMULASI. Pesanan akan masuk ke antrean verifikasi Admin.
                </p>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleSimulateQris}
                  className="px-5 py-2.5 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Konfirmasi Bayar (SIMULASI)
                </button>
              </div>
            </div>
          </div>
        )}

      {order.status !== 'cancelled' &&
        order.paymentMethod === 'bank_transfer' &&
        ['unpaid', 'rejected'].includes(order.paymentStatus) && (
          <div className="bg-[#F5EFE6] rounded-xl border border-[#E6DBD0] p-5 md:p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#2A1F1D]">
                Transfer Bank Manual
              </h2>
              <p className="text-xs text-[#6C5D56] mt-1">
                Transfer tepat senilai{' '}
                <strong className="text-[#6B1626] tabular-nums">{formatRupiah(order.totalAmount)}</strong>{' '}
                lalu unggah foto bukti pembayaran Anda.
              </p>
            </div>
            <div className="p-4 bg-white rounded-lg border border-[#E6DBD0] text-sm space-y-1">
              <p className="text-xs text-[#6C5D56]">{bankAccount.bankName}</p>
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono font-semibold text-[#2A1F1D]">{bankAccount.accountNumber}</p>
                <button
                  type="button"
                  onClick={() => copyText(bankAccount.accountNumber, 'Nomor rekening')}
                  className="text-xs text-[#6B1626] hover:underline"
                >
                  Salin
                </button>
              </div>
              <p className="text-xs text-[#6C5D56]">a.n. {bankAccount.accountHolder}</p>
            </div>

            <form onSubmit={handleUploadProof} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1.5">
                  Unggah Foto Bukti Transfer (JPG, PNG, WebP · maks. 5MB)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-[#6C5D56] file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#6B1626] file:text-white hover:file:bg-[#50101C]"
                />
              </div>
              <input
                type="text"
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                placeholder="Nama pengirim / catatan transfer (opsional)"
                className="w-full px-3 py-2 rounded-lg bg-white border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
              />
              <button
                type="submit"
                disabled={actionLoading || !proofFile}
                className="px-5 py-2.5 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2"
              >
                {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Kirim Bukti Transfer
              </button>
            </form>
          </div>
        )}

      {/* Shipping & Tracking Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#2A1F1D]">
            <Package className="w-4 h-4 text-[#6B1626]" />
            Pengiriman & Alamat
          </div>
          <p className="text-xs font-medium text-[#2A1F1D]">{order.courierName}</p>
          {order.trackingNumber ? (
            <div className="p-3 rounded-lg bg-[#F5EFE6] text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6C5D56]">Nomor Resi</span>
                <button
                  type="button"
                  onClick={() => copyText(order.trackingNumber, 'Nomor resi')}
                  className="font-mono font-semibold text-[#6B1626] hover:underline"
                >
                  {order.trackingNumber}
                </button>
              </div>
              <button
                type="button"
                onClick={handleCheckTracking}
                className="text-xs font-semibold text-[#6B1626] hover:underline"
              >
                Cek status pelacakan
              </button>
              {trackingInfo && <p className="text-[11px] text-[#6C5D56]">{trackingInfo}</p>}
            </div>
          ) : (
            <p className="text-xs text-[#6C5D56]">
              Nomor resi akan ditampilkan di sini setelah Admin mengirimkan pesanan.
            </p>
          )}
          <div className="pt-2 border-t border-[#E6DBD0] text-xs text-[#6C5D56] leading-relaxed">
            <p className="font-semibold text-[#2A1F1D]">
              {order.shippingAddress.recipientName} ({order.shippingAddress.phone})
            </p>
            <p>
              {order.shippingAddress.fullAddress}, {order.shippingAddress.city},{' '}
              {order.shippingAddress.province} {order.shippingAddress.postalCode}
            </p>
            {order.notes && <p className="mt-1 italic">Catatan: {order.notes}</p>}
          </div>
        </section>

        {/* Uploaded Proof Preview */}
        <section className="bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#2A1F1D]">Ringkasan Pembayaran</h2>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-[#6C5D56]">
              <span>Subtotal Produk</span>
              <span className="tabular-nums">{formatRupiah(order.subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#6C5D56]">
              <span>Ongkos Kirim</span>
              <span className="tabular-nums">{formatRupiah(order.shippingCost)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-[#2A1F1D] pt-2 border-t border-[#E6DBD0]">
              <span>Total</span>
              <span className="text-[#6B1626] tabular-nums">{formatRupiah(order.totalAmount)}</span>
            </div>
          </div>

          {order.paymentProofUrl && (
            <div className="pt-2 border-t border-[#E6DBD0]">
              <p className="text-xs font-medium text-[#2A1F1D] mb-2">Bukti Transfer Terunggah</p>
              <a
                href={order.paymentProofUrl}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg overflow-hidden border border-[#E6DBD0] max-h-44"
              >
                <img
                  src={order.paymentProofUrl}
                  alt="Bukti transfer pembayaran"
                  className="w-full h-full object-cover"
                />
              </a>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            {order.status === 'shipped' && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleConfirmReceived}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-xs font-semibold transition-colors"
              >
                Pesanan Diterima
              </button>
            )}
            {['pending_payment', 'payment_review'].includes(order.status) && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleCancel}
                className="py-2.5 px-4 rounded-lg border border-[#8C1D2C]/40 text-[#8C1D2C] hover:bg-[#FBECEF] text-xs font-semibold transition-colors"
              >
                Batalkan Pesanan
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Items */}
      <section className="bg-white rounded-xl border border-[#E6DBD0] p-5">
        <h2 className="text-sm font-semibold text-[#2A1F1D] mb-3">Produk Dipesan</h2>
        <div className="divide-y divide-[#E6DBD0]">
          {order.items.map((item) => (
            <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-center gap-3.5">
              <FoodImage
                src={item.productImage}
                alt={item.productName}
                cropPreset={item.productCropPreset}
                className="w-16 h-14 rounded-lg border border-[#E6DBD0] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#2A1F1D] truncate">{item.productName}</p>
                <p className="text-xs text-[#6C5D56] tabular-nums">
                  {item.variantName ? `${item.variantName} · ` : ''}
                  {item.quantity} x {formatRupiah(item.unitPrice)}
                </p>
              </div>
              <span className="text-sm font-semibold text-[#2A1F1D] tabular-nums">
                {formatRupiah(item.lineTotal)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Timeline */}
      <section className="bg-white rounded-xl border border-[#E6DBD0] p-5">
        <h2 className="text-sm font-semibold text-[#2A1F1D] mb-4">Riwayat Status Pesanan</h2>
        <div className="space-y-4">
          {[...order.timeline].reverse().map((ev) => (
            <div key={ev.id} className="flex gap-3 text-xs">
              <div className="mt-1 w-2 h-2 rounded-full bg-[#6B1626] shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#2A1F1D]">{ev.label}</p>
                <p className="text-[#6C5D56] leading-relaxed">{ev.note}</p>
                <p className="text-[11px] text-[#6C5D56]/80">
                  {formatDateId(ev.createdAt)} · {ev.actor}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
