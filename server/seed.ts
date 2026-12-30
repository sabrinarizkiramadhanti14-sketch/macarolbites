import type { CategoryRecord, DatabaseSchema, ProductRecord } from './types.ts';

// Exact generated image paths preserved from existing storefront
const IMG_CLASSIC = '/src/assets/images/risol_classic_cut_1798246363878.jpg';
const IMG_CHEESY = '/src/assets/images/risol_cheesy_pull_1798246364296.jpg';
const IMG_MIXBOX = '/src/assets/images/risol_mix_box_1798246364959.jpg';
const IMG_SAUCES = '/src/assets/images/addons_dipping_sauces_1798246365157.jpg';
const IMG_DESSERTS = '/src/assets/images/dessert_box_trio_1798246365934.jpg';

export function buildInitialSeed(): DatabaseSchema {
  const now = new Date().toISOString();

  const categories: CategoryRecord[] = [
    { id: 'cat-risol', slug: 'risol-macalognese', name: 'RISOL MACALOGNESE', sortOrder: 1, createdAt: now },
    { id: 'cat-addons', slug: 'add-ons', name: 'ADD-ONS', sortOrder: 2, createdAt: now },
    { id: 'cat-dessert', slug: 'dessert', name: 'DESSERT', sortOrder: 3, createdAt: now },
  ];

  const makeProduct = (
    id: string,
    categoryId: string,
    slug: string,
    name: string,
    price: number,
    stock: number,
    sortOrder: number,
    imageUrl: string,
    altText: string,
    cropPreset: ProductRecord['images'][number]['cropPreset'],
    isFeatured = false,
  ): ProductRecord => ({
    id,
    categoryId,
    slug,
    name,
    price,
    description: 'Deskripsi produk dapat diperbarui oleh Admin melalui Dashboard MacarolbitesKU.',
    stock,
    isFeatured,
    isActive: true,
    sortOrder,
    images: [
      {
        id: `img-${id}-1`,
        productId: id,
        url: imageUrl,
        altText,
        isPrimary: true,
        sortOrder: 0,
        cropPreset,
        createdAt: now,
      },
    ],
    variants: [],
    createdAt: now,
    updatedAt: now,
  });

  const products: ProductRecord[] = [
    // RISOL MACALOGNESE
    makeProduct('prod-risol-original', 'cat-risol', 'original-10-pcs', 'Original 10 pcs', 45000, 30, 1, IMG_CLASSIC, 'Risol Macalognese Original 10 pcs', 'default', true),
    makeProduct('prod-risol-spicy', 'cat-risol', 'spicy-10-pcs', 'Spicy 10 pcs', 45000, 25, 2, IMG_CLASSIC, 'Risol Macalognese Spicy 10 pcs', 'default', false),
    makeProduct('prod-risol-meat', 'cat-risol', 'meat-10-pcs', 'Meat 10 pcs', 55000, 20, 3, IMG_CLASSIC, 'Risol Macalognese Meat 10 pcs', 'default', false),
    makeProduct('prod-risol-cheesy', 'cat-risol', 'cheesy-10-pcs', 'Cheesy 10 pcs', 75000, 18, 4, IMG_CHEESY, 'Risol Macalognese Cheesy 10 pcs', 'default', true),
    makeProduct('prod-risol-carbonara', 'cat-risol', 'carbonara-10-pcs', 'Carbonara 10 pcs', 75000, 18, 5, IMG_CHEESY, 'Risol Macalognese Carbonara 10 pcs', 'default', true),
    makeProduct('prod-risol-garlic', 'cat-risol', 'creamy-garlic-sauce-10-pcs', 'Creamy Garlic Sauce 10 pcs', 80000, 15, 6, IMG_CHEESY, 'Risol Macalognese Creamy Garlic Sauce 10 pcs', 'default', false),
    makeProduct('prod-risol-mixbox', 'cat-risol', 'mix-box-all-variant-10-pcs', 'Mix Box All Variant 10 pcs', 65000, 24, 7, IMG_MIXBOX, 'Risol Macalognese Mix Box All Variant 10 pcs', 'default', true),

    // ADD-ONS
    makeProduct('prod-addon-cheese', 'cat-addons', 'extra-cheese-sauce', 'Extra Cheese Sauce', 5000, 60, 8, IMG_SAUCES, 'Extra Cheese Sauce', 'tl', false),
    makeProduct('prod-addon-spicy-mayo', 'cat-addons', 'spicy-mayo', 'Spicy Mayo', 5000, 60, 9, IMG_SAUCES, 'Spicy Mayo', 'tr', false),
    makeProduct('prod-addon-bolognese', 'cat-addons', 'extra-bolognese-sauce', 'Extra Bolognese Sauce', 7000, 50, 10, IMG_SAUCES, 'Extra Bolognese Sauce', 'bl', false),
    makeProduct('prod-addon-chili-oil', 'cat-addons', 'chili-oil', 'Chili Oil', 4000, 70, 11, IMG_SAUCES, 'Chili Oil', 'br', false),

    // DESSERT
    makeProduct('prod-dessert-strawberry', 'cat-dessert', 'strawberry-cheesecake', 'Strawberry Cheesecake', 25000, 20, 12, IMG_DESSERTS, 'Strawberry Cheesecake', 'left', true),
    makeProduct('prod-dessert-chocolate', 'cat-dessert', 'chocolate-dessert-box', 'Chocolate Dessert Box', 23000, 20, 13, IMG_DESSERTS, 'Chocolate Dessert Box', 'center', false),
    makeProduct('prod-dessert-tiramisu', 'cat-dessert', 'tiramisu-dessert-box', 'Tiramisu Dessert Box', 20000, 20, 14, IMG_DESSERTS, 'Tiramisu Dessert Box', 'right', true),
  ];

  return {
    version: 1,
    adminSetupClaimed: false,
    users: [],
    sessions: [],
    addresses: [],
    categories,
    products,
    wishlists: [],
    cartItems: [],
    orders: [],
    notifications: [],
    bankAccount: {
      bankName: 'Bank Transfer (Atur di Dashboard Admin)',
      accountNumber: 'Belum dikonfigurasi',
      accountHolder: 'MacarolbitesKU',
    },
  };
}
