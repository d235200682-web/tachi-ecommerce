-- Dữ liệu mẫu nhóm Nhà thông minh + bổ sung hãng / mã / giá gốc cho sản phẩm mẫu cũ.
-- Chạy được nhiều lần (bỏ qua mã đã tồn tại).
insert into public.products (name, price, old_price, category, brand, sku, stock, image_url) values
  ('Ổ cắm điện đa năng LDNIO SC10610 - 10 chấu, 5 USB-A, 1 Type-C', 329000, 499000, 'Ổ cắm & công tắc', 'LDNIO', 'OC-SC10610', 40, '🔌'),
  ('Ổ cắm điện đa năng LDNIO SC4408 - 4 chấu, 4 USB-A', 219000, 399000, 'Ổ cắm & công tắc', 'LDNIO', 'OC-SC4408', 55, '🔌'),
  ('Ổ cắm điện thông minh LDNIO SCW3451 - 3 chấu, 3 USB, 1 Type-C', 379000, 699000, 'Ổ cắm & công tắc', 'LDNIO', 'OC-SCW3451', 30, '🔌'),
  ('Bộ đèn dán tường Nanoleaf Canvas - Hình vuông - 9 miếng', 4699000, 5999000, 'Đèn thông minh', 'Nanoleaf', 'DN-CANVAS9', 8, '💡'),
  ('Bộ đèn dán tường Nanoleaf Lines - Dạng thanh - 9 miếng', 5889000, 6099000, 'Đèn thông minh', 'Nanoleaf', 'DN-LINES9', 6, '💡'),
  ('Bộ đèn dán tường Nanoleaf Hexagon - Lục giác - 9 miếng', 5889000, 6099000, 'Đèn thông minh', 'Nanoleaf', 'DN-HEXA9', 6, '💡'),
  ('Bộ mở rộng Nanoleaf Hexagon - Lục giác - 3 miếng', 1649000, 1999000, 'Đèn thông minh', 'Nanoleaf', 'DN-HEXA3', 12, '💡'),
  ('Bộ mở rộng Nanoleaf Canvas - Hình vuông - 4 miếng', 1499000, 1999000, 'Đèn thông minh', 'Nanoleaf', 'DN-CANVAS4', 0, '💡'),
  ('Bộ mở rộng Nanoleaf Triangles Mini - Tam giác - 10 miếng', 2619000, 2999000, 'Đèn thông minh', 'Nanoleaf', 'DN-TRIMINI10', 10, '💡'),
  ('Bộ mở rộng Nanoleaf Lines - Dạng thanh - 3 miếng', 1649000, 1999000, 'Đèn thông minh', 'Nanoleaf', 'DN-LINES3', 14, '💡')
on conflict (sku) do nothing;

update public.products p set brand = v.brand, sku = v.sku, old_price = v.old_price
from (values
  ('Áo thun Cotton TaChi Basic', 'TaChi', 'TC-AOTHUN01', 187000),
  ('Tai nghe Bluetooth Chống Ồn', 'TaChi Audio', 'TN-ANC01', 612000),
  ('Bình giữ nhiệt Inox 500ml', 'TaChi Home', 'GD-BINH500', 150000),
  ('Kem chống nắng dưỡng ẩm', 'TaChi Beauty', 'MP-KCN01', 312000),
  ('Giày chạy bộ nhẹ êm', 'TaChi Sport', 'TT-GIAY01', null),
  ('Đồng hồ thông minh TaChi Fit', 'TaChi', 'DT-FIT01', 990000),
  ('Chảo chống dính 26cm', 'TaChi Home', 'GD-CHAO26', null),
  ('Sách "Điện toán đám mây căn bản"', 'TaChi Books', 'SA-DTDM01', null)
) as v(name, brand, sku, old_price)
where p.name = v.name and p.sku is null;
