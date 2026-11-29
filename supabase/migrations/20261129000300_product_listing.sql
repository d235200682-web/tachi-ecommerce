-- Thông tin phục vụ trang danh sách sản phẩm: hãng sản xuất, mã sản phẩm, giá gốc (để hiện % giảm).
alter table public.products
  add column brand text check (brand is null or char_length(brand) between 1 and 60),
  add column sku text unique check (sku is null or sku ~ '^[A-Z0-9-]{3,20}$'),
  add column old_price integer;

alter table public.products
  add constraint products_old_price_check check (old_price is null or old_price > price);

create index products_category_idx on public.products (category);
create index products_brand_idx on public.products (brand);
