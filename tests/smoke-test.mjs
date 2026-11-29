// Kiểm thử TaChi trên Supabase Cloud thật (TC1–TC4 ở Bảng 2.11 + kiểm tra bảo mật Bảng 2.6).
// Chạy:  node tests/smoke-test.mjs        (từ thư mục gốc dự án, sau khi đã `supabase link`)
// Kịch bản tự tạo tài khoản/dữ liệu thử gắn nhãn kt_ / [KIỂM THỬ] và tự xoá khi kết thúc.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const cfg = readFileSync(new URL('../supabase-config.js', import.meta.url), 'utf8');
const URL_ = /SUPABASE_URL\s*=\s*'([^']+)'/.exec(cfg)?.[1];
const KEY = /SUPABASE_ANON_KEY\s*=\s*'([^']+)'/.exec(cfg)?.[1];
if (!URL_ || !KEY || /YOUR-/.test(URL_ + KEY)) { console.error('Chưa cấu hình supabase-config.js'); process.exit(2); }

const anonHeaders = { apikey: KEY, ...(KEY.startsWith('eyJ') ? { Authorization: `Bearer ${KEY}` } : {}) };
const userHeaders = token => ({ apikey: KEY, Authorization: `Bearer ${token}` });

async function call(method, path, { headers = {}, body, prefer } = {}) {
  const res = await fetch(URL_ + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json };
}
const fn = (body, method = 'POST') => call(method, '/functions/v1/username-auth', { headers: anonHeaders, body: method === 'POST' ? body : undefined });
const rest = (method, table, opts = {}) => call(method, `/rest/v1/${table}${opts.query || ''}`, opts);

