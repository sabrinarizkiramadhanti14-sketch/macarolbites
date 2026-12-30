import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart,
  Home,
  LayoutDashboard,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Store,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AccountView } from './components/AccountView';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { FoodImage } from './components/FoodImage';
import { OrderDetailView } from './components/OrderDetailView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { apiFetch, ApiError } from './lib/api';
import {
  formatRupiah,
  type BankAccount,
  type CartItem,
  type CartState,
  type Category,
  type Order,
  type Product,
  type StoreInfo,
  type User,
} from './types';

const HERO_IMAGE = '/src/assets/images/hero_risol_spread_1798246363739.jpg';

type PageView = 'home' | 'checkout' | 'order' | 'account' | 'admin';
type AccountTab = 'orders' | 'wishlist' | 'addresses' | 'notifications' | 'profile';

const EMPTY_CART: CartState = { items: [], subtotal: 0, totalCount: 0 };
const DEFAULT_BANK: BankAccount = {
  bankName: 'Bank Transfer',
  accountNumber: 'Belum dikonfigurasi',
  accountHolder: 'MacarolbitesKU',
};

export default function App() {
  const [view, setView] = useState<PageView>('home');
  const [accountTab, setAccountTab] = useState<AccountTab>('orders');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [bannerDismissed, setBannerDismissed] = useState(false);

  // Data state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [unreadNotif, setUnreadNotif] = useState(0);
  const [storeInfo, setStoreInfo] = useState<StoreInfo | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [cart, setCart] = useState<CartState>(EMPTY_CART);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  // Buy Now temporary items
  const [buyNowItems, setBuyNowItems] = useState<CartItem[] | null>(null);

  // Filters
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');

  // Modals / Drawers
  const [authOpen, setAuthOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register' | 'admin_setup'>('login');
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const catalogRef = useRef<HTMLElement | null>(null);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const fetchCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [cRes, pRes, infoRes] = await Promise.all([
        apiFetch<{ categories: Category[] }>('/api/categories'),
        apiFetch<{ products: Product[] }>('/api/products'),
        apiFetch<StoreInfo>('/api/store-info'),
      ]);
      setCategories(cRes.categories);
      setProducts(pRes.products);
      setStoreInfo(infoRes);
    } catch {
      notify('error', 'Gagal memuat katalog produk dari server.');
    } finally {
      setLoadingCatalog(false);
    }
  }, [notify]);

  const fetchUserData = useCallback(async () => {
    try {
      const [cartRes, wishRes] = await Promise.all([
        apiFetch<CartState>('/api/cart'),
        apiFetch<{ productIds: string[] }>('/api/wishlist'),
      ]);
      setCart(cartRes);
      setWishlistIds(wishRes.productIds);
    } catch {
      setCart(EMPTY_CART);
      setWishlistIds([]);
    }
  }, []);

  const fetchSession = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: User | null; unreadNotifications: number }>('/api/auth/me');
      setUser(res.user);
      setUnreadNotif(res.unreadNotifications || 0);
      if (res.user) {
        await fetchUserData();
      } else {
        setCart(EMPTY_CART);
        setWishlistIds([]);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, [fetchUserData]);

  useEffect(() => {
    fetchCatalog();
    fetchSession();
  }, [fetchCatalog, fetchSession]);

  const filteredProducts = useMemo(() => {
    let list = [...products];
    if (activeCategory !== 'all') {
      list = list.filter((p) => p.categoryId === activeCategory);
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          (p.categoryName?.toLowerCase().includes(q) ?? false),
      );
    }
    if (sortBy === 'price_asc') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'price_desc') list.sort((a, b) => b.price - a.price);
    else list.sort((a, b) => a.sortOrder - b.sortOrder);
    return list;
  }, [products, activeCategory, searchQuery, sortBy]);

  const featuredProducts = useMemo(
    () => products.filter((p) => p.isFeatured).slice(0, 4),
    [products],
  );

  const openLogin = (mode: 'login' | 'register' | 'admin_setup' = 'login') => {
    setAuthInitialMode(mode);
    setAuthOpen(true);
  };

  const handleAuthenticated = async (loggedInUser: User) => {
    setUser(loggedInUser);
    await fetchUserData();
    await fetchCatalog();
    if (loggedInUser.role === 'admin' && authInitialMode === 'admin_setup') {
      setView('admin');
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // tetap bersihkan state lokal
    }
    setUser(null);
    setCart(EMPTY_CART);
    setWishlistIds([]);
    setUnreadNotif(0);
    setView('home');
    notify('info', 'Anda telah keluar dari akun.');
  };

  const handleToggleWishlist = async (productId: string) => {
    if (!user) {
      notify('info', 'Masuk terlebih dahulu untuk menyimpan wishlist.');
      openLogin('login');
      return;
    }
    try {
      const res = await apiFetch<{ saved: boolean }>('/api/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ productId }),
      });
      setWishlistIds((prev) =>
        res.saved ? [...prev, productId] : prev.filter((id) => id !== productId),
      );
      notify('success', res.saved ? 'Disimpan ke Wishlist.' : 'Dihapus dari Wishlist.');
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Gagal memperbarui Wishlist.');
    }
  };

  const handleAddToCart = async (
    product: Product,
    variantId: string | null = null,
    quantity = 1,
  ) => {
    if (!user) {
      notify('info', 'Masuk terlebih dahulu untuk menambahkan ke keranjang.');
      openLogin('login');
      return;
    }
    try {
      const res = await apiFetch<CartState>('/api/cart/items', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, variantId, quantity }),
      });
      setCart(res);
      notify('success', `${product.name} ditambahkan ke keranjang.`);
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Gagal menambahkan ke keranjang.');
    }
  };

  const handleUpdateCartQty = async (itemId: string, quantity: number) => {
    try {
      const res = await apiFetch<CartState>(`/api/cart/items/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify({ quantity }),
      });
      setCart(res);
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Gagal mengubah jumlah.');
    }
  };

  const handleRemoveCartItem = async (itemId: string) => {
    try {
      const res = await apiFetch<CartState>(`/api/cart/items/${itemId}`, {
        method: 'DELETE',
      });
      setCart(res);
    } catch (err) {
      notify('error', err instanceof ApiError ? err.message : 'Gagal menghapus item.');
    }
  };

  const handleBuyNow = (product: Product, variantId: string | null, quantity: number) => {
    if (!user) {
      notify('info', 'Masuk terlebih dahulu untuk melanjutkan pembelian.');
      openLogin('login');
      return;
    }
    const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
    const unitPrice = Math.max(0, product.price + (variant?.priceDelta ?? 0));
    const primary = product.images[0];
    setBuyNowItems([
      {
        id: `bn-${product.id}`,
        productId: product.id,
        productName: product.name,
        categoryName: product.categoryName || '',
        imageUrl: primary?.url || '',
        cropPreset: primary?.cropPreset,
        variantId: variant?.id || null,
        variantName: variant?.name || null,
        unitPrice,
        quantity,
        maxStock: variant ? variant.stock : product.stock,
        lineTotal: unitPrice * quantity,
      },
    ]);
    setView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOrderCreated = async (order: Order) => {
    setBuyNowItems(null);
    await fetchUserData();
    await fetchCatalog();
    setSelectedOrderId(order.id);
    setView('order');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToCatalog = () => {
    setView('home');
    window.setTimeout(() => {
      catalogRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const openAccount = (tab: AccountTab = 'orders') => {
    if (!user) {
      openLogin('login');
      return;
    }
    setAccountTab(tab);
    setView('account');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FCFBF9] text-[#2A1F1D] pb-16 md:pb-0">
      {/* Slim Dismissible Announcement Banner */}
      {!bannerDismissed && view === 'home' && (
        <div className="bg-[#6B1626] text-white text-xs h-9 px-4 flex items-center justify-center relative">
          <p className="truncate pr-6">
            Pesan Risol Macalognese, Add-Ons, dan Dessert langsung dari toko resmi MacarolbitesKU.
          </p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            className="absolute right-3 p-1 text-white/80 hover:text-white"
            aria-label="Tutup pengumuman"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E6DBD0]">
        <div className="max-w-7xl mx-auto h-14 md:h-16 px-4 md:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => {
              setView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg md:text-xl font-bold tracking-tight text-[#6B1626] whitespace-nowrap shrink-0"
          >
            MacarolbitesKU
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6C5D56]">
            <button
              type="button"
              onClick={() => {
                setView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:text-[#6B1626] transition-colors whitespace-nowrap shrink-0 ${
                view === 'home' ? 'text-[#6B1626] font-semibold' : ''
              }`}
            >
              Beranda
            </button>
            <button
              type="button"
              onClick={scrollToCatalog}
              className="hover:text-[#6B1626] transition-colors whitespace-nowrap shrink-0"
            >
              Katalog
            </button>
            <button
              type="button"
              onClick={() => openAccount('orders')}
              className={`hover:text-[#6B1626] transition-colors whitespace-nowrap shrink-0 ${
                view === 'account' || view === 'order' ? 'text-[#6B1626] font-semibold' : ''
              }`}
            >
              Pesanan Saya
            </button>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  setView('admin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`hover:text-[#6B1626] transition-colors whitespace-nowrap shrink-0 ${
                  view === 'admin' ? 'text-[#6B1626] font-semibold' : ''
                }`}
              >
                Dashboard
              </button>
            )}
          </nav>

          {/* Zone 3: Primary action cluster */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative p-2 rounded-lg text-[#2A1F1D] hover:bg-[#F5EFE6] transition-colors"
              aria-label="Buka keranjang belanja"
            >
              <ShoppingBag className="w-5 h-5" />
              {cart.totalCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#6B1626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cart.totalCount}
                </span>
              )}
            </button>

            {authReady && user ? (
              <button
                type="button"
                onClick={() => openAccount('orders')}
                className="relative inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span className="max-w-[90px] truncate hidden sm:inline">
                  {user.fullName.split(' ')[0]}
                </span>
                {unreadNotif > 0 && (
                  <span className="text-[10px] bg-white text-[#6B1626] rounded px-1 tabular-nums">
                    {unreadNotif}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openLogin('login')}
                className="px-4 py-2 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Masuk
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {view === 'home' && (
          <>
            {/* Editorial Split Hero */}
            <section className="bg-[#F5EFE6] border-b border-[#E6DBD0]">
              <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-6 px-5 md:px-10 lg:px-12 py-10 md:py-16 flex flex-col justify-center space-y-5">
                  <p className="text-xs font-semibold text-[#6B1626] tracking-wide">
                    Toko Resmi MacarolbitesKU
                  </p>
                  <h1 className="font-display text-[clamp(2rem,4vw,3.4rem)] leading-[1.08] font-semibold text-[#2A1F1D] text-balance">
                    Risol Macalognese, saus pilihan, dan dessert box favorit Anda.
                  </h1>
                  <p className="text-sm md:text-base text-[#6C5D56] max-w-md leading-relaxed">
                    Pesan langsung dari katalog resmi kami dengan pilihan QRIS (SIMULASI), transfer bank manual, atau bayar di tempat.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={scrollToCatalog}
                      className="px-6 py-3 rounded-lg bg-[#6B1626] hover:bg-[#50101C] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      Lihat Menu Lengkap
                    </button>
                    {!storeInfo?.hasAdmin && (
                      <button
                        type="button"
                        onClick={() => openLogin('admin_setup')}
                        className="px-5 py-3 rounded-lg border border-[#6B1626]/30 text-[#6B1626] hover:bg-white text-sm font-semibold transition-colors whitespace-nowrap"
                      >
                        Atur Akun Admin
                      </button>
                    )}
                  </div>
                </div>
                <div className="lg:col-span-6 relative min-h-[260px] lg:min-h-[420px]">
                  <FoodImage
                    src={HERO_IMAGE}
                    alt="Risol Macalognese MacarolbitesKU dengan saus keju dan chili oil"
                    className="w-full h-full lg:absolute lg:inset-0"
                  />
                </div>
              </div>
            </section>

            {/* Rekomendasi Pilihan */}
            {featuredProducts.length > 0 && (
              <section className="max-w-7xl mx-auto px-4 md:px-6 pt-10 md:pt-14">
                <div className="flex items-end justify-between gap-4 mb-6">
                  <div>
                    <p className="text-xs text-[#6B1626] font-semibold">Pilihan Toko</p>
                    <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#2A1F1D] mt-0.5">
                      Rekomendasi untuk Anda
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={scrollToCatalog}
                    className="text-xs font-semibold text-[#6B1626] hover:underline whitespace-nowrap"
                  >
                    Semua menu
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
                  {featuredProducts.map((product) => {
                    const img = product.images[0];
                    const wishlisted = wishlistIds.includes(product.id);
                    return (
                      <article
                        key={product.id}
                        className="group bg-white rounded-xl border border-[#E6DBD0] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(product)}
                          className="relative aspect-[4/3] w-full text-left overflow-hidden"
                        >
                          <FoodImage
                            src={img?.url}
                            alt={img?.altText || product.name}
                            cropPreset={img?.cropPreset}
                            className="w-full h-full"
                            imgClassName="group-hover:scale-[1.03]"
                          />
                        </button>
                        <div className="p-3.5 md:p-4 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <p className="text-[11px] text-[#6C5D56] truncate">
                              {product.categoryName}
                            </p>
                            <button
                              type="button"
                              onClick={() => setSelectedProduct(product)}
                              className="text-sm md:text-[15px] font-semibold text-[#2A1F1D] hover:text-[#6B1626] text-left mt-0.5 line-clamp-2 leading-snug"
                            >
                              {product.name}
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm md:text-base font-bold text-[#6B1626] tabular-nums">
                              {formatRupiah(product.price)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleWishlist(product.id)}
                                className={`p-1.5 rounded-md transition-colors ${
                                  wishlisted ? 'text-[#6B1626]' : 'text-[#6C5D56] hover:text-[#6B1626]'
                                }`}
                                aria-label="Wishlist"
                              >
                                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                              </button>
                              <button
                                type="button"
                                disabled={product.stock <= 0}
                                onClick={() => handleAddToCart(product, null, 1)}
                                className="p-1.5 rounded-md bg-[#F5EFE6] hover:bg-[#6B1626] text-[#6B1626] hover:text-white transition-colors disabled:opacity-40"
                                aria-label={`Tambah ${product.name} ke keranjang`}
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Katalog Produk Lengkap */}
            <section
              ref={catalogRef}
              id="katalog"
              className="max-w-7xl mx-auto px-4 md:px-6 py-12 md:py-16 space-y-6"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E6DBD0] pb-5">
                <div>
                  <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#2A1F1D]">
                    Katalog Produk
                  </h2>
                  <p className="text-xs text-[#6C5D56] mt-1 tabular-nums">
                    Menampilkan {filteredProducts.length} produk tersedia
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 w-full md:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="w-4 h-4 text-[#6C5D56] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari risol, saus, dessert..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#E6DBD0] bg-white text-sm focus:outline-none focus:border-[#6B1626]"
                    />
                  </div>
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as 'default' | 'price_asc' | 'price_desc')
                    }
                    className="px-3 py-2 rounded-lg border border-[#E6DBD0] bg-white text-sm text-[#2A1F1D] focus:outline-none focus:border-[#6B1626]"
                  >
                    <option value="default">Urutan default</option>
                    <option value="price_asc">Harga terendah</option>
                    <option value="price_desc">Harga tertinggi</option>
                  </select>
                </div>
              </div>

              {/* Interactive Category Filter Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeCategory === 'all'
                      ? 'bg-[#6B1626] text-white'
                      : 'bg-[#F5EFE6] text-[#6C5D56] hover:text-[#2A1F1D]'
                  }`}
                >
                  Semua Menu
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      activeCategory === cat.id
                        ? 'bg-[#6B1626] text-white'
                        : 'bg-[#F5EFE6] text-[#6C5D56] hover:text-[#2A1F1D]'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              {/* Product Grid */}
              {loadingCatalog ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-[#E6DBD0] bg-white overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-[#F5EFE6]" />
                      <div className="p-4 space-y-2">
                        <div className="h-3 w-1/2 bg-[#F5EFE6] rounded" />
                        <div className="h-4 w-3/4 bg-[#EAE0D2] rounded" />
                        <div className="h-4 w-1/3 bg-[#F5EFE6] rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="p-12 rounded-xl border border-[#E6DBD0] bg-white text-center space-y-2">
                  <p className="text-sm font-semibold text-[#2A1F1D]">
                    Produk tidak ditemukan
                  </p>
                  <p className="text-xs text-[#6C5D56]">
                    Coba kata kunci pencarian atau kategori lain.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveCategory('all');
                    }}
                    className="mt-2 px-4 py-2 rounded-lg bg-[#F5EFE6] text-xs font-semibold text-[#6B1626]"
                  >
                    Reset Filter
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
                  {filteredProducts.map((product) => {
                    const img = product.images[0];
                    const wishlisted = wishlistIds.includes(product.id);
                    const soldOut = product.stock <= 0;
                    return (
                      <article
                        key={product.id}
                        className="group bg-white rounded-xl border border-[#E6DBD0] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(product)}
                          className="relative aspect-[4/3] w-full overflow-hidden text-left"
                        >
                          <FoodImage
                            src={img?.url}
                            alt={img?.altText || product.name}
                            cropPreset={img?.cropPreset}
                            className={`w-full h-full ${soldOut ? 'opacity-60' : ''}`}
                            imgClassName="group-hover:scale-[1.03]"
                          />
                        </button>

                        <div className="p-3.5 md:p-4 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#6C5D56]">
                              <span className="truncate">{product.categoryName}</span>
                              <span className="tabular-nums shrink-0">
                                {soldOut ? 'Habis' : `Stok ${product.stock}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedProduct(product)}
                              className="text-sm md:text-[15px] font-semibold text-[#2A1F1D] hover:text-[#6B1626] text-left mt-1 line-clamp-2 leading-snug"
                            >
                              {product.name}
                            </button>
                          </div>

                          <div className="pt-2 border-t border-[#F5EFE6] flex items-center justify-between gap-2">
                            <span className="text-sm md:text-[15px] font-bold text-[#6B1626] tabular-nums">
                              {formatRupiah(product.price)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleWishlist(product.id)}
                                className={`p-1.5 rounded-md transition-colors ${
                                  wishlisted ? 'text-[#6B1626]' : 'text-[#6C5D56] hover:text-[#6B1626]'
                                }`}
                                aria-label="Simpan wishlist"
                              >
                                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                              </button>
                              <button
                                type="button"
                                disabled={soldOut}
                                onClick={() => handleAddToCart(product, null, 1)}
                                className="px-2.5 py-1.5 rounded-md bg-[#6B1626] hover:bg-[#50101C] text-white text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap"
                              >
                                + Keranjang
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {view === 'checkout' && user && (
          <CheckoutView
            user={user}
            items={buyNowItems || cart.items}
            isBuyNow={Boolean(buyNowItems)}
            onBack={() => {
              setBuyNowItems(null);
              setView('home');
            }}
            onOrderCreated={handleOrderCreated}
            onNotify={notify}
          />
        )}

        {view === 'order' && user && (
          <OrderDetailView
            orderId={selectedOrderId}
            bankAccount={storeInfo?.bankAccount || DEFAULT_BANK}
            onBack={() => {
              setAccountTab('orders');
              setView('account');
            }}
            onNotify={notify}
          />
        )}

        {view === 'account' && user && (
          <AccountView
            user={user}
            initialTab={accountTab}
            onOpenOrder={(id) => {
              setSelectedOrderId(id);
              setView('order');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenProduct={(p) => setSelectedProduct(p)}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onNotificationsRead={() => setUnreadNotif(0)}
            onNotify={notify}
          />
        )}

        {view === 'admin' && user?.role === 'admin' && (
          <AdminDashboard
            onBackToStore={() => setView('home')}
            onCatalogChanged={fetchCatalog}
            onNotify={notify}
          />
        )}
      </main>

      {/* Clean Footer */}
      <footer className="bg-[#F5EFE6] border-t border-[#E6DBD0] mt-auto">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
          <div>
            <p className="font-display text-lg font-bold text-[#6B1626]">MacarolbitesKU</p>
            <p className="text-xs text-[#6C5D56] mt-2 leading-relaxed max-w-xs">
              Risol Macalognese, Add-Ons Saus, dan Dessert Box. Pemesanan terkelola dengan status pesanan transparan.
            </p>
          </div>
          <div className="space-y-2 text-xs text-[#6C5D56]">
            <p className="font-semibold text-[#2A1F1D]">Menu Cepat</p>
            <button type="button" onClick={scrollToCatalog} className="block hover:text-[#6B1626]">
              Katalog Produk
            </button>
            <button type="button" onClick={() => openAccount('orders')} className="block hover:text-[#6B1626]">
              Lacak Pesanan
            </button>
            <button type="button" onClick={() => openAccount('wishlist')} className="block hover:text-[#6B1626]">
              Wishlist
            </button>
          </div>
          <div className="space-y-2 text-xs text-[#6C5D56]">
            <p className="font-semibold text-[#2A1F1D]">Akses Pengelola</p>
            {user?.role === 'admin' ? (
              <button
                type="button"
                onClick={() => {
                  setView('admin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="block font-semibold text-[#6B1626] hover:underline"
              >
                Buka Dashboard Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openLogin('admin_setup')}
                className="block hover:text-[#6B1626]"
              >
                Masuk / Penetapan Admin Toko
              </button>
            )}
            <p className="pt-2 text-[11px] text-[#6C5D56]/80">
              © {new Date().getFullYear()} MacarolbitesKU. Hak cipta dilindungi.
            </p>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (Compact <= 56px) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white border-t border-[#E6DBD0] grid grid-cols-5">
        {[
          { label: 'Beranda', icon: Home, active: view === 'home', action: () => setView('home') },
          { label: 'Katalog', icon: Store, active: false, action: scrollToCatalog },
          {
            label: 'Wishlist',
            icon: Heart,
            active: view === 'account' && accountTab === 'wishlist',
            action: () => openAccount('wishlist'),
          },
          {
            label: 'Pesanan',
            icon: Package,
            active: (view === 'account' && accountTab === 'orders') || view === 'order',
            action: () => openAccount('orders'),
          },
          user?.role === 'admin'
            ? { label: 'Admin', icon: LayoutDashboard, active: view === 'admin', action: () => setView('admin') }
            : { label: 'Akun', icon: UserIcon, active: view === 'account' && accountTab === 'profile', action: () => openAccount('profile') },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                item.active ? 'text-[#6B1626]' : 'text-[#6C5D56]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      <AuthModal
        open={authOpen}
        initialMode={authInitialMode}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
        onNotify={notify}
      />

      <ProductDetailModal
        product={selectedProduct}
        wishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
        onClose={() => setSelectedProduct(null)}
        onToggleWishlist={handleToggleWishlist}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
      />

      <CartDrawer
        open={cartOpen}
        cart={cart}
        isAuthenticated={Boolean(user)}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemove={handleRemoveCartItem}
        onCheckout={() => {
          setBuyNowItems(null);
          setView('checkout');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onRequireLogin={() => openLogin('login')}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
