-- =====================================================================
-- Ba bảng nghiệp vụ products, orders, complaints + vai trò + RLS
-- (khắc phục hạn chế ở mục 3.10: quyền của 3 bảng này nay được mô tả
--  ngay trong kho mã nguồn và tạo lại được bằng một lệnh migration)
-- =====================================================================

-- ---------- Vai trò người dùng ----------
-- customer (mặc định khi đăng ký) | seller (đăng bán, xem đơn) | admin (toàn quyền)
-- Cấp quyền bằng SQL Editor, ví dụ:
--   update public.username_accounts set role = 'admin' where username = 'namdang';
alter table public.username_accounts
  add column role text not null default 'customer'
  check (role in ('customer', 'seller', 'admin'));

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select role from public.username_accounts where user_id = auth.uid()),
    case when auth.uid() is null then 'anon' else 'customer' end);
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.username_accounts
                 where user_id = auth.uid() and role in ('seller', 'admin'));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.username_accounts
                 where user_id = auth.uid() and role = 'admin');
$$;

revoke all on function public.my_role(), public.is_staff(), public.is_admin() from public;
grant execute on function public.my_role(), public.is_staff(), public.is_admin() to anon, authenticated;

-- ---------- products ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  price integer not null check (price > 0),
  category text not null default 'Khác' check (char_length(category) between 1 and 40),
  stock integer not null default 0 check (stock >= 0),
  image_url text check (image_url is null or char_length(image_url) <= 500),
  created_at timestamptz not null default now()
);

-- ---------- orders ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(customer_name) between 1 and 100),
  phone text not null check (phone ~ '^0[0-9]{9}$'),
  address text not null check (char_length(address) between 5 and 300),
  items jsonb not null check (jsonb_typeof(items) = 'array'
                              and jsonb_array_length(items) between 1 and 50),
  total_amount integer not null check (total_amount > 0),
  status text not null default 'Chờ duyệt'
    check (status in ('Chờ duyệt', 'Đã duyệt', 'Đang giao', 'Hoàn thành', 'Đã huỷ')),
  created_at timestamptz not null default now()
);

-- ---------- complaints ----------
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  user_name text not null check (char_length(user_name) between 1 and 100),
  contact text not null check (char_length(contact) between 3 and 120),
  subject text not null check (char_length(subject) between 1 and 80),
  content text not null check (char_length(content) between 1 and 2000),
  status text not null default 'Chờ xử lý'
    check (status in ('Chờ xử lý', 'Đang xử lý', 'Đã xử lý')),
  created_at timestamptz not null default now()
);

create index products_created_at_idx on public.products (created_at desc);
create index orders_created_at_idx on public.orders (created_at desc);
create index complaints_created_at_idx on public.complaints (created_at desc);

-- ---------- Đơn hàng: tính lại giá ở phía máy chủ, trừ tồn kho ----------
-- Trình duyệt chỉ gửi product_id và qty; giá, tên và tổng tiền lấy từ bảng products,
-- nên người mua không thể tự sửa giá. items vẫn lưu "ảnh chụp" giá lúc đặt.
create or replace function public.prepare_order()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  it jsonb; p record; q integer;
  fixed jsonb := '[]'::jsonb; total integer := 0;
begin
  for it in select value from jsonb_array_elements(new.items) loop
    q := nullif(it->>'qty', '')::integer;
    if q is null or q < 1 or q > 99 then
      raise exception 'Số lượng không hợp lệ' using errcode = '23514';
    end if;
    select id, name, price, stock into p
      from public.products where id = (it->>'product_id')::uuid for update;
    if not found then
      raise exception 'Sản phẩm không còn tồn tại' using errcode = '23503';
    end if;
    if p.stock < q then
      raise exception 'Sản phẩm "%" không đủ tồn kho', p.name using errcode = '23514';
    end if;
    update public.products set stock = stock - q where id = p.id;
    fixed := fixed || jsonb_build_object('product_id', p.id, 'name', p.name, 'price', p.price, 'qty', q);
    total := total + p.price * q;
  end loop;
  new.items := fixed;
  new.total_amount := total;
  new.status := 'Chờ duyệt';
  new.created_at := now();
  return new;
end $$;

revoke all on function public.prepare_order() from public, anon, authenticated;

create trigger orders_prepare
  before insert on public.orders
  for each row execute function public.prepare_order();

-- ---------- Quyền mức bảng ----------
revoke all on table public.products, public.orders, public.complaints from public, anon, authenticated;
grant all on table public.products, public.orders, public.complaints to service_role;

grant select on table public.products to anon, authenticated;
grant insert, update on table public.products to authenticated;
grant insert on table public.orders to anon, authenticated;
grant select, update on table public.orders to authenticated;
grant insert on table public.complaints to anon, authenticated;
grant select, update on table public.complaints to authenticated;

-- ---------- Row Level Security ----------
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.complaints enable row level security;

-- products: ai cũng xem được; chỉ seller/admin đăng bán và sửa
create policy products_select_all on public.products
  for select to anon, authenticated using (true);
create policy products_insert_staff on public.products
  for insert to authenticated with check (public.is_staff());
create policy products_update_staff on public.products
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- orders: ai cũng đặt được; seller/admin xem; chỉ admin đổi trạng thái
create policy orders_insert_public on public.orders
  for insert to anon, authenticated with check (status = 'Chờ duyệt');
create policy orders_select_staff on public.orders
  for select to authenticated using (public.is_staff());
create policy orders_update_admin on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- complaints: ai cũng gửi được; chỉ admin xem và xử lý
create policy complaints_insert_public on public.complaints
  for insert to anon, authenticated with check (status = 'Chờ xử lý');
create policy complaints_select_admin on public.complaints
  for select to authenticated using (public.is_admin());
create policy complaints_update_admin on public.complaints
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
