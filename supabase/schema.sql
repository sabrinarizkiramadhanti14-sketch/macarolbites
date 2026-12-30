-- =============================================================================
-- MACAROLBITESKU — SUPABASE POSTGRESQL SCHEMA + RLS + STORAGE POLICIES
-- =============================================================================
-- Jalankan file ini di Supabase SQL Editor apabila Anda ingin menghubungkan
-- aplikasi ke proyek Supabase Cloud milik Anda sendiri.

create extension if not exists "pgcrypto";

-- 1. Profiles (terhubung dengan auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  phone text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Addresses
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Rumah',
  recipient_name text not null,
  phone text not null,
  full_address text not null,
  city text not null,
  province text not null,
  postal_code text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 4. Products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  slug text not null unique,
  name text not null,
  price bigint not null check (price >= 0),
  description text not null default '',
  stock int not null default 0 check (stock >= 0),
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Product Images (Storage bucket: product-images)
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  url text not null,
  alt_text text not null default '',
  is_primary boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 6. Product Variants
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  price_delta bigint not null default 0,
  stock int not null default 0 check (stock >= 0),
  is_active boolean not null default true
);

-- 7. Wishlists
create table if not exists public.wishlists (
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- 8. Cart Items
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity int not null check (quantity > 0),
  created_at timestamptz not null default now()
);

-- 9. Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'pending_payment' check (status in (
    'pending_payment', 'payment_review', 'confirmed', 'preparing', 'packing', 'shipped', 'completed', 'cancelled'
  )),
  payment_method text not null check (payment_method in ('qris_sim', 'bank_transfer', 'cod')),
  payment_status text not null default 'unpaid' check (payment_status in (
    'unpaid', 'simulated_paid', 'awaiting_verification', 'verified', 'rejected', 'cod_pending', 'cod_paid', 'refunded'
  )),
  subtotal bigint not null check (subtotal >= 0),
  shipping_cost bigint not null check (shipping_cost >= 0),
  total_amount bigint not null check (total_amount >= 0),
  courier_code text not null default '',
  courier_name text not null default '',
  tracking_number text not null default '',
  shipping_address jsonb not null,
  notes text not null default '',
  payment_proof_path text,
  payment_proof_url text,
  stock_restored boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Order Items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  product_name text not null,
  variant_name text,
  unit_price bigint not null check (unit_price >= 0),
  quantity int not null check (quantity > 0),
  line_total bigint not null check (line_total >= 0)
);

-- 11. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  order_id uuid references public.orders(id) on delete set null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.wishlists enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.notifications enable row level security;

create or replace function public.is_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Profiles: pengguna baca/ubah profil sendiri (tanpa boleh ubah role!), admin baca semua
create policy "profiles_select_own_or_admin" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles_update_own_safe" on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()));

-- Katalog publik baca, hanya admin tulis
create policy "categories_read_all" on public.categories for select using (true);
create policy "categories_admin_write" on public.categories for all using (public.is_admin());
create policy "products_read_active_or_admin" on public.products for select using (is_active = true or public.is_admin());
create policy "products_admin_write" on public.products for all using (public.is_admin());
create policy "product_images_read_all" on public.product_images for select using (true);
create policy "product_images_admin_write" on public.product_images for all using (public.is_admin());
create policy "product_variants_read_all" on public.product_variants for select using (true);
create policy "product_variants_admin_write" on public.product_variants for all using (public.is_admin());

-- Data pribadi customer
create policy "addresses_own" on public.addresses for all using (user_id = auth.uid());
create policy "wishlists_own" on public.wishlists for all using (user_id = auth.uid());
create policy "cart_items_own" on public.cart_items for all using (user_id = auth.uid());
create policy "notifications_own" on public.notifications for all using (user_id = auth.uid());

-- Orders: pemilik & admin dapat melihat; mutasi krusial sebaiknya via server RPC/service role
create policy "orders_select_own_or_admin" on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy "orders_insert_own" on public.orders for insert with check (user_id = auth.uid());
create policy "orders_admin_update" on public.orders for update using (public.is_admin());
create policy "order_items_select_own_or_admin" on public.order_items for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin()))
);

-- =============================================================================
-- STORAGE BUCKETS
-- =============================================================================
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

create policy "product_images_public_read" on storage.objects
  for select using (bucket_id = 'product-images');
create policy "product_images_admin_manage" on storage.objects
  for all using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

create policy "payment_proofs_owner_upload" on storage.objects
  for insert with check (
    bucket_id = 'payment-proofs' and auth.uid() is not null
  );
create policy "payment_proofs_owner_or_admin_read" on storage.objects
  for select using (
    bucket_id = 'payment-proofs' and (
      owner = auth.uid() or public.is_admin()
    )
  );
