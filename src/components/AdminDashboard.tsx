import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Download,
  Image as ImageIcon,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Star,
  Trash2,
  Upload,
  Users,
  X,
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
  type Category,
  type IntegrationInfo,
  type Order,
  type OrderStatus,
  type Product,
  type ProductVariant,
} from '../types';
import { FoodImage } from './FoodImage';

interface AdminDashboardProps {
  onBackToStore: () => void;
  onCatalogChanged: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface SummaryData {
  revenue: number;
  totalOrders: number;
  completedOrders: number;
  pendingVerification: number;
  totalProducts: number;
  lowStockCount: number;
  lowStockProducts: { id: string; name: string; stock: number }[];
  totalCustomers: number;
  topProducts: { name: string; qty: number; revenue: number }[];
  dailyRevenue: { date: string; label: string; total: number; orders: number }[];
  recentOrders: Order[];
  bankAccount: BankAccount;
  integrations: Record<string, IntegrationInfo | { configured: boolean }>;
}

interface CustomerRow {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  orderCount: number;
  totalSpend: number;
  createdAt: string;
}

type AdminTab = 'summary' | 'products' | 'orders' | 'customers' | 'reports';

export function AdminDashboard({
  onBackToStore,
  onCatalogChanged,
  onNotify,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('summary');
  const [loading, setLoading] = useState(false);

  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderFilter, setOrderFilter] = useState('all');
  const [customers, setCustomers] = useState<CustomerRow[]>([]);

  // Bank account form
  const [bankForm, setBankForm] = useState<BankAccount>({
    bankName: '',
    accountNumber: '',
    accountHolder: '',
  });

  // New category input
  const [newCategoryName, setNewCategoryName] = useState('');

  // Product editor modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [pName, setPName] = useState('');
  const [pCategoryId, setPCategoryId] = useState('');
  const [pPrice, setPPrice] = useState('0');
  const [pStock, setPStock] = useState('0');
  const [pDesc, setPDesc] = useState('');
  const [pFeatured, setPFeatured] = useState(false);
  const [pActive, setPActive] = useState(true);
  const [pVariants, setPVariants] = useState<ProductVariant[]>([]);

  // Photo manager modal
  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Order detail modal
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [courierInput, setCourierInput] = useState('');
  const [trackingInput, setTrackingInput] = useState('');
  const [orderNoteInput, setOrderNoteInput] = useState('');

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SummaryData>('/api/admin/summary');
      setSummary(res);
      setBankForm(res.bankAccount);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memuat ringkasan.');
    } finally {
      setLoading(false);
    }
  };

  const loadProducts = async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ products: Product[] }>('/api/admin/products'),
        apiFetch<{ categories: Category[] }>('/api/admin/categories'),
      ]);
      setProducts(pRes.products);
      setCategories(cRes.categories);
      if (photoProduct) {
        const refreshed = pRes.products.find((p) => p.id === photoProduct.id);
        if (refreshed) setPhotoProduct(refreshed);
      }
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memuat katalog.');
    } finally {
      setLoading(false);
    }
  };

  const loadOrders = async (status = orderFilter) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ orders: Order[] }>(
        `/api/admin/orders?status=${encodeURIComponent(status)}`,
      );
      setOrders(res.orders);
      if (selectedOrder) {
        const refreshed = res.orders.find((o) => o.id === selectedOrder.id);
        if (refreshed) setSelectedOrder(refreshed);
      }
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memuat pesanan.');
    } finally {
      setLoading(false);
    }
  };

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ customers: CustomerRow[] }>('/api/admin/customers');
      setCustomers(res.customers);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memuat pelanggan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'summary' || tab === 'reports') loadSummary();
    else if (tab === 'products') loadProducts();
    else if (tab === 'orders') loadOrders();
    else if (tab === 'customers') loadCustomers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // --- Product CRUD ---
  const openCreateProduct = () => {
    setEditingProduct(null);
    setPName('');
    setPCategoryId(categories[0]?.id || '');
    setPPrice('45000');
    setPStock('20');
    setPDesc('');
    setPFeatured(false);
    setPActive(true);
    setPVariants([]);
    setShowProductForm(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setPName(p.name);
    setPCategoryId(p.categoryId);
    setPPrice(String(p.price));
    setPStock(String(p.stock));
    setPDesc(p.description);
    setPFeatured(p.isFeatured);
    setPActive(p.isActive);
    setPVariants(p.variants || []);
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const body = {
        categoryId: pCategoryId,
        name: pName,
        price: Math.max(0, parseInt(pPrice, 10) || 0),
        stock: Math.max(0, parseInt(pStock, 10) || 0),
        description: pDesc,
        isFeatured: pFeatured,
        isActive: pActive,
        variants: pVariants.filter((v) => v.name.trim()),
      };
      if (editingProduct) {
        await apiFetch(`/api/admin/products/${editingProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        onNotify('success', 'Produk berhasil diperbarui.');
      } else {
        await apiFetch('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        onNotify('success', 'Produk baru ditambahkan.');
      }
      setShowProductForm(false);
      await loadProducts();
      onCatalogChanged();
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menyimpan produk.');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await apiFetch(`/api/admin/products/${id}`, { method: 'DELETE' });
      onNotify('info', 'Produk dihapus.');
      await loadProducts();
      onCatalogChanged();
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menghapus produk.');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategoryName }),
      });
      setNewCategoryName('');
      onNotify('success', 'Kategori ditambahkan.');
      await loadProducts();
      onCatalogChanged();
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menambah kategori.');
    }
  };

  // --- Photo Manager ---
  const handleUploadProductImages = async (files: FileList | null) => {
    if (!photoProduct || !files || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append('images', f));
      const res = await apiFetch<{ product: Product }>(
        `/api/admin/products/${photoProduct.id}/images`,
        { method: 'POST', body: fd },
      );
      setPhotoProduct(res.product);
      await loadProducts();
      onCatalogChanged();
      onNotify('success', `${files.length} foto produk berhasil diunggah.`);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleReplaceImage = async (imageId: string, file?: File) => {
    if (!photoProduct || !file) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch<{ product: Product }>(
        `/api/admin/products/${photoProduct.id}/images/${imageId}/replace`,
        { method: 'PUT', body: fd },
      );
      setPhotoProduct(res.product);
      await loadProducts();
      onCatalogChanged();
      onNotify('success', 'Foto produk berhasil diganti.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal mengganti foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSetPrimaryImage = async (imageId: string) => {
    if (!photoProduct) return;
    try {
      const res = await apiFetch<{ product: Product }>(
        `/api/admin/products/${photoProduct.id}/images/${imageId}/primary`,
        { method: 'PUT' },
      );
      setPhotoProduct(res.product);
      await loadProducts();
      onCatalogChanged();
      onNotify('success', 'Foto utama diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal mengatur foto utama.');
    }
  };

  const handleMoveImage = async (idx: number, dir: -1 | 1) => {
    if (!photoProduct) return;
    const imgs = [...photoProduct.images];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= imgs.length) return;
    [imgs[idx], imgs[targetIdx]] = [imgs[targetIdx], imgs[idx]];
    try {
      const res = await apiFetch<{ product: Product }>(
        `/api/admin/products/${photoProduct.id}/images/reorder`,
        {
          method: 'PUT',
          body: JSON.stringify({ imageIds: imgs.map((i) => i.id) }),
        },
      );
      setPhotoProduct(res.product);
      await loadProducts();
      onCatalogChanged();
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal mengurutkan foto.');
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    if (!photoProduct) return;
    try {
      const res = await apiFetch<{ product: Product }>(
        `/api/admin/products/${photoProduct.id}/images/${imageId}`,
        { method: 'DELETE' },
      );
      setPhotoProduct(res.product);
      await loadProducts();
      onCatalogChanged();
      onNotify('info', 'Foto dihapus.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menghapus foto.');
    }
  };

  // --- Orders Actions ---
  const openOrderModal = (o: Order) => {
    setSelectedOrder(o);
    setCourierInput(o.courierName);
    setTrackingInput(o.trackingNumber);
    setOrderNoteInput('');
  };

  const handleAdminOrderUpdate = async (payload: {
    status?: OrderStatus;
    paymentAction?: 'verify' | 'reject' | 'mark_cod_paid';
  }) => {
    if (!selectedOrder) return;
    try {
      const res = await apiFetch<{ order: Order }>(`/api/admin/orders/${selectedOrder.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...payload,
          courierName: courierInput,
          trackingNumber: trackingInput,
          note: orderNoteInput || undefined,
        }),
      });
      setSelectedOrder(res.order);
      setOrderNoteInput('');
      await loadOrders(orderFilter);
      onNotify('success', 'Pesanan berhasil diperbarui.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal memperbarui pesanan.');
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/bank-account', {
        method: 'PUT',
        body: JSON.stringify(bankForm),
      });
      onNotify('success', 'Rekening transfer bank berhasil disimpan.');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'Gagal menyimpan rekening.');
    }
  };

  const maxDailyRev = Math.max(
    1,
    ...(summary?.dailyRevenue.map((d) => d.total) || [1]),
  );

  const navItems: { id: AdminTab; label: string; icon: typeof BarChart3 }[] = [
    { id: 'summary', label: 'Ringkasan', icon: BarChart3 },
    { id: 'products', label: 'Produk & Foto', icon: Package },
    { id: 'orders', label: 'Pesanan', icon: ShoppingBag },
    { id: 'customers', label: 'Pelanggan', icon: Users },
    { id: 'reports', label: 'Laporan & Integrasi', icon: Download },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E6DBD0] mb-6">
        <div>
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6C5D56] hover:text-[#6B1626] mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Toko
          </button>
          <h1 className="font-display text-2xl md:text-3xl font-semibold text-[#2A1F1D]">
            Dashboard Reseller / Admin
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            if (tab === 'summary' || tab === 'reports') loadSummary();
            else if (tab === 'products') loadProducts();
            else if (tab === 'orders') loadOrders();
            else loadCustomers();
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E6DBD0] text-xs font-semibold text-[#2A1F1D] hover:bg-[#F5EFE6]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Segarkan
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar mb-6">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#6B1626] text-white'
                  : 'bg-[#F5EFE6] text-[#6C5D56] hover:text-[#2A1F1D]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* SUMMARY TAB */}
      {tab === 'summary' && summary && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Pendapatan', value: formatRupiah(summary.revenue), sub: `${summary.completedOrders} selesai` },
              { label: 'Total Pesanan', value: String(summary.totalOrders), sub: `${summary.pendingVerification} perlu verifikasi` },
              { label: 'Produk Aktif', value: String(summary.totalProducts), sub: `${summary.lowStockCount} stok menipis` },
              { label: 'Pelanggan Terdaftar', value: String(summary.totalCustomers), sub: 'Akun aktif' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white rounded-xl border border-[#E6DBD0] p-5">
                <p className="text-xs text-[#6C5D56]">{kpi.label}</p>
                <p className="text-xl md:text-2xl font-bold text-[#2A1F1D] tabular-nums mt-1">
                  {kpi.value}
                </p>
                <p className="text-[11px] text-[#6B1626] mt-1">{kpi.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Revenue Bar Chart */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-[#E6DBD0] p-5">
              <h2 className="text-sm font-semibold text-[#2A1F1D] mb-4">
                Pendapatan 7 Hari Terakhir
              </h2>
              <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
                {summary.dailyRevenue.map((day) => {
                  const pct = Math.max(4, Math.round((day.total / maxDailyRev) * 100));
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-[10px] text-[#6C5D56] tabular-nums">
                        {day.orders > 0 ? `${day.orders}` : ''}
                      </span>
                      <div
                        title={`${day.label}: ${formatRupiah(day.total)}`}
                        className="w-full max-w-[36px] rounded-t-md bg-[#6B1626] transition-all"
                        style={{ height: `${day.total > 0 ? pct : 4}%`, opacity: day.total > 0 ? 1 : 0.18 }}
                      />
                      <span className="text-[10px] text-[#6C5D56] whitespace-nowrap">
                        {day.label.split(',')[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Products & Low Stock */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-5">
              <div>
                <h2 className="text-sm font-semibold text-[#2A1F1D] mb-3">Produk Terlaris</h2>
                {summary.topProducts.length === 0 ? (
                  <p className="text-xs text-[#6C5D56]">Belum ada data penjualan.</p>
                ) : (
                  <div className="space-y-2.5">
                    {summary.topProducts.map((tp) => (
                      <div key={tp.name} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-[#2A1F1D] truncate">{tp.name}</span>
                        <span className="text-[#6B1626] font-semibold tabular-nums whitespace-nowrap">
                          {tp.qty} terjual · {formatRupiah(tp.revenue)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#E6DBD0]">
                <h2 className="text-sm font-semibold text-[#2A1F1D] mb-2">Stok Menipis (≤ 10)</h2>
                {summary.lowStockProducts.length === 0 ? (
                  <p className="text-xs text-[#6C5D56]">Semua stok produk dalam kondisi aman.</p>
                ) : (
                  <div className="space-y-1.5">
                    {summary.lowStockProducts.map((lp) => (
                      <div key={lp.id} className="flex justify-between text-xs">
                        <span className="text-[#2A1F1D]">{lp.name}</span>
                        <span className="font-semibold text-[#8C1D2C] tabular-nums">
                          Sisa {lp.stock}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bank Account Config */}
          <form
            onSubmit={handleSaveBank}
            className="bg-white rounded-xl border border-[#E6DBD0] p-5 space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-[#2A1F1D]">Rekening Transfer Bank Manual</h2>
              <p className="text-xs text-[#6C5D56] mt-0.5">
                Ditampilkan kepada pelanggan yang memilih metode Transfer Bank saat checkout.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={bankForm.bankName}
                onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                placeholder="Nama Bank (mis. BCA)"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
              <input
                type="text"
                required
                value={bankForm.accountNumber}
                onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                placeholder="Nomor Rekening"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm font-mono"
              />
              <input
                type="text"
                required
                value={bankForm.accountHolder}
                onChange={(e) => setBankForm({ ...bankForm, accountHolder: e.target.value })}
                placeholder="Atas Nama"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-xs font-semibold"
            >
              Simpan Rekening
            </button>
          </form>
        </div>
      )}

      {/* PRODUCTS & PHOTO MANAGEMENT TAB */}
      {tab === 'products' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form onSubmit={handleAddCategory} className="flex items-center gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Kategori baru..."
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] bg-white text-xs w-44"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg border border-[#E6DBD0] bg-[#F5EFE6] text-xs font-semibold text-[#2A1F1D] hover:bg-[#EAE0D2]"
              >
                + Kategori
              </button>
            </form>
            <button
              type="button"
              onClick={openCreateProduct}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Tambah Produk
            </button>
          </div>

          <div className="bg-white rounded-xl border border-[#E6DBD0] overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[720px]">
              <thead className="bg-[#FCFBF9] border-b border-[#E6DBD0] text-xs text-[#6C5D56]">
                <tr>
                  <th className="px-4 py-3 font-medium">Produk</th>
                  <th className="px-4 py-3 font-medium">Kategori</th>
                  <th className="px-4 py-3 font-medium text-right">Harga</th>
                  <th className="px-4 py-3 font-medium text-right">Stok</th>
                  <th className="px-4 py-3 font-medium">Foto</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DBD0]">
                {products.map((p) => {
                  const primary = p.images[0];
                  return (
                    <tr key={p.id} className="hover:bg-[#FCFBF9]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <FoodImage
                            src={primary?.url}
                            alt={p.name}
                            cropPreset={primary?.cropPreset}
                            className="w-12 h-10 rounded-md border border-[#E6DBD0] shrink-0"
                          />
                          <div>
                            <p className="font-semibold text-[#2A1F1D]">{p.name}</p>
                            {p.isFeatured && (
                              <span className="text-[11px] text-[#6B1626]">Rekomendasi</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6C5D56]">{p.categoryName}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatRupiah(p.price)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span className={p.stock <= 10 ? 'text-[#8C1D2C] font-semibold' : ''}>
                          {p.stock}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setPhotoProduct(p)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B1626] hover:underline"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          Kelola ({p.images.length})
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.isActive ? (
                          <span className="text-[#1F5E3B] font-medium">Aktif</span>
                        ) : (
                          <span className="text-[#6C5D56]">Nonaktif</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-2 rounded-lg text-[#6C5D56] hover:bg-[#F5EFE6] hover:text-[#6B1626]"
                            aria-label="Edit produk"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id)}
                            className="p-2 rounded-lg text-[#6C5D56] hover:bg-[#FBECEF] hover:text-[#8C1D2C]"
                            aria-label="Hapus produk"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ORDERS TAB */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'pending_payment', label: 'Menunggu Bayar' },
              { id: 'payment_review', label: 'Verifikasi' },
              { id: 'confirmed', label: 'Diterima' },
              { id: 'preparing', label: 'Diproses' },
              { id: 'packing', label: 'Dikemas' },
              { id: 'shipped', label: 'Dikirim' },
              { id: 'completed', label: 'Selesai' },
              { id: 'cancelled', label: 'Dibatalkan' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setOrderFilter(f.id);
                  loadOrders(f.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  orderFilter === f.id
                    ? 'bg-[#2A1F1D] text-white'
                    : 'bg-white border border-[#E6DBD0] text-[#6C5D56]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-[#E6DBD0] overflow-x-auto">
            {orders.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#6C5D56]">
                Belum ada pesanan pada filter ini.
              </div>
            ) : (
              <table className="w-full text-sm text-left min-w-[720px]">
                <thead className="bg-[#FCFBF9] border-b border-[#E6DBD0] text-xs text-[#6C5D56]">
                  <tr>
                    <th className="px-4 py-3 font-medium">No. Pesanan</th>
                    <th className="px-4 py-3 font-medium">Pelanggan</th>
                    <th className="px-4 py-3 font-medium">Pembayaran</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Total</th>
                    <th className="px-4 py-3 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DBD0]">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-[#FCFBF9]">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-semibold text-[#2A1F1D]">
                          {o.orderNumber}
                        </p>
                        <p className="text-[11px] text-[#6C5D56]">{formatDateId(o.createdAt)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-[#2A1F1D]">{o.customerName}</p>
                        <p className="text-[#6C5D56]">{o.customerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="text-[#2A1F1D]">{PAYMENT_METHOD_LABEL[o.paymentMethod]}</p>
                        <p className="text-[#6C5D56]">{PAYMENT_STATUS_LABEL[o.paymentStatus]}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={`font-semibold ${getStatusColorClass(o.status)}`}>
                          {ORDER_STATUS_LABEL[o.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatRupiah(o.totalAmount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openOrderModal(o)}
                          className="px-3 py-1.5 rounded-lg bg-[#F5EFE6] hover:bg-[#6B1626] hover:text-white text-xs font-semibold text-[#6B1626] transition-colors"
                        >
                          Kelola
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* CUSTOMERS TAB */}
      {tab === 'customers' && (
        <div className="bg-white rounded-xl border border-[#E6DBD0] overflow-x-auto">
          {customers.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6C5D56]">
              Belum ada pelanggan yang terdaftar.
            </div>
          ) : (
            <table className="w-full text-sm text-left min-w-[640px]">
              <thead className="bg-[#FCFBF9] border-b border-[#E6DBD0] text-xs text-[#6C5D56]">
                <tr>
                  <th className="px-4 py-3 font-medium">Nama</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Telepon</th>
                  <th className="px-4 py-3 font-medium text-right">Pesanan</th>
                  <th className="px-4 py-3 font-medium text-right">Total Belanja</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DBD0]">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-medium text-[#2A1F1D]">{c.fullName}</td>
                    <td className="px-4 py-3 text-xs text-[#6C5D56]">{c.email}</td>
                    <td className="px-4 py-3 text-xs text-[#6C5D56] tabular-nums">{c.phone}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{c.orderCount}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#6B1626] tabular-nums">
                      {formatRupiah(c.totalSpend)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* REPORTS & INTEGRATIONS TAB */}
      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-[#E6DBD0] p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#2A1F1D]">
                Ekspor Laporan Penjualan (CSV)
              </h2>
              <p className="text-xs text-[#6C5D56] mt-1">
                Unduh seluruh riwayat pesanan, nominal, status pembayaran, kurir, dan nomor resi.
              </p>
            </div>
            <a
              href="/api/admin/reports/export"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors"
            >
              <Download className="w-4 h-4" />
              Unduh CSV
            </a>
          </div>

          <div className="bg-white rounded-xl border border-[#E6DBD0] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#2A1F1D]">
              Status Konfigurasi Eksternal
            </h2>
            <div className="divide-y divide-[#E6DBD0]">
              {summary?.integrations &&
                Object.entries(summary.integrations)
                  .filter(([k]) => k !== 'adminPasscodeEnv')
                  .map(([key, val]) => {
                    const info = val as IntegrationInfo;
                    return (
                      <div key={key} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#2A1F1D]">{info.label}</p>
                          <p className="text-xs text-[#6C5D56] mt-0.5 leading-relaxed">{info.note}</p>
                        </div>
                        <span
                          className={`text-xs font-semibold whitespace-nowrap ${
                            info.configured ? 'text-[#1F5E3B]' : 'text-[#8A5A10]'
                          }`}
                        >
                          {info.configured ? 'Terhubung' : 'Perlu Kredensial'}
                        </span>
                      </div>
                    );
                  })}
            </div>
          </div>
        </div>
      )}

      {/* PRODUCT CREATE / EDIT MODAL */}
      {showProductForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white rounded-xl border border-[#E6DBD0] shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6DBD0]">
              <h3 className="font-display text-lg font-semibold text-[#2A1F1D]">
                {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h3>
              <button type="button" onClick={() => setShowProductForm(false)} className="p-1.5 text-[#6C5D56]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Nama Produk</label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Kategori</label>
                <select
                  required
                  value={pCategoryId}
                  onChange={(e) => setPCategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Harga (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Stok</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Deskripsi</label>
                <textarea
                  rows={3}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
                />
              </div>
              <div className="flex gap-6 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pFeatured}
                    onChange={(e) => setPFeatured(e.target.checked)}
                    className="accent-[#6B1626]"
                  />
                  Tampilkan di Rekomendasi
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pActive}
                    onChange={(e) => setPActive(e.target.checked)}
                    className="accent-[#6B1626]"
                  />
                  Produk Aktif
                </label>
              </div>

              {/* Variants editor */}
              <div className="pt-3 border-t border-[#E6DBD0] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2A1F1D]">Variasi (Opsional)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPVariants((prev) => [
                        ...prev,
                        { id: '', name: '', priceDelta: 0, stock: 10, isActive: true },
                      ])
                    }
                    className="text-xs text-[#6B1626] font-semibold hover:underline"
                  >
                    + Tambah Variasi
                  </button>
                </div>
                {pVariants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Nama variasi"
                      value={v.name}
                      onChange={(e) => {
                        const next = [...pVariants];
                        next[idx] = { ...v, name: e.target.value };
                        setPVariants(next);
                      }}
                      className="col-span-5 px-2.5 py-1.5 rounded border border-[#E6DBD0] text-xs"
                    />
                    <input
                      type="number"
                      placeholder="+Harga"
                      value={v.priceDelta}
                      onChange={(e) => {
                        const next = [...pVariants];
                        next[idx] = { ...v, priceDelta: parseInt(e.target.value, 10) || 0 };
                        setPVariants(next);
                      }}
                      className="col-span-3 px-2 py-1.5 rounded border border-[#E6DBD0] text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder="Stok"
                      value={v.stock}
                      onChange={(e) => {
                        const next = [...pVariants];
                        next[idx] = { ...v, stock: parseInt(e.target.value, 10) || 0 };
                        setPVariants(next);
                      }}
                      className="col-span-3 px-2 py-1.5 rounded border border-[#E6DBD0] text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setPVariants((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-[#8C1D2C] flex justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold"
              >
                Simpan Produk
              </button>
            </form>
          </div>
        </div>
      )}

      {/* PHOTO MANAGER MODAL */}
      {photoProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-[#E6DBD0] shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6DBD0]">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#2A1F1D]">
                  Kelola Foto Produk
                </h3>
                <p className="text-xs text-[#6C5D56]">{photoProduct.name}</p>
              </div>
              <button type="button" onClick={() => setPhotoProduct(null)} className="p-1.5 text-[#6C5D56]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-[#E6DBD0] bg-[#FCFBF9] hover:border-[#6B1626]/50 cursor-pointer transition-colors">
                {uploadingPhoto ? (
                  <Loader2 className="w-6 h-6 animate-spin text-[#6B1626] mb-2" />
                ) : (
                  <Upload className="w-6 h-6 text-[#6B1626] mb-2" />
                )}
                <span className="text-sm font-semibold text-[#2A1F1D]">
                  Unggah Foto Baru (Multi-pilih)
                </span>
                <span className="text-xs text-[#6C5D56] mt-0.5">
                  JPG, PNG, atau WebP · Maks. 5MB per foto · Tersimpan permanen di server
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleUploadProductImages(e.target.files)}
                />
              </label>

              {photoProduct.images.length === 0 ? (
                <p className="text-sm text-[#6C5D56] text-center py-4">
                  Belum ada foto untuk produk ini.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {photoProduct.images.map((img, idx) => (
                    <div
                      key={img.id}
                      className={`rounded-xl border overflow-hidden ${
                        img.isPrimary ? 'border-[#6B1626]' : 'border-[#E6DBD0]'
                      }`}
                    >
                      <FoodImage
                        src={img.url}
                        alt={img.altText}
                        cropPreset={img.cropPreset}
                        className="aspect-[4/3] w-full"
                      />
                      <div className="p-3 bg-[#FCFBF9] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveImage(idx, -1)}
                            className="p-1.5 rounded border border-[#E6DBD0] disabled:opacity-30 hover:bg-white"
                            title="Geser kiri"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === photoProduct.images.length - 1}
                            onClick={() => handleMoveImage(idx, 1)}
                            className="p-1.5 rounded border border-[#E6DBD0] disabled:opacity-30 hover:bg-white"
                            title="Geser kanan"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryImage(img.id)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold ${
                              img.isPrimary
                                ? 'bg-[#6B1626] text-white'
                                : 'bg-white border border-[#E6DBD0] text-[#6C5D56] hover:text-[#6B1626]'
                            }`}
                          >
                            <Star className={`w-3 h-3 ${img.isPrimary ? 'fill-current' : ''}`} />
                            {img.isPrimary ? 'Utama' : 'Jadikan Utama'}
                          </button>

                          <label
                            className="px-2 py-1 rounded border border-[#E6DBD0] bg-white text-[11px] font-medium text-[#2A1F1D] cursor-pointer hover:bg-[#F5EFE6]"
                            title="Ganti foto"
                          >
                            Ganti
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => handleReplaceImage(img.id, e.target.files?.[0])}
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => handleDeleteImage(img.id)}
                            className="p-1 rounded text-[#8C1D2C] hover:bg-[#FBECEF]"
                            title="Hapus foto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADMIN ORDER DETAIL MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-[#E6DBD0] shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6DBD0]">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#2A1F1D]">
                  Pesanan {selectedOrder.orderNumber}
                </h3>
                <p className="text-xs text-[#6C5D56]">
                  {selectedOrder.customerName} · {selectedOrder.customerEmail}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="p-1.5 text-[#6C5D56]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 gap-4 text-xs bg-[#FCFBF9] p-4 rounded-lg border border-[#E6DBD0]">
                <div>
                  <p className="text-[#6C5D56]">Status Pesanan</p>
                  <p className={`font-bold mt-0.5 ${getStatusColorClass(selectedOrder.status)}`}>
                    {ORDER_STATUS_LABEL[selectedOrder.status]}
                  </p>
                </div>
                <div>
                  <p className="text-[#6C5D56]">Status Pembayaran</p>
                  <p className="font-semibold text-[#2A1F1D] mt-0.5">
                    {PAYMENT_METHOD_LABEL[selectedOrder.paymentMethod]} ·{' '}
                    {PAYMENT_STATUS_LABEL[selectedOrder.paymentStatus]}
                  </p>
                </div>
                <div className="col-span-2 pt-2 border-t border-[#E6DBD0]">
                  <p className="text-[#6C5D56]">Alamat Pengiriman</p>
                  <p className="text-[#2A1F1D] mt-0.5">
                    {selectedOrder.shippingAddress.recipientName} ({selectedOrder.shippingAddress.phone}) —{' '}
                    {selectedOrder.shippingAddress.fullAddress}, {selectedOrder.shippingAddress.city},{' '}
                    {selectedOrder.shippingAddress.province} {selectedOrder.shippingAddress.postalCode}
                  </p>
                </div>
              </div>

              {selectedOrder.paymentProofUrl && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#2A1F1D]">Bukti Pembayaran Pelanggan</p>
                  <a
                    href={selectedOrder.paymentProofUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block border border-[#E6DBD0] rounded-lg overflow-hidden max-h-60"
                  >
                    <img
                      src={selectedOrder.paymentProofUrl}
                      alt="Bukti transfer"
                      className="w-full h-full object-contain bg-[#F5EFE6]"
                    />
                  </a>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#2A1F1D]">Verifikasi Pembayaran</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleAdminOrderUpdate({ paymentAction: 'verify' })}
                    className="px-3.5 py-2 rounded-lg bg-[#1F5E3B] text-white text-xs font-semibold"
                  >
                    Verifikasi Lunas
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdminOrderUpdate({ paymentAction: 'reject' })}
                    className="px-3.5 py-2 rounded-lg border border-[#8C1D2C]/40 text-[#8C1D2C] text-xs font-semibold"
                  >
                    Tolak Bukti
                  </button>
                  {selectedOrder.paymentMethod === 'cod' && (
                    <button
                      type="button"
                      onClick={() => handleAdminOrderUpdate({ paymentAction: 'mark_cod_paid' })}
                      className="px-3.5 py-2 rounded-lg bg-[#6B1626] text-white text-xs font-semibold"
                    >
                      Tandai COD Lunas
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E6DBD0]">
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Kurir</label>
                  <input
                    type="text"
                    value={courierInput}
                    onChange={(e) => setCourierInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Nomor Resi</label>
                  <input
                    type="text"
                    value={trackingInput}
                    onChange={(e) => setTrackingInput(e.target.value)}
                    placeholder="Masukkan resi ekspedisi"
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2A1F1D] mb-1">Catatan Status (Opsional)</label>
                  <input
                    type="text"
                    value={orderNoteInput}
                    onChange={(e) => setOrderNoteInput(e.target.value)}
                    placeholder="Mis. Paket telah diserahkan ke kurir"
                    className="w-full px-3 py-2 rounded-lg border border-[#E6DBD0] text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['confirmed', 'preparing', 'packing', 'shipped', 'completed', 'cancelled'] as OrderStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleAdminOrderUpdate({ status: st })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      st === 'cancelled'
                        ? 'border-[#8C1D2C]/40 text-[#8C1D2C] hover:bg-[#FBECEF]'
                        : 'border-[#E6DBD0] bg-[#F5EFE6] text-[#2A1F1D] hover:bg-[#6B1626] hover:text-white'
                    }`}
                  >
                    {ORDER_STATUS_LABEL[st]}
                  </button>
                ))}
              </div>

              <div className="pt-3 border-t border-[#E6DBD0] flex justify-between text-sm font-bold">
                <span>Total Pesanan</span>
                <span className="text-[#6B1626] tabular-nums">
                  {formatRupiah(selectedOrder.totalAmount)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
