import { useEffect, useState } from 'react';
import { Bell, Heart, LogOut, MapPin, Package, Plus, Trash2, User as UserIcon } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import {
  formatDateId,
  formatRupiah,
  getStatusColorClass,
  ORDER_STATUS_LABEL,
  type Address,
  type NotificationItem,
  type Order,
  type Product,
  type User,
} from '../types';
import { FoodImage } from './FoodImage';

interface AccountViewProps {
  user: User;
  initialTab?: 'orders' | 'wishlist' | 'addresses' | 'notifications' | 'profile';
  onOpenOrder: (orderId: string) => void;
  onOpenProduct: (product: Product) => void;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onNotificationsRead: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AccountView({
  user,
  initialTab = 'orders',
  onOpenOrder,
  onOpenProduct,
  onUserUpdated,
  onLogout,
  onNotificationsRead,
  onNotify,
}: AccountViewProps) {
  const [tab, setTab] = useState(initialTab);
  const [orders, setOrders] = useState<Order[]>([]);
  const [wishlist, setWishlist] = useState<Product[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone);

  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Rumah');
  const [recipientName, setRecipientName] = useState(user.fullName);
  const [addrPhone, setAddrPhone] = useState(user.phone);
  const [fullAddress, setFullAddress] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (tab === 'orders') {
      apiFetch<{ orders: Order[] }>('/api/orders/my')
        .then((r) => setOrders(r.orders))
        .catch(() => {});
    } else if (tab === 'wishlist') {
      apiFetch<{ products: Product[] }>('/api/wishlist')
        .then((r) => setWishlist(r.products))
        .catch(() => {});
    } else if (tab === 'addresses') {
      apiFetch<{ addresses: Address[] }>('/api/addresses')
        .then((r) => setAddresses(r.addresses))
        .catch(() => {});
    } else if (tab === 'notifications') {
      apiFetch<{ notifications: NotificationItem[] }>('/api/notifications')
        .then((r) => setNotifications(r.notifications))
        .catch(() => {});
    }
  }, [tab]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, phone }),
      });
      onUserUpdated(res.user);
      onNotify('success', 'Profil berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memperbarui profil.');
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ address: Address }>('/api/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: addrLabel,
          recipientName,
          phone: addrPhone,
          fullAddress,
          city,
          province,
          postalCode,
        }),
      });
      setAddresses((prev) => [res.address, ...prev]);
      setShowAddrForm(false);
      setFullAddress('');
      setCity('');
      setProvince('');
      setPostalCode('');
      onNotify('success', 'Alamat baru berhasil disimpan.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menyimpan alamat.');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await apiFetch(`/api/addresses/${id}`, { method: 'DELETE' });
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      onNotify('info', 'Alamat dihapus.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menghapus alamat.');
    }
  };

  const handleReadAllNotifications = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onNotificationsRead();
  };

  const tabs = [
    { id: 'orders' as const, label: 'Pesanan', icon: Package },
    { id: 'wishlist' as const, label: 'Wishlist', icon: Heart },
    { id: 'addresses' as const, label: 'Alamat', icon: MapPin },
    { id: 'notifications' as const, label: 'Notifikasi', icon: Bell },
    { id: 'profile' as const, label: 'Profil', icon: UserIcon },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E6DBD0]">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#2A1F1D]">
            {user.fullName}
          </h1>
          <p className="text-xs text-[#6C5D56] mt-1">
            {user.email} · {user.role === 'admin' ? 'Admin / Reseller' : 'Pelanggan'}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E6DBD0] text-xs font-semibold text-[#6C5D56] hover:text-[#8C1D2C] hover:border-[#8C1D2C]/40 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Keluar
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#6B1626] text-white'
                  : 'bg-[#F5EFE6] text-[#6C5D56] hover:text-[#2A1F1D]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Orders Tab */}
      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="p-10 rounded-xl bg-white border border-[#E6DBD0] text-center text-sm text-[#6C5D56]">
              Belum ada riwayat pesanan. Mulai berbelanja menu MacarolbitesKU.
            </div>
          ) : (
            orders.map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => onOpenOrder(ord.id)}
                className="w-full text-left bg-white rounded-xl border border-[#E6DBD0] hover:border-[#6B1626]/50 p-4 md:p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#6C5D56]">
                    <span className="font-mono font-semibold text-[#2A1F1D]">{ord.orderNumber}</span>
                    <span>·</span>
                    <span>{formatDateId(ord.createdAt)}</span>
                  </div>
                  <p className="text-sm text-[#2A1F1D]">
                    {ord.items.map((i) => `${i.productName} (${i.quantity})`).join(', ')}
                  </p>
                  <p className={`text-xs font-semibold ${getStatusColorClass(ord.status)}`}>
                    {ORDER_STATUS_LABEL[ord.status]}
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <p className="text-base font-bold text-[#6B1626] tabular-nums">
                    {formatRupiah(ord.totalAmount)}
                  </p>
                  <span className="text-xs text-[#6C5D56] hover:text-[#6B1626]">
                    Lihat detail & lacak
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Wishlist Tab */}
      {tab === 'wishlist' && (
        <div>
          {wishlist.length === 0 ? (
            <div className="p-10 rounded-xl bg-white border border-[#E6DBD0] text-center text-sm text-[#6C5D56]">
              Belum ada produk yang disimpan di Wishlist.
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {wishlist.map((p) => {
                const img = p.images[0];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenProduct(p)}
                    className="text-left bg-white rounded-xl border border-[#E6DBD0] overflow-hidden hover:border-[#6B1626]/50 transition-all"
                  >
                    <FoodImage
                      src={img?.url}
                      alt={p.name}
                      cropPreset={img?.cropPreset}
                      className="aspect-[4/3] w-full"
                    />
                    <div className="p-3.5">
                      <p className="text-[11px] text-[#6C5D56]">{p.categoryName}</p>
                      <p className="text-sm font-semibold text-[#2A1F1D] truncate mt-0.5">{p.name}</p>
                      <p className="text-sm font-bold text-[#6B1626] tabular-nums mt-1">
                        {formatRupiah(p.price)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Addresses Tab */}
      {tab === 'addresses' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowAddrForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6B1626] text-white text-xs font-semibold hover:bg-[#50101C]"
            >
              <Plus className="w-4 h-4" />
              Tambah Alamat
            </button>
          </div>

          {showAddrForm && (
            <form
              onSubmit={handleSaveAddress}
              className="bg-white rounded-xl border border-[#E6DBD0] p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
            >
              <input
                type="text"
                required
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value)}
                placeholder="Label (Rumah / Kantor)"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <input
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Nama penerima"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <input
                type="tel"
                required
                value={addrPhone}
                onChange={(e) => setAddrPhone(e.target.value)}
                placeholder="Nomor telepon"
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <textarea
                required
                rows={2}
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                placeholder="Alamat lengkap"
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Kota / Kabupaten"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <input
                type="text"
                required
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                placeholder="Provinsi"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <input
                type="text"
                required
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="Kode Pos"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-[#6B1626] text-white text-sm font-semibold hover:bg-[#50101C]"
              >
                Simpan Alamat
              </button>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="p-10 rounded-xl bg-white border border-[#E6DBD0] text-center text-sm text-[#6C5D56]">
              Belum ada alamat pengiriman tersimpan.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {addresses.map((a) => (
                <div
                  key={a.id}
                  className="bg-white rounded-xl border border-[#E6DBD0] p-4 flex items-start justify-between gap-3"
                >
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-[#2A1F1D]">
                      {a.label} {a.isDefault ? '· Utama' : ''}
                    </p>
                    <p className="text-[#2A1F1D] mt-0.5">
                      {a.recipientName} ({a.phone})
                    </p>
                    <p className="text-[#6C5D56] mt-0.5">
                      {a.fullAddress}, {a.city}, {a.province} {a.postalCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(a.id)}
                    className="p-1.5 text-[#6C5D56] hover:text-[#8C1D2C]"
                    aria-label="Hapus alamat"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Notifications Tab */}
      {tab === 'notifications' && (
        <div className="space-y-3">
          {notifications.some((n) => !n.isRead) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleReadAllNotifications}
                className="text-xs font-semibold text-[#6B1626] hover:underline"
              >
                Tandai semua telah dibaca
              </button>
            </div>
          )}
          {notifications.length === 0 ? (
            <div className="p-10 rounded-xl bg-white border border-[#E6DBD0] text-center text-sm text-[#6C5D56]">
              Belum ada notifikasi.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => n.orderId && onOpenOrder(n.orderId)}
                className={`p-4 rounded-xl border transition-colors ${
                  n.orderId ? 'cursor-pointer hover:border-[#6B1626]/40' : ''
                } ${n.isRead ? 'bg-white border-[#E6DBD0]' : 'bg-[#F7ECED]/50 border-[#6B1626]/25'}`}
              >
                <p className="text-sm font-semibold text-[#2A1F1D]">{n.title}</p>
                <p className="text-xs text-[#6C5D56] mt-0.5 leading-relaxed">{n.message}</p>
                <p className="text-[11px] text-[#6C5D56]/80 mt-1">{formatDateId(n.createdAt)}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Profile Tab */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-xl border border-[#E6DBD0] p-5 md:p-6 max-w-lg space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#F5EFE6] border border-[#E6DBD0] text-sm text-[#6C5D56]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Nama Lengkap</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Nomor Telepon</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#E6DBD0] text-sm focus:outline-none focus:border-[#6B1626]"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors"
          >
            Simpan Perubahan
          </button>
        </form>
      )}
    </div>
  );
}
