import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Loader2, MapPin, Truck, Wallet } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import {
  formatRupiah,
  type Address,
  type CartItem,
  type Order,
  type PaymentMethod,
  type ShippingOption,
  type User,
} from '../types';
import { FoodImage } from './FoodImage';

interface CheckoutViewProps {
  user: User;
  items: CartItem[];
  isBuyNow: boolean;
  onBack: () => void;
  onOrderCreated: (order: Order) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function CheckoutView({
  user,
  items,
  isBuyNow,
  onBack,
  onOrderCreated,
  onNotify,
}: CheckoutViewProps) {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');
  const [saveAddress, setSaveAddress] = useState(true);

  const [label, setLabel] = useState('Rumah');
  const [recipientName, setRecipientName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone);
  const [fullAddress, setFullAddress] = useState('');
  const [city, setCity] = useState('Jakarta Selatan');
  const [province, setProvince] = useState('DKI Jakarta');
  const [postalCode, setPostalCode] = useState('');

  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([]);
  const [shippingNote, setShippingNote] = useState('');
  const [courierCode, setCourierCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris_sim');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const subtotal = items.reduce((acc, i) => acc + i.lineTotal, 0);
  const selectedCourier = shippingOptions.find((o) => o.code === courierCode);
  const shippingCost = selectedCourier?.cost ?? 0;
  const totalAmount = subtotal + shippingCost;

  useEffect(() => {
    apiFetch<{ addresses: Address[] }>('/api/addresses')
      .then((res) => {
        setAddresses(res.addresses);
        const def = res.addresses.find((a) => a.isDefault) || res.addresses[0];
        if (def) {
          setSelectedAddressId(def.id);
          setCity(def.city);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const activeCity =
      selectedAddressId !== 'new'
        ? addresses.find((a) => a.id === selectedAddressId)?.city || city
        : city;
    apiFetch<{ options: ShippingOption[]; note: string }>(
      `/api/shipping/options?city=${encodeURIComponent(activeCity)}`,
    )
      .then((res) => {
        setShippingOptions(res.options);
        setShippingNote(res.note);
        if (!courierCode && res.options.length > 0) {
          setCourierCode(res.options[0].code);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAddressId, city, addresses.length]);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courierCode) {
      onNotify('error', 'Pilih metode pengiriman terlebih dahulu.');
      return;
    }

    let shippingAddress;
    if (selectedAddressId !== 'new') {
      const saved = addresses.find((a) => a.id === selectedAddressId);
      if (!saved) {
        onNotify('error', 'Alamat pengiriman tidak valid.');
        return;
      }
      shippingAddress = {
        label: saved.label,
        recipientName: saved.recipientName,
        phone: saved.phone,
        fullAddress: saved.fullAddress,
        city: saved.city,
        province: saved.province,
        postalCode: saved.postalCode,
      };
    } else {
      if (!recipientName.trim() || !phone.trim() || !fullAddress.trim() || !city.trim() || !province.trim() || !postalCode.trim()) {
        onNotify('error', 'Lengkapi seluruh data alamat pengiriman.');
        return;
      }
      shippingAddress = { label, recipientName, phone, fullAddress, city, province, postalCode };
    }

    setSubmitting(true);
    try {
      if (selectedAddressId === 'new' && saveAddress) {
        await apiFetch('/api/addresses', {
          method: 'POST',
          body: JSON.stringify(shippingAddress),
        }).catch(() => {});
      }

      const payload: Record<string, unknown> = {
        paymentMethod,
        courierCode,
        notes,
        shippingAddress,
      };
      if (isBuyNow) {
        payload.items = items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId || null,
          quantity: i.quantity,
        }));
      }

      const res = await apiFetch<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onNotify('success', `Pesanan ${res.order.orderNumber} berhasil dibuat.`);
      onOrderCreated(res.order);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal membuat pesanan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#6C5D56] hover:text-[#6B1626] mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Kembali
      </button>

      <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#2A1F1D] mb-6">
        Checkout Pesanan
      </h1>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column */}
        <div className="lg:col-span-7 space-y-6">
          {/* Address Section */}
          <section className="bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <MapPin className="w-4 h-4 text-[#6B1626]" />
              <h2 className="text-sm font-semibold text-[#2A1F1D]">Alamat Pengiriman</h2>
            </div>

            {addresses.length > 0 && (
              <div className="space-y-2">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                      selectedAddressId === addr.id
                        ? 'border-[#6B1626] bg-[#F7ECED]/50'
                        : 'border-[#E6DBD0] hover:border-[#6B1626]/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1 accent-[#6B1626]"
                    />
                    <div className="text-xs leading-relaxed">
                      <p className="font-semibold text-[#2A1F1D]">
                        {addr.label} · {addr.recipientName} ({addr.phone})
                      </p>
                      <p className="text-[#6C5D56]">
                        {addr.fullAddress}, {addr.city}, {addr.province} {addr.postalCode}
                      </p>
                    </div>
                  </label>
                ))}
                <label
                  className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer text-xs font-medium transition-colors ${
                    selectedAddressId === 'new'
                      ? 'border-[#6B1626] bg-[#F7ECED]/50 text-[#6B1626]'
                      : 'border-[#E6DBD0] text-[#6C5D56]'
                  }`}
                >
                  <input
                    type="radio"
                    name="address"
                    checked={selectedAddressId === 'new'}
                    onChange={() => setSelectedAddressId('new')}
                    className="accent-[#6B1626]"
                  />
                  Gunakan alamat baru
                </label>
              </div>
            )}

            {selectedAddressId === 'new' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Label</label>
                  <input
                    type="text"
                    required
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Rumah / Kantor"
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Nama Penerima</label>
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">No. Telepon / WhatsApp</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Alamat Lengkap</label>
                  <textarea
                    required
                    rows={2}
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    placeholder="Nama jalan, nomor rumah, RT/RW, patokan"
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Kota / Kabupaten</label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Provinsi</label>
                  <input
                    type="text"
                    required
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Kode Pos</label>
                  <input
                    type="text"
                    required
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="12xxx"
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#6C5D56] self-end pb-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAddress}
                    onChange={(e) => setSaveAddress(e.target.checked)}
                    className="accent-[#6B1626]"
                  />
                  Simpan ke buku alamat
                </label>
              </div>
            )}
          </section>

          {/* Courier Section */}
          <section className="bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-3.5">
            <div className="flex items-center gap-2.5">
              <Truck className="w-4 h-4 text-[#6B1626]" />
              <h2 className="text-sm font-semibold text-[#2A1F1D]">Metode Pengiriman</h2>
            </div>
            {shippingNote && <p className="text-[11px] text-[#6C5D56]">{shippingNote}</p>}
            <div className="space-y-2">
              {shippingOptions.map((opt) => (
                <label
                  key={opt.code}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                    courierCode === opt.code
                      ? 'border-[#6B1626] bg-[#F7ECED]/50'
                      : 'border-[#E6DBD0] hover:border-[#6B1626]/40'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="courier"
                      checked={courierCode === opt.code}
                      onChange={() => setCourierCode(opt.code)}
                      className="accent-[#6B1626]"
                    />
                    <div>
                      <p className="text-sm font-medium text-[#2A1F1D]">{opt.name}</p>
                      <p className="text-xs text-[#6C5D56]">{opt.eta}</p>
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-[#2A1F1D] tabular-nums whitespace-nowrap">
                    {opt.cost === 0 ? 'Gratis' : formatRupiah(opt.cost)}
                  </span>
                </label>
              ))}
            </div>
          </section>

          {/* Payment Method Section */}
          <section className="bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-3.5">
            <div className="flex items-center gap-2.5">
              <Wallet className="w-4 h-4 text-[#6B1626]" />
              <h2 className="text-sm font-semibold text-[#2A1F1D]">Metode Pembayaran</h2>
            </div>
            <div className="space-y-2.5">
              {[
                {
                  id: 'qris_sim' as PaymentMethod,
                  title: 'QRIS — SIMULASI',
                  desc: 'Simulasi pembayaran QRIS untuk pengujian sebelum kredensial Midtrans aktif.',
                },
                {
                  id: 'bank_transfer' as PaymentMethod,
                  title: 'Transfer Bank Manual',
                  desc: 'Transfer sesuai nominal lalu unggah foto bukti pembayaran untuk diverifikasi Admin.',
                },
                {
                  id: 'cod' as PaymentMethod,
                  title: 'COD (Bayar di Tempat)',
                  desc: 'Bayar langsung kepada kurir saat pesanan tiba di alamat Anda.',
                },
              ].map((m) => (
                <label
                  key={m.id}
                  className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                    paymentMethod === m.id
                      ? 'border-[#6B1626] bg-[#F7ECED]/50'
                      : 'border-[#E6DBD0] hover:border-[#6B1626]/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === m.id}
                    onChange={() => setPaymentMethod(m.id)}
                    className="mt-1 accent-[#6B1626]"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#2A1F1D]">{m.title}</p>
                    <p className="text-xs text-[#6C5D56] mt-0.5 leading-relaxed">{m.desc}</p>
                  </div>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2A1F1D] mb-1">
                Catatan untuk Toko (opsional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Kirim siang hari / tambahkan sendok"
                className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
              />
            </div>
          </section>
        </div>

        {/* Right Summary */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#2A1F1D]">Ringkasan Pesanan</h2>
          <div className="divide-y divide-[#E6DBD0] max-h-72 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={item.id} className="py-3 first:pt-0 flex items-center gap-3">
                <FoodImage
                  src={item.imageUrl}
                  alt={item.productName}
                  cropPreset={item.cropPreset}
                  className="w-14 h-14 rounded-lg shrink-0 border border-[#E6DBD0]"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[#2A1F1D] truncate">{item.productName}</p>
                  <p className="text-xs text-[#6C5D56] tabular-nums">
                    {item.variantName ? `${item.variantName} · ` : ''}
                    {item.quantity} x {formatRupiah(item.unitPrice)}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#2A1F1D] tabular-nums">
                  {formatRupiah(item.lineTotal)}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-[#E6DBD0] pt-4 space-y-2 text-sm">
            <div className="flex justify-between text-[#6C5D56]">
              <span>Subtotal Produk</span>
              <span className="tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#6C5D56]">
              <span>Ongkos Kirim</span>
              <span className="tabular-nums">
                {shippingCost === 0 ? 'Gratis' : formatRupiah(shippingCost)}
              </span>
            </div>
            <div className="flex justify-between text-base font-bold text-[#2A1F1D] pt-2 border-t border-[#E6DBD0]">
              <span>Total Pembayaran</span>
              <span className="text-[#6B1626] tabular-nums">{formatRupiah(totalAmount)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || items.length === 0}
            className="w-full py-3 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Buat Pesanan
          </button>
          <p className="text-[11px] text-[#6C5D56] text-center leading-relaxed">
            Total akhir dan stok divalidasi ulang secara otomatis di server saat pesanan dibuat.
          </p>
        </aside>
      </form>
    </div>
  );
}