function sql(query) {
  const r = spawnSync(`npx -y supabase@latest db query --remote --yes "${query.replace(/"/g, '\\"')}"`,
    { cwd: new URL('..', import.meta.url), shell: true, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('db query lỗi: ' + (r.stderr || r.stdout).slice(-300));
  return r.stdout;
}

const results = [];
async function T(id, name, f) {
  try { const d = await f(); results.push({ id, name, ok: true, d: d || '' }); console.log(`  ✅ ${id} ${name}${d ? ' — ' + d : ''}`); }
  catch (e) { results.push({ id, name, ok: false, d: e.message }); console.log(`  ❌ ${id} ${name} — ${e.message}`); }
}
const expect = (c, m) => { if (!c) throw new Error(m); };
const denied = r => r.status >= 400 && r.body && r.body.code === '42501';

const tag = Math.random().toString(36).slice(2, 7);
const u1 = `kt_${tag}`, u2 = `kt_${tag}_b`, pw = 'KiemThu#2026';
let tok1, tok2, productId, productStock;
const orderId = randomUUID(), complaintId = randomUUID();

console.log(`\nTaChi · kiểm thử trên ${URL_}\n`);
try {
  console.log('Edge Function username-auth');
  await T('TC1.0', 'OPTIONS (CORS) → 200, GET → 405', async () => {
    const o = await call('OPTIONS', '/functions/v1/username-auth', { headers: anonHeaders });
    const g = await fn(null, 'GET');
    expect(o.status === 200 && g.status === 405, `${o.status}/${g.status}`); return 'OPTIONS 200 · GET 405';
  });
  await T('TC1.1', 'Dữ liệu sai định dạng → 400', async () => {
    const a = await fn({ action: 'register', username: 'Nam Dang', password: pw });
    const b = await fn({ action: 'register', username: u1, password: '1234567' });
    const c = await fn({ action: 'delete', username: u1, password: pw });
    expect(a.status === 400 && b.status === 400 && c.status === 400, `${a.status}/${b.status}/${c.status}`); return '3/3 trả 400';
  });
  await T('TC1', 'Đăng ký hợp lệ → 200, có phiên đăng nhập', async () => {
    const r = await fn({ action: 'register', username: '  ' + u1.toUpperCase(), password: pw });
    expect(r.status === 200 && r.body.session?.access_token, `${r.status} ${JSON.stringify(r.body)}`);
    tok1 = r.body.session.access_token;
    const r2 = await fn({ action: 'register', username: u2, password: pw });
    expect(r2.status === 200, 'tài khoản thứ hai: ' + r2.status); tok2 = r2.body.session.access_token;
    return `tên chuẩn hoá "${r.body.username}" · vai trò ${r.body.role}`;
  });
  await T('TC1.2', 'Đăng ký trùng tên → 409', async () => {
    const r = await fn({ action: 'register', username: u1, password: pw }); expect(r.status === 409, String(r.status)); return '409';
  });
  await T('TC1.3', 'Đăng nhập đúng → 200; sai mật khẩu / sai tên → 401 cùng thông báo', async () => {
    const ok = await fn({ action: 'login', username: u1, password: pw });
    const a = await fn({ action: 'login', username: u1, password: 'SaiMatKhau1' });
    const b = await fn({ action: 'login', username: `khong_co_${tag}`, password: pw });
    expect(ok.status === 200, 'login ' + ok.status); expect(a.status === 401 && b.status === 401, `${a.status}/${b.status}`);
    expect(a.body.error === b.body.error, 'thông báo khác nhau'); return `200 · 401/401 "${a.body.error}"`;
  });

  console.log('Bảo mật (GRANT + RLS)');
  await T('SEC1', 'Khóa công khai không đọc được username_accounts', async () => {
    const r = await rest('GET', 'username_accounts', { headers: anonHeaders, query: '?select=*' });
    expect(denied(r), `${r.status} ${JSON.stringify(r.body).slice(0, 120)}`); return `${r.status} · ${r.body.code}`;
  });
  await T('SEC2', 'Người dùng đã đăng nhập cũng không đọc được username_accounts', async () => {
    const r = await rest('GET', 'username_accounts', { headers: userHeaders(tok1), query: '?select=*' });
    expect(denied(r), `${r.status}`); return `${r.status} · ${r.body.code}`;
  });
  await T('SEC3', 'my_role() của tài khoản mới = customer', async () => {
    const r = await call('POST', '/rest/v1/rpc/my_role', { headers: userHeaders(tok1), body: {} });
    expect(r.status === 200 && r.body === 'customer', `${r.status} ${JSON.stringify(r.body)}`); return 'customer';
  });
  await T('SEC4', 'Khách (anon) và customer không đăng bán được sản phẩm', async () => {
    const p = { name: '[KIỂM THỬ] trái phép', price: 1000, category: 'Khác', stock: 1 };
    const a = await rest('POST', 'products', { headers: anonHeaders, body: p, prefer: 'return=minimal' });
    const b = await rest('POST', 'products', { headers: userHeaders(tok1), body: p, prefer: 'return=minimal' });
    expect(denied(a) && denied(b), `${a.status}/${b.status}`); return `${a.status}/${b.status} · 42501`;
  });

  console.log('Cấp quyền admin cho tài khoản thử (SQL qua Supabase CLI)');
  sql(`update public.username_accounts set role = 'admin' where username = '${u1}'`);

  console.log('Luồng nghiệp vụ');
  await T('TC2', 'Admin đăng bán → có trong products, trang chủ (anon) đọc được', async () => {
    const r = await rest('POST', 'products', { headers: userHeaders(tok1), body: { name: `[KIỂM THỬ] Ba lô ${tag}`, price: 123000, old_price: 150000, sku: `KT-${tag.toUpperCase()}`, brand: 'Kiểm thử', category: 'Thời trang', stock: 5, image_url: '🎒' }, prefer: 'return=representation' });
    expect(r.status === 201, `${r.status} ${JSON.stringify(r.body).slice(0, 150)}`);
    productId = r.body[0].id;
    const list = await rest('GET', 'products', { headers: anonHeaders, query: '?select=id&order=created_at.desc&limit=1' });
    expect(list.status === 200 && list.body[0].id === productId, 'sản phẩm mới không đứng đầu'); return '201 → GET thấy sản phẩm mới đầu tiên';
  });
  await T('TC2.1', 'Ràng buộc trang danh sách: giá gốc > giá bán, mã SP đúng định dạng và không trùng', async () => {
    const base = { name: '[KIỂM THỬ] x', price: 100000, category: 'Khác', stock: 1 };
    const a = await rest('POST', 'products', { headers: userHeaders(tok1), body: { ...base, old_price: 90000 }, prefer: 'return=minimal' });
    const b = await rest('POST', 'products', { headers: userHeaders(tok1), body: { ...base, sku: 'sai mã!' }, prefer: 'return=minimal' });
    const c = await rest('POST', 'products', { headers: userHeaders(tok1), body: { ...base, sku: `KT-${tag.toUpperCase()}` }, prefer: 'return=minimal' });
    expect(a.body?.code === '23514' && b.body?.code === '23514' && c.body?.code === '23505', `${a.body?.code}/${b.body?.code}/${c.body?.code}`);
    return 'giá gốc thấp 23514 · mã sai 23514 · mã trùng 23505';
  });
  await T('TC3', 'Khách đặt hàng → máy chủ tính lại giá, tổng tiền, trừ tồn kho', async () => {
    const r = await rest('POST', 'orders', { headers: anonHeaders, prefer: 'return=minimal', body: { id: orderId, customer_name: 'Người kiểm thử', phone: '0987654321', address: 'ICTU, Thái Nguyên', items: [{ product_id: productId, name: 'giá giả', price: 1, qty: 2 }], total_amount: 2 } });
    expect(r.status === 201, `${r.status} ${JSON.stringify(r.body).slice(0, 150)}`);
    const anonRead = await rest('GET', 'orders', { headers: anonHeaders, query: `?id=eq.${orderId}` });
    expect(denied(anonRead), 'khách đọc được bảng orders: ' + anonRead.status);
    const o = await rest('GET', 'orders', { headers: userHeaders(tok1), query: `?id=eq.${orderId}` });
    expect(o.status === 200 && o.body.length === 1, 'admin không thấy đơn');
    expect(o.body[0].total_amount === 246000 && o.body[0].items[0].price === 123000, `tổng ${o.body[0].total_amount}`);
    const p = await rest('GET', 'products', { headers: anonHeaders, query: `?id=eq.${productId}&select=stock` });
    productStock = p.body[0].stock; expect(productStock === 3, 'tồn kho ' + productStock);
    return 'giá giả 1đ bị thay bằng 123.000đ · tổng 246.000đ · tồn kho 5 → 3';
  });
  await T('TC3.2', 'Đặt vượt tồn kho / SĐT sai bị chặn', async () => {
    const a = await rest('POST', 'orders', { headers: anonHeaders, prefer: 'return=minimal', body: { customer_name: 'KT', phone: '0987654321', address: 'Thái Nguyên', items: [{ product_id: productId, qty: 99 }], total_amount: 1 } });
    const b = await rest('POST', 'orders', { headers: anonHeaders, prefer: 'return=minimal', body: { customer_name: 'KT', phone: '12345', address: 'Thái Nguyên', items: [{ product_id: productId, qty: 1 }], total_amount: 1 } });
    expect(a.status >= 400 && b.status >= 400, `${a.status}/${b.status}`); return `${a.status} "${a.body?.message}" · ${b.status}`;
  });
  await T('TC4', 'Gửi khiếu nại → admin đồng bộ thấy và xử lý; người khác không đọc được', async () => {
    const r = await rest('POST', 'complaints', { headers: anonHeaders, prefer: 'return=minimal', body: { id: complaintId, user_name: 'Người kiểm thử', contact: 'kt@example.com', subject: 'Khác', content: '[KIỂM THỬ] nội dung' } });
    expect(r.status === 201, `${r.status} ${JSON.stringify(r.body).slice(0, 150)}`);
    const anonRead = await rest('GET', 'complaints', { headers: anonHeaders, query: `?id=eq.${complaintId}` });
    expect(denied(anonRead), 'khách đọc được complaints');
    const cust = await rest('GET', 'complaints', { headers: userHeaders(tok2), query: `?id=eq.${complaintId}` });
    expect(cust.status === 200 && cust.body.length === 0, 'customer đọc được complaints');
    const a = await rest('GET', 'complaints', { headers: userHeaders(tok1), query: `?id=eq.${complaintId}` });
    expect(a.body.length === 1 && a.body[0].status === 'Chờ xử lý', 'admin không thấy phiếu');
    const up = await rest('PATCH', 'complaints', { headers: userHeaders(tok1), query: `?id=eq.${complaintId}`, body: { status: 'Đã xử lý' }, prefer: 'return=representation' });
    expect(up.status === 200 && up.body[0].status === 'Đã xử lý', 'không cập nhật được');
    const anonUp = await rest('PATCH', 'complaints', { headers: anonHeaders, query: `?id=eq.${complaintId}`, body: { status: 'Chờ xử lý' } });
    expect(anonUp.status >= 400, 'khách sửa được phiếu'); return 'anon/customer bị chặn · admin xem và đánh dấu Đã xử lý';
  });
} finally {
  console.log('\nDọn dữ liệu thử…');
  try {
    sql(`delete from public.orders where id = '${orderId}' or customer_name = 'KT'; delete from public.complaints where id = '${complaintId}'; ` +
        (productId ? `delete from public.products where id = '${productId}'; ` : '') +
        `delete from auth.users where id in (select user_id from public.username_accounts where username in ('${u1}','${u2}'));`);
    console.log('  Đã xoá tài khoản, sản phẩm, đơn hàng và khiếu nại thử.');
  } catch (e) { console.log('  ⚠️ Không dọn được: ' + e.message); }
}
const pass = results.filter(r => r.ok).length;
console.log(`\nKết quả: ${pass}/${results.length} ca đạt\n`);
process.exit(pass === results.length ? 0 : 1);
