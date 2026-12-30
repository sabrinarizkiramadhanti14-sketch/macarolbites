export type UserRole = 'customer' | 'admin';

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  passwordHash: string;
  passwordSalt: string;
  resetTokenHash?: string | null;
  resetTokenExpiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  role: UserRole;
  expiresAt: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  createdAt: string;
}

export interface AddressRecord {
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

export interface CategoryRecord {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
  createdAt: string;
}

export interface ProductImageRecord {
  id: string;
  productId: string;
  url: string;
  filename?: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
  cropPreset?: 'default' | 'tl' | 'tr' | 'bl' | 'br' | 'left' | 'center' | 'right';
  createdAt: string;
}

export interface ProductVariantRecord {
  id: string;
  name: string;
  priceDelta: number;
  stock: number;
  isActive: boolean;
}

export interface ProductRecord {
  id: string;
  categoryId: string;
  slug: string;
  name: string;
  price: number;
  description: string;
  stock: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  images: ProductImageRecord[];
  variants: ProductVariantRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface CartItemRecord {
  id: string;
  userId: string;
  productId: string;
  variantId?: string | null;
  quantity: number;
  createdAt: string;
}

export interface WishlistRecord {
  userId: string;
  productId: string;
  createdAt: string;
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

export interface OrderItemRecord {
  id: string;
  productId: string;
  productName: string;
  productImage?: string;
  productCropPreset?: ProductImageRecord['cropPreset'];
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

export interface OrderRecord {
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
  paymentProofFilename?: string | null;
  paymentProofUrl?: string | null;
  paymentNote?: string | null;
  stockRestored: boolean;
  items: OrderItemRecord[];
  timeline: OrderTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  orderId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface MediaFileRecord {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  data: Buffer;
  isPaymentProof: boolean;
  ownerUserId?: string | null;
}

export interface DatabaseSchema {
  version: number;
  adminSetupClaimed: boolean;
  users: UserRecord[];
  sessions?: SessionRecord[];
  addresses: AddressRecord[];
  categories: CategoryRecord[];
  products: ProductRecord[];
  wishlists: WishlistRecord[];
  cartItems: CartItemRecord[];
  orders: OrderRecord[];
  notifications: NotificationRecord[];
  bankAccount: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  };
}
