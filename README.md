# TaChi — Sàn thương mại điện tử trên Vercel + Supabase

Học phần Điện toán đám mây · CNTT K22C · ICTU

- Trang web: https://tachi-ecommerce.vercel.app (`/seller.html`, `/admin.html`)
- Supabase: dự án `fqjzabxzbqmzcbbazkam` · Edge Function `username-auth`
- Mỗi lần push lên `main`, Vercel tự phát hành bản mới (đo được ~13 giây)

| Tệp | Chức năng |
|---|---|
| `index.html` | Người mua: trang danh sách có bộ lọc (danh mục, hãng, mức giá, sẵn hàng), sắp xếp, giá gốc và % giảm, giỏ hàng, đặt hàng, khiếu nại, đăng ký/đăng nhập |
| `seller.html` | Kênh người bán: tổng quan, đăng bán sản phẩm, đơn hàng (vai trò `seller`/`admin`) |
| `admin.html` | Trung tâm quản trị: duyệt đơn, đồng bộ và xử lý khiếu nại (vai trò `admin`) |
| `supabase-config.js` | Kết nối Supabase và các hàm truy cập dữ liệu |
| `app.js`, `styles.css` | Giao diện dùng chung cho 3 trang |
| `supabase/migrations/*.sql` | 4 bảng, ràng buộc, GRANT, RLS, trigger tính giá đơn hàng |
| `supabase/functions/username-auth/index.ts` | Edge Function đăng ký/đăng nhập bằng tên tài khoản |
| `tests/smoke-test.mjs` | Kiểm thử trên đám mây thật (tự dọn dữ liệu thử) |

## Phân quyền

| Bảng | Khách (anon) | customer | seller | admin |
|---|---|---|---|---|
| `username_accounts` | ✗ | ✗ | ✗ | ✗ (chỉ Edge Function / service_role) |
| `products` | xem | xem | xem, đăng, sửa | xem, đăng, sửa |
| `orders` | tạo | tạo | tạo, xem | tạo, xem, đổi trạng thái |
| `complaints` | gửi | gửi | gửi | gửi, xem, xử lý |

Giá và tổng tiền đơn hàng do trigger `prepare_order` tính lại từ bảng `products` (trình duyệt không sửa giá được) và tồn kho được trừ tự động.

Cấp quyền cho một tài khoản (SQL Editor của Supabase hoặc `npx supabase db query --remote`):

```sql
update public.username_accounts set role = 'admin' where username = 'namdang';
```

## Triển khai

1. **Supabase:** tạo dự án vùng Singapore (`ap-southeast-1`), rồi:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   npx supabase functions deploy username-auth --no-verify-jwt --use-api
   ```
2. Điền `SUPABASE_URL` và khóa **publishable/anon** vào `supabase-config.js` (không bao giờ dùng khóa secret/service_role).
3. **GitHub:** đẩy mã lên kho `tachi-ecommerce`, nhánh `main`.
4. **Vercel:** Add New Project → import kho → Framework Preset **Other**, không có lệnh build → Deploy. Từ đó mỗi lần push lên `main` Vercel tự phát hành bản mới.
5. Dữ liệu mẫu (tuỳ chọn): chạy `supabase/seed.sql` rồi `supabase/seed_smart_home.sql` (nhóm Nhà thông minh: ổ cắm, đèn thông minh; bổ sung hãng, mã SP, giá gốc).

## Kiểm thử

```powershell
node tests/smoke-test.mjs
```

Kiểm tra Edge Function (mã 200/400/401/405/409), quyền đọc `username_accounts`, phân quyền đăng bán, giá đơn hàng tính ở máy chủ, tồn kho và luồng khiếu nại. Tài khoản `kt_…` và dữ liệu `[KIỂM THỬ]` được xoá khi kết thúc.
