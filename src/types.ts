export type UserRole = 'customer' | 'admin';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  createdAt: string;
}

export interface Address {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  fullAddress: string;
  city: string;
  province: string;
  postalCode: string;
  isDefault: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
}

export type CropPreset = 'default' | 'tl' | 'tr' | 'bl' | 'br' | 'left' | 'center' | 'right';

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  filename?: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
  cropPreset?: CropPreset;
}

export interface ProductVariant {
  id: string;
  name: string;
  priceDelta: number;
  stock: number;
  isActive: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  categoryName?: string;
  slug: string;
  name: string;
  price: number;
  description: string;
  stock: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  images: ProductImage[];
  variants: ProductVariant[];
}

export interface CartItem {
  id: string;
  productId: string;
  productName: string;
  categoryName: string;
  imageUrl: string;
  cropPreset?: CropPreset;
  variantId?: string | null;
  variantName?: string | null;
  unitPrice: number;
  quantity: number;
  maxStock: number;
  lineTotal: number;
}

export interface CartState {
  items: CartItem[];
  subtotal: number;
  totalCount: number;
}

export type OrderStatus =
  | 'pending_payment'
  | 'payment_review'
  | 'confirmed'
  | 'preparing'
  | 'packing'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'qris_sim' | 'bank_transfer' | 'cod';

export type PaymentStatus =
  | 'unpaid'
  | 'simulated_paid'
  | 'awaiting_verification'
  | 'verified'
  | 'rejected'
  | 'cod_pending'
  | 'cod_paid'
  | 'refunded';

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  productImage?: string;
  productCropPreset?: CropPreset;
  variantId?: string | null;
  variantName?: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderTimelineEvent {
  id: string;
  status: string;
  label: string;
  note: string;
  actor: string;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerEmail: string;
  customerName: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotal: number;
  shippingCost: number;
  totalAmount: number;
  courierCode: string;
  courierName: string;
  trackingNumber: string;
  shippingAddress: {
    label: string;
    recipientName: string;
    phone: string;
    fullAddress: string;
    city: string;
    province: string;
    postalCode: string;
  };
  notes: string;
  paymentProofUrl?: string | null;
  paymentNote?: string | null;
  stockRestored: boolean;
  items: OrderItem[];
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface ShippingOption {
  code: string;
  name: string;
  eta: string;
  cost: number;
  isLiveApi: boolean;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  orderId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface BankAccount {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface IntegrationInfo {
  configured: boolean;
  label: string;
  note: string;
}

export interface StoreInfo {
  brandName: string;
  bankAccount: BankAccount;
  hasAdmin: boolean;
  adminSetupAvailable: boolean;
  integrations: {
    supabase: IntegrationInfo;
    googleOAuth: IntegrationInfo;
    midtrans: IntegrationInfo;
    shippingApi: IntegrationInfo;
    adminPasscodeEnv: { configured: boolean };
  };
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Menunggu Pembayaran',
  payment_review: 'Verifikasi Pembayaran',
  confirmed: 'Pesanan Diterima',
  preparing: 'Sedang Diproses',
  packing: 'Sedang Dikemas',
  shipped: 'Sedang Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  qris_sim: 'QRIS (SIMULASI)',
  bank_transfer: 'Transfer Bank Manual',
  cod: 'COD (Bayar di Tempat)',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: 'Belum Dibayar',
  simulated_paid: 'Dibayar (SIMULASI)',
  awaiting_verification: 'Menunggu Verifikasi Admin',
  verified: 'Terverifikasi',
  rejected: 'Bukti Ditolak',
  cod_pending: 'Bayar di Tempat',
  cod_paid: 'COD Lunas',
  refunded: 'Dana Dikembalikan',
};

export function formatRupiah(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

export function formatDateId(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function getStatusColorClass(status: OrderStatus): string {
  switch (status) {
    case 'completed':
      return 'text-[#1F5E3B]';
    case 'cancelled':
      return 'text-[#8C1D2C]';
    case 'pending_payment':
    case 'payment_review':
      return 'text-[#8A5A10]';
    case 'shipped':
    case 'packing':
    case 'preparing':
    case 'confirmed':
      return 'text-[#6B1626]';
    default:
      return 'text-[#6C5D56]';
  }
}
