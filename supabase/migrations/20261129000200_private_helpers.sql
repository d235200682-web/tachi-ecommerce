-- Theo cảnh báo của Supabase Security Advisor (lint 0028/0029):
-- chuyển các hàm SECURITY DEFINER dùng trong RLS ra khỏi schema public
-- để không gọi được qua /rest/v1/rpc; khách (anon) không gọi được my_role().
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.username_accounts
                 where user_id = auth.uid() and role in ('seller', 'admin'));
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.username_accounts
                 where user_id = auth.uid() and role = 'admin');
$$;

revoke all on function private.is_staff(), private.is_admin() from public;
grant execute on function private.is_staff(), private.is_admin() to authenticated;

alter policy products_insert_staff on public.products with check (private.is_staff());
alter policy products_update_staff on public.products using (private.is_staff()) with check (private.is_staff());
alter policy orders_select_staff on public.orders using (private.is_staff());
alter policy orders_update_admin on public.orders using (private.is_admin()) with check (private.is_admin());
alter policy complaints_select_admin on public.complaints using (private.is_admin());
alter policy complaints_update_admin on public.complaints using (private.is_admin()) with check (private.is_admin());

drop function public.is_staff();
drop function public.is_admin();

-- my_role() chỉ trả về vai trò của chính người gọi; chỉ người đã đăng nhập mới cần.
revoke execute on function public.my_role() from anon;
