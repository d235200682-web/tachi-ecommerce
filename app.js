/* TaChi — giao diện 3 phân hệ dùng chung (index.html, seller.html, admin.html).
   Mọi dữ liệu đọc/ghi qua supabase-config.js → Supabase Cloud. */

// ===================== Tiện ích =====================
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const short = id => String(id || '').slice(0, 8);
const timeStr = d => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: '2-digit' });
const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* bỏ qua */ } },
};
function toast(msg, kind) {
  const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3500);
}
function errText(error) {
  if (!error) return '';
  if (error.code === '42501' || /row-level security|permission denied/i.test(error.message || '')) return 'Bạn không có quyền thực hiện thao tác này';
  if (error.code === '23514' || error.code === '23503' || error.code === 'P0001') return error.message;
  if (error.code === '22P02') return 'Dữ liệu không hợp lệ';
  return error.message || 'Lỗi không xác định';
}
const CATS = ['Ổ cắm & công tắc', 'Đèn thông minh', 'Điện tử', 'Thời trang', 'Gia dụng', 'Mỹ phẩm', 'Sách'];
const EMOJIS = ['🔌', '💡', '📷', '🔔', '👕', '👟', '🎧', '⌚', '📱', '🍳', '🧴', '💄', '📚', '🎒', '☕'];
const PRICE_RANGES = [
  ['all', 'Tất cả', 0, Infinity], ['u500', 'Dưới 500 nghìn', 0, 500000], ['500-1m', 'Từ 500 nghìn - 1 triệu', 500000, 1000000],
  ['1-2m', 'Từ 1 - 2 triệu', 1000000, 2000000], ['2-5m', 'Từ 2 - 5 triệu', 2000000, 5000000], ['o5m', 'Trên 5 triệu', 5000000, Infinity],
];
const SORTS = [['new', 'Mới nhất'], ['asc', 'Giá thấp - cao'], ['desc', 'Giá cao - thấp'], ['discount', 'Giảm nhiều nhất']];
const discountPct = p => (p.old_price && p.old_price > p.price) ? Math.round((1 - p.price / p.old_price) * 100) : 0;
const STATUS_CLASS = { 'Chờ duyệt': 'warn', 'Chờ xử lý': 'warn', 'Đã duyệt': 'info', 'Đang giao': 'info', 'Đang xử lý': 'info', 'Hoàn thành': 'ok', 'Đã xử lý': 'ok', 'Đã huỷ': 'err' };
const ROLE_LABEL = { customer: 'Khách hàng', seller: 'Người bán', admin: 'Quản trị viên' };
const pill = s => `<span class="pill ${STATUS_CLASS[s] || 'info'}">${esc(s)}</span>`;
const HTTP_TEXT = { 200: 'OK', 400: 'Bad Request', 401: 'Unauthorized', 405: 'Method Not Allowed', 409: 'Conflict', 500: 'Internal Server Error', 503: 'Service Unavailable' };

// ===================== Trạng thái =====================
const PAGE = document.body.dataset.page || 'buyer';
const S = {
  q: '', cat: 'Tất cả', sort: 'new', products: [], orders: [], complaints: [], loading: true,
  brands: [], price: 'all', minP: null, maxP: null, inStock: false, filterOpen: false,
  sellerTab: 'dashboard', adminTab: 'overview', selComplaint: null, lastSync: null,
  newImg: '🔌', justAdded: null, profile: null, accessError: null,
};
let cart = store.get('tachi_cart', []);
const saveCart = () => store.set('tachi_cart', cart);
const isStaff = () => S.profile && (S.profile.role === 'seller' || S.profile.role === 'admin');
const isAdmin = () => S.profile && S.profile.role === 'admin';

// ===================== Khung & modal =====================
function render() {
  const view = { buyer: buyerView, seller: sellerView, admin: adminView }[PAGE];
  $('#app').innerHTML = view();
}
function openModal(html, wide) { $('#modal-root').innerHTML = `<div class="modal-bg" onclick="if(event.target===this)closeModal()"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`; }
function closeModal() { $('#modal-root').innerHTML = ''; }
const mh = t => `<div class="modal-h"><h3>${t}</h3><button class="x" onclick="closeModal()" aria-label="Đóng">✕</button></div>`;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function accountLinks() {
  const p = S.profile;
  return p
    ? `<a onclick="openAccount()">👤 ${esc(p.username)} · ${ROLE_LABEL[p.role] || p.role}</a>`
    : `<a onclick="openAuth('login')">Đăng nhập</a><a onclick="openAuth('register')">Đăng ký</a>`;
}
function gate(icon, title, text, extra) {
  return `<div class="card gate"><div class="icon">${icon}</div><h2 style="margin:8px 0">${title}</h2><p class="muted">${text}</p>${extra || ''}</div>`;
}
function gateFor(needed) {
  if (!S.profile) return gate('🔐', 'Cần đăng nhập', `Trang này dành cho ${needed}. Vui lòng đăng nhập bằng tài khoản đã được cấp quyền.`,
    `<button class="btn btn-primary" onclick="openAuth('login')">Đăng nhập</button>`);
  return gate('⛔', 'Chưa có quyền', `Tài khoản <b>${esc(S.profile.username)}</b> đang là ${ROLE_LABEL[S.profile.role] || S.profile.role}. Quản trị viên cấp quyền bằng SQL Editor của Supabase:`,
    `<div class="code">update public.username_accounts\n  set role = '${needed === 'quản trị viên' ? 'admin' : 'seller'}'\n  where username = '${esc(S.profile.username)}';</div><p class="muted">Sau đó đăng xuất và đăng nhập lại.</p><button class="btn" onclick="logout()">Đăng xuất</button>`);
}

// ===================== Tài khoản =====================
function openAuth(mode) {
  openModal(`${mh('Tài khoản TaChi')}
    <div class="seg"><button class="${mode === 'login' ? 'on' : ''}" onclick="openAuth('login')">Đăng nhập</button><button class="${mode === 'register' ? 'on' : ''}" onclick="openAuth('register')">Đăng ký</button></div>
    <form onsubmit="event.preventDefault();doAuth('${mode}',this)">
      <label class="f">Tên đăng nhập</label><input class="inp" name="username" required autocomplete="username" placeholder="vd: namdang">
      <label class="f">Mật khẩu</label><input class="inp" name="password" type="password" required minlength="8" maxlength="128" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}">
      <small class="muted">3–24 ký tự a-z, 0-9, “_” (tự chuyển về chữ thường) · mật khẩu 8–128 ký tự · không cần email.</small>
      <button class="btn btn-primary block" style="margin-top:14px" id="authbtn">${mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</button>
      <div id="authres"></div>
    </form>`);
}
async function doAuth(mode, f) {
  const btn = $('#authbtn'); btn.disabled = true; btn.textContent = 'Đang gọi Edge Function…';
  let r;
  try { r = await callUsernameAuth(mode, f.username.value, f.password.value); }
  catch (e) { r = { status: 0, body: { error: 'Không kết nối được máy chủ' } }; }
  btn.disabled = false; btn.textContent = mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản';
  if (r.status !== 200) {
    $('#authres').innerHTML = `<div class="status-line">POST /functions/v1/username-auth → <b style="color:var(--err)">${r.status} ${HTTP_TEXT[r.status] || ''}</b><br>${esc(r.body && r.body.error)}</div>`;
    return;
  }
  closeModal();
  S.profile = await getCurrentProfile();
  toast((mode === 'register' ? 'Đăng ký thành công, đã đăng nhập: ' : 'Xin chào ') + S.profile.username);
  await loadPage();
}
function openAccount() {
  const p = S.profile; if (!p) return;
  openModal(`${mh('Tài khoản')}
    <div class="kv" style="grid-template-columns:1fr"><div><small>Tên đăng nhập</small><b>${esc(p.username)}</b></div>
    <div><small>Vai trò</small><b>${ROLE_LABEL[p.role] || esc(p.role)}</b></div>
    <div><small>user_id</small><span class="mono">${esc(p.id)}</span></div></div>
    <button class="btn btn-danger block" style="margin-top:14px" onclick="logout()">Đăng xuất</button>`);
}
async function logout() {
  await signOutFromCloud(); S.profile = null; closeModal(); toast('Đã đăng xuất'); await loadPage();
}

// ===================== Phân hệ Người mua =====================
async function loadProducts() {
  S.loading = true;
  const { data, error } = await fetchProductsFromCloud();
  S.loading = false;
  if (error) toast('Không tải được sản phẩm: ' + errText(error), 'err'); else S.products = data;
  render();
}
function searchProducts(q) { S.q = String(q || '').trim(); render(); }
function filterCategory(i) { S.cat = i < 0 ? 'Tất cả' : CATS[i]; S.brands = []; render(); }
function sortProducts(v) { S.sort = v; render(); }
function toggleBrand(i) {
  const b = brandList()[i][0];
  S.brands = S.brands.includes(b) ? S.brands.filter(x => x !== b) : [...S.brands, b]; render();
}
function setPriceRange(key) { S.price = key; S.minP = S.maxP = null; render(); }
function applyCustomPrice(f) {
  const min = Number(f.min.value) || 0, max = Number(f.max.value) || 0;
  if (max && min > max) return toast('Giá "từ" phải nhỏ hơn giá "đến"', 'err');
  S.minP = min || null; S.maxP = max || null; S.price = 'custom'; render();
}
function toggleInStock() { S.inStock = !S.inStock; render(); }
function clearFilters() { Object.assign(S, { q: '', cat: 'Tất cả', brands: [], price: 'all', minP: null, maxP: null, inStock: false }); render(); }
function toggleFilterPanel() { S.filterOpen = !S.filterOpen; render(); }
function priceOk(p) {
  if (S.price === 'custom') return (!S.minP || p.price >= S.minP) && (!S.maxP || p.price <= S.maxP);
  const r = PRICE_RANGES.find(x => x[0] === S.price) || PRICE_RANGES[0];
  return p.price >= r[2] && p.price < r[3];
}
const matchQ = p => !S.q || norm([p.name, p.category, p.brand, p.sku].join(' ')).includes(norm(S.q));
// Hãng có trong danh mục đang xem (kèm số lượng), sắp theo tên
function brandList() {
  const m = new Map();
  S.products.filter(p => p.brand && (S.cat === 'Tất cả' || p.category === S.cat) && matchQ(p))
    .forEach(p => m.set(p.brand, (m.get(p.brand) || 0) + 1));
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'vi'));
}
const imgHtml = p => { const u = p.image_url || '🛍️'; return /^https:\/\//.test(u) ? `<img src="${esc(u)}" alt="" loading="lazy">` : `<span class="emoji">${esc(u)}</span>`; };
const isNew = p => Date.now() - new Date(p.created_at) < 30 * 60000;
function visibleProducts() {
  const list = S.products.filter(p => (S.cat === 'Tất cả' || p.category === S.cat) && matchQ(p)
    && (!S.brands.length || S.brands.includes(p.brand)) && priceOk(p) && (!S.inStock || p.stock > 0));
  const sorters = { new: byNewest, asc: (a, b) => a.price - b.price, desc: (a, b) => b.price - a.price, discount: (a, b) => discountPct(b) - discountPct(a) };
  return list.sort(sorters[S.sort] || byNewest);
}
function filtersPanel() {
  const catCount = c => S.products.filter(p => (c === null || p.category === c) && matchQ(p)).length;
  const brands = brandList();
  const priceLabel = S.price === 'custom' ? `${fmt(S.minP || 0)} ~ ${S.maxP ? fmt(S.maxP) : '…'}` : '';
  return `${S.filterOpen ? '<div class="fbackdrop" onclick="toggleFilterPanel()"></div>' : ''}<aside class="filters card ${S.filterOpen ? 'open' : ''}">
    <div class="row between"><b>☰ Bộ lọc tìm kiếm</b><button class="x only-mobile" onclick="toggleFilterPanel()" aria-label="Đóng">✕</button></div>
    <div class="fgroup"><div class="fh">Danh mục</div>
      <a class="fcat ${S.cat === 'Tất cả' ? 'on' : ''}" onclick="filterCategory(-1)">Tất cả sản phẩm <span>(${catCount(null)})</span></a>
      ${CATS.map((c, i) => `<a class="fcat ${S.cat === c ? 'on' : ''}" onclick="filterCategory(${i})">${esc(c)} <span>(${catCount(c)})</span></a>`).join('')}</div>
    <div class="fgroup"><div class="fh">Hãng sản xuất</div>
      ${brands.length ? `<div class="brands">${brands.map(([b, n], i) => `<label class="bchip ${S.brands.includes(b) ? 'on' : ''}"><input type="checkbox" ${S.brands.includes(b) ? 'checked' : ''} onchange="toggleBrand(${i})">${esc(b)} <small>(${n})</small></label>`).join('')}</div>` : '<small class="muted">Không có hãng nào</small>'}</div>
    <div class="fgroup"><div class="fh">Mức giá</div>
      ${PRICE_RANGES.map(([k, l]) => `<label class="radio"><input type="radio" name="pr" ${S.price === k ? 'checked' : ''} onchange="setPriceRange('${k}')"> ${l}</label>`).join('')}
      <small class="muted" style="display:block;margin:10px 0 6px">Hoặc nhập khoảng giá phù hợp với bạn:</small>
      <form class="prange" onsubmit="event.preventDefault();applyCustomPrice(this)">
        <input class="inp" name="min" type="number" min="0" step="any" placeholder="Từ (đ)" value="${S.minP || ''}" aria-label="Giá từ">
        <span>~</span>
        <input class="inp" name="max" type="number" min="0" step="any" placeholder="Đến (đ)" value="${S.maxP || ''}" aria-label="Giá đến">
        <button class="btn btn-primary sm block">Áp dụng</button>
      </form>${priceLabel ? `<small class="muted">Đang lọc: ${priceLabel}</small>` : ''}</div>
  </aside>`;
}
function activeFilterChips() {
  const chips = [];
  if (S.q) chips.push([`Từ khoá: “${S.q}”`, "searchProducts('')"]);
  if (S.cat !== 'Tất cả') chips.push([S.cat, 'filterCategory(-1)']);
  S.brands.forEach(b => chips.push([b, `S.brands=S.brands.filter(x=>x!==${esc(JSON.stringify(b))});render()`]));
  if (S.price !== 'all') chips.push([S.price === 'custom' ? `${fmt(S.minP || 0)} ~ ${S.maxP ? fmt(S.maxP) : '…'}` : PRICE_RANGES.find(r => r[0] === S.price)[1], "setPriceRange('all')"]);
  if (S.inStock) chips.push(['Sẵn hàng', 'toggleInStock()']);
  if (!chips.length) return '';
  return `<div class="fchips">${chips.map(([l, a]) => `<button class="fchip" onclick="${a}">${esc(l)} ✕</button>`).join('')}<a class="clear" onclick="clearFilters()">Xoá tất cả</a></div>`;
}
function buyerView() {
  const cartN = cart.reduce((a, c) => a + c.qty, 0), list = visibleProducts();
  return `
  <div class="b-top"><div class="wrap row between"><span>TaChi — mua sắm an tâm, giao hàng tận nhà</span>
    <span><a onclick="openSupport()">💬 Trung tâm hỗ trợ</a><a href="seller.html">Kênh người bán ↗</a>${isAdmin() ? '<a href="admin.html">Quản trị ↗</a>' : ''}${accountLinks()}</span></div></div>
  <header class="b-head"><div class="wrap row">
    <div class="logo"><span class="logo-i">T</span>TaChi</div>
    <form class="search" onsubmit="event.preventDefault();searchProducts(this.q.value)">
      <input name="q" value="${esc(S.q)}" placeholder="Tìm sản phẩm, thương hiệu và cửa hàng..." aria-label="Tìm kiếm"><button class="btn btn-primary">Tìm kiếm</button></form>
    <button class="cart-btn" onclick="openCart()" title="Giỏ hàng">🛒<span class="cnt" id="cartcnt">${cartN}</span></button>
  </div></header>
  <main class="wrap" style="padding-bottom:80px">
    <section class="hero">
      <div class="hero-main"><div class="eyebrow">TACHI MARKET · MUA SẮM TỬ TẾ</div>
        <h1>Săn deal hay, rước quà mê!</h1><p>Ưu đãi mỗi ngày — giá tốt ngập tràn</p>
        <button class="btn btn-accent" onclick="document.getElementById('plist').scrollIntoView({behavior:'smooth'})">Khám phá ngay →</button></div>
      <div class="hero-side">
        <div class="perk"><b>🚚 Miễn phí vận chuyển</b><small class="muted">Cho đơn từ 99K</small></div>
        <div class="perk alt"><b>🎁 Ưu đãi thành viên</b><small class="muted">Đăng ký nhanh bằng tên tài khoản</small></div>
      </div>
    </section>
    <nav class="crumbs" id="plist"><a onclick="clearFilters()">Trang chủ</a> / <span>${S.cat === 'Tất cả' ? 'Tất cả sản phẩm' : esc(S.cat)}</span></nav>
    <h1 class="list-title">${S.cat === 'Tất cả' ? 'Tất cả sản phẩm' : esc(S.cat)}</h1>
    <div class="listing">
      ${filtersPanel()}
      <section class="card list-main">
        <div class="sortbar">
          <button class="btn btn-ghost sm only-mobile" onclick="toggleFilterPanel()">☰ Bộ lọc</button>
          <span>Tìm thấy <b>${list.length}</b> kết quả</span>
          <label class="toggle"><input type="checkbox" ${S.inStock ? 'checked' : ''} onchange="toggleInStock()"><span class="tg"></span> Sẵn hàng</label>
          <div class="sorts">${SORTS.map(([v, l]) => `<button class="sortbtn ${S.sort === v ? 'on' : ''}" onclick="sortProducts('${v}')">${v === 'asc' ? '↑ ' : v === 'desc' ? '↓ ' : ''}${l}</button>`).join('')}
            <button class="sortbtn" onclick="loadProducts()" title="Tải lại từ Supabase">↻</button></div>
        </div>
        ${activeFilterChips()}
        ${S.loading && !S.products.length ? '<div class="empty">Đang tải dữ liệu từ Supabase…</div>'
          : list.length ? `<div class="pgrid">${list.map(pcard).join('')}</div>`
          : `<div class="empty">${S.products.length ? 'Không tìm thấy sản phẩm phù hợp. <a style="font-weight:700;color:var(--brand)" onclick="clearFilters()">Xoá bộ lọc</a>' : 'Chưa có sản phẩm nào. Người bán hãy đăng sản phẩm đầu tiên ở Kênh người bán.'}</div>`}
      </section>
    </div>
  </main>
  <button class="fab" onclick="openSupport()">💬 Gửi khiếu nại</button>`;
}
function pcard(p) {
  const soldOut = p.stock <= 0, pct = discountPct(p);
  return `<div class="pcard" ${p.id ? `onclick="openProduct('${p.id}')"` : ''}>
    <div class="pimg">${imgHtml(p)}${pct ? `<span class="disc">-${pct}%</span>` : ''}${soldOut ? '<span class="tag pill err">Hết hàng</span>' : isNew(p) ? '<span class="tag pill warn">Mới</span>' : ''}</div>
    <div class="pbody"><div class="pname" title="${esc(p.name)}">${esc(p.name)}</div>
      <div class="pricerow"><span class="price">${fmt(p.price)}</span>${p.sku ? `<span class="sku">Mã: ${esc(p.sku)}</span>` : ''}</div>
      <div class="oldrow">${pct ? `<s class="old">${fmt(p.old_price)}</s><span class="pct">-${pct}%</span>` : `<small class="muted">${esc(p.brand || p.category)}</small>`}</div>
      <div class="stockrow ${soldOut ? 'out' : ''}">${soldOut ? '✕ Tạm hết hàng' : `✓ Sẵn hàng · còn ${p.stock}`}</div>
      ${p.id ? `<button class="btn-order" ${soldOut ? 'disabled' : ''} onclick="event.stopPropagation();orderNow('${p.id}')">🛒 Đặt hàng</button>` : '<button class="btn-order" type="button">🛒 Đặt hàng</button>'}</div></div>`;
}
function orderNow(id) { if (addToCart(id) !== false) openCart(); }
function openProduct(id) {
  const p = S.products.find(x => x.id === id); if (!p) return;
  const pct = discountPct(p);
  openModal(`${mh('Chi tiết sản phẩm')}
    <div class="pimg" style="border-radius:12px;height:200px">${imgHtml(p)}${pct ? `<span class="disc">-${pct}%</span>` : ''}</div>
    <h3 style="margin-top:14px">${esc(p.name)}</h3>
    <div class="pricerow" style="margin:6px 0"><span class="price" style="font-size:22px">${fmt(p.price)}</span>${pct ? `<s class="old">${fmt(p.old_price)}</s><span class="pct">-${pct}%</span>` : ''}</div>
    <div class="kv" style="margin:10px 0"><div><small>Hãng</small><b>${esc(p.brand || '—')}</b></div><div><small>Mã sản phẩm</small><b class="mono">${esc(p.sku || '—')}</b></div>
      <div><small>Danh mục</small><b>${esc(p.category)}</b></div><div><small>Tồn kho</small><b>${p.stock > 0 ? p.stock : 'Hết hàng'}</b></div></div>
    <div class="row gap"><button class="btn btn-ghost" style="flex:1" ${p.stock <= 0 ? 'disabled' : ''} onclick="addToCart('${p.id}');closeModal()">+ Thêm vào giỏ</button>
      <button class="btn btn-primary" style="flex:1" ${p.stock <= 0 ? 'disabled' : ''} onclick="orderNow('${p.id}')">🛒 Đặt hàng ngay</button></div>`);
}
function updateCartCount() { const c = $('#cartcnt'); if (c) c.textContent = cart.reduce((a, c) => a + c.qty, 0); }
function addToCart(id) {
  const p = S.products.find(x => x.id === id); if (!p) return;
  const it = cart.find(c => c.id === id), q = (it ? it.qty : 0) + 1;
  if (q > p.stock) { toast('Vượt quá số lượng tồn kho', 'err'); return false; }
  if (it) it.qty = q; else cart.push({ id: p.id, name: p.name, price: p.price, qty: 1, image_url: p.image_url });
  saveCart(); updateCartCount(); toast('Đã thêm “' + p.name + '” vào giỏ');
}
function changeQty(id, d) {
  const f = $('#checkout'), keep = f ? { n: f.customer_name.value, p: f.phone.value, a: f.address.value } : null;
  const it = cart.find(c => c.id === id); if (!it) return;
  const p = S.products.find(x => x.id === id);
  if (d > 0 && p && it.qty + 1 > p.stock) return toast('Vượt quá số lượng tồn kho', 'err');
  it.qty += d; if (it.qty <= 0) cart = cart.filter(c => c.id !== id);
  saveCart(); updateCartCount(); openCart();
  const g = $('#checkout'); if (g && keep) { g.customer_name.value = keep.n; g.phone.value = keep.p; g.address.value = keep.a; }
}
function openCart() {
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
  if (!cart.length) return openModal(`${mh('Giỏ hàng')}<div class="empty">Giỏ hàng đang trống.</div>`);
  openModal(`${mh('Giỏ hàng & đặt hàng')}
    ${cart.map(i => `<div class="cart-item"><div class="e">${/^https:/.test(i.image_url) ? '🛍️' : esc(i.image_url)}</div>
      <div><div>${esc(i.name)}</div><small class="muted">${fmt(i.price)}</small></div>
      <div class="qty"><button onclick="changeQty('${i.id}',-1)" aria-label="Giảm">−</button><b>${i.qty}</b><button onclick="changeQty('${i.id}',1)" aria-label="Tăng">+</button></div></div>`).join('')}
    <div class="row between" style="margin:12px 0"><b>Tạm tính</b><b class="price">${fmt(total)}</b></div>
    <form id="checkout" onsubmit="event.preventDefault();placeOrder(this)">
      <label class="f">Họ tên người nhận</label><input class="inp" name="customer_name" required maxlength="100" value="${S.profile ? esc(S.profile.username) : ''}">
      <label class="f">Số điện thoại</label><input class="inp" name="phone" required placeholder="0xxxxxxxxx" pattern="0[0-9]{9}" title="10 chữ số, bắt đầu bằng 0" inputmode="numeric">
      <label class="f">Địa chỉ nhận hàng</label><input class="inp" name="address" required minlength="5" maxlength="300" placeholder="Số nhà, đường, phường, tỉnh/thành">
      <button class="btn btn-primary block" style="margin-top:14px" id="orderbtn">Đặt hàng · ${fmt(total)}</button>
      <small class="muted">Giá và tổng tiền cuối cùng do máy chủ tính lại theo bảng products.</small>
    </form>`);
}
async function placeOrder(f) {
  const btn = $('#orderbtn'); btn.disabled = true; btn.textContent = 'Đang ghi lên đám mây…';
  const id = uuid();
  const items = cart.map(i => ({ product_id: i.id, name: i.name, price: i.price, qty: i.qty }));
  const { error } = await createOrderOnCloud({
    id, customer_name: f.customer_name.value.trim(), phone: f.phone.value.trim(), address: f.address.value.trim(),
    items, total_amount: items.reduce((s, i) => s + i.price * i.qty, 0),
  });
  if (error) { btn.disabled = false; btn.textContent = 'Thử lại'; return toast('Đặt hàng thất bại: ' + errText(error), 'err'); }
  cart = []; saveCart(); await loadProducts();
  openModal(`${mh('Đặt hàng thành công 🎉')}
    <p>Đơn <b class="mono">#${short(id)}</b> đã được ghi vào bảng <span class="mono">orders</span> với trạng thái ${pill('Chờ duyệt')}. Người bán sẽ liên hệ qua số điện thoại bạn cung cấp.</p>
    <button class="btn btn-primary block" style="margin-top:12px" onclick="closeModal()">Tiếp tục mua sắm</button>`);
}
function openSupport() {
  openModal(`${mh('Trung tâm hỗ trợ · Gửi khiếu nại')}
    <form onsubmit="event.preventDefault();submitComplaint(this)">
      <label class="f">Người gửi</label><input class="inp" name="user_name" required maxlength="100" value="${S.profile ? esc(S.profile.username) : ''}">
      <label class="f">Thông tin liên hệ (email / SĐT)</label><input class="inp" name="contact" required minlength="3" maxlength="120">
      <label class="f">Chủ đề</label><select class="inp" name="subject">${['Đơn hàng và giao hàng', 'Sản phẩm / người bán', 'Thanh toán và hoàn tiền', 'Tài khoản', 'Khác'].map(s => `<option>${s}</option>`).join('')}</select>
      <label class="f">Nội dung</label><textarea class="inp" name="content" required maxlength="2000" placeholder="Mô tả vấn đề bạn gặp phải…"></textarea>
      <button class="btn btn-primary block" style="margin-top:14px" id="cbtn">Gửi khiếu nại</button>
    </form>`);
}
async function submitComplaint(f) {
  const btn = $('#cbtn'); btn.disabled = true; btn.textContent = 'Đang gửi…';
  const id = uuid();
  const { error } = await submitComplaintToCloud({ id, user_name: f.user_name.value.trim(), contact: f.contact.value.trim(), subject: f.subject.value, content: f.content.value.trim() });
  if (error) { btn.disabled = false; btn.textContent = 'Gửi lại'; return toast('Gửi thất bại: ' + errText(error), 'err'); }
  openModal(`${mh('Đã gửi khiếu nại')}
    <p>Phiếu <b class="mono">CV-${short(id)}</b> đã vào bảng <span class="mono">complaints</span>, trạng thái ${pill('Chờ xử lý')}. Quản trị viên sẽ phản hồi qua thông tin liên hệ của bạn.</p>
    <button class="btn btn-primary block" style="margin-top:12px" onclick="closeModal()">Đóng</button>`);
}

// ===================== Phân hệ Kênh người bán =====================
async function loadSeller() {
  if (!isStaff()) { S.loading = false; return render(); }
  const [p, o] = await Promise.all([fetchProductsFromCloud(), fetchOrdersFromCloud()]);
  if (!p.error) S.products = p.data;
  if (!o.error) S.orders = o.data; else toast('Không tải được đơn hàng: ' + errText(o.error), 'err');
  S.loading = false; render();
}
function staffHeader(title) {
  return `<div class="s-head"><div class="wrap-wide row between wrapline"><div class="row gap"><span class="logo-i" style="background:#2b8a7b">T</span><b style="font-size:18px">TaChi</b><span class="muted-l">| ${title}</span></div>
    <div class="head-links"><a href="index.html">← Trang mua sắm</a>${PAGE === 'seller' && isAdmin() ? '<a href="admin.html">Quản trị</a>' : ''}${PAGE === 'admin' ? '<a href="seller.html">Kênh người bán</a>' : ''}${accountLinks()}</div></div></div>`;
}
function sellerView() {
  if (S.loading) return staffHeader('Trung tâm Người Bán') + '<div class="empty">Đang tải…</div>';
  if (!isStaff()) return staffHeader('Trung tâm Người Bán') + `<div class="wrap">${gateFor('người bán')}</div>`;
  const it = (k, ic, l) => `<a class="${S.sellerTab === k ? 'on' : ''}" onclick="S.sellerTab='${k}';S.justAdded=null;render()">${ic} ${l}</a>`;
  const body = { dashboard: sellerDashboard, orders: sellerOrders, products: sellerProducts, add: sellerAdd }[S.sellerTab]();
  return `${staffHeader('Trung tâm Người Bán')}
  <div class="wrap-wide layout"><aside class="side card"><div class="grp">VẬN HÀNH CỬA HÀNG</div>${it('dashboard', '📊', 'Tổng quan')}${it('orders', '🧾', 'Đơn hàng')}
    <div class="grp">SẢN PHẨM & KHO HÀNG</div>${it('products', '📦', 'Tất cả sản phẩm')}${it('add', '➕', 'Đăng bán sản phẩm')}</aside>
  <section class="stack">${body}</section></div>`;
}
function sellerDashboard() {
  const rev = S.orders.filter(o => o.status !== 'Đã huỷ').reduce((s, o) => s + o.total_amount, 0);
  return `<div class="stats">
    <div class="stat"><div class="v">${S.products.length}</div><div class="l">Sản phẩm đang bán</div></div>
    <div class="stat"><div class="v">${S.products.reduce((s, p) => s + p.stock, 0)}</div><div class="l">Tổng tồn kho</div></div>
    <div class="stat"><div class="v">${S.orders.length}</div><div class="l">Đơn hàng</div></div>
    <div class="stat"><div class="v" style="font-size:20px">${fmt(rev)}</div><div class="l">Doanh số</div></div></div>
  <div class="card"><div class="sec-title"><h2 style="font-size:17px">Sản phẩm mới đăng</h2><button class="btn btn-primary sm" onclick="S.sellerTab='add';render()">+ Đăng bán sản phẩm</button></div>
    ${productTable(S.products.slice(0, 5))}</div>`;
}
function productTable(list) {
  if (!list.length) return '<div class="empty">Chưa có sản phẩm.</div>';
  return `<div class="tbl-wrap"><table class="tbl"><tr><th></th><th>Tên sản phẩm</th><th>Mã SP</th><th>Hãng</th><th>Danh mục</th><th>Giá bán</th><th>Giá gốc</th><th>Tồn kho</th><th>Đăng lúc</th></tr>
    ${list.map(p => `<tr class="${S.justAdded === p.id ? 'hl' : ''}"><td style="font-size:22px">${/^https:/.test(p.image_url) ? '🖼️' : esc(p.image_url)}</td><td>${esc(p.name)}</td><td class="mono">${esc(p.sku || '—')}</td><td>${esc(p.brand || '—')}</td><td>${esc(p.category)}</td><td>${fmt(p.price)}</td><td>${p.old_price ? `<s class="muted">${fmt(p.old_price)}</s> <span class="pct">-${discountPct(p)}%</span>` : '—'}</td><td>${p.stock > 0 ? p.stock : '<span class="pill err">Hết</span>'}</td><td>${timeStr(p.created_at)}</td></tr>`).join('')}</table></div>`;
}
function sellerProducts() { return `<div class="sec-title"><h2>Tất cả sản phẩm</h2><button class="btn btn-ghost sm" onclick="loadSeller()">↻ Làm mới</button></div>${productTable(S.products)}`; }
function sellerOrders() { return `<div class="sec-title"><h2>Đơn hàng</h2><button class="btn btn-ghost sm" onclick="loadSeller()">↻ Làm mới</button></div>${orderTable(S.orders, false)}`; }
function sellerAdd() {
  if (S.justAdded) {
    const p = S.products.find(x => x.id === S.justAdded);
    return `<div class="card"><div class="banner ok">✅ Đã đăng bán “${esc(p ? p.name : '')}”. Bản ghi mới đã có trong bảng <b>products</b>.</div>
      <div class="row gap" style="margin-top:14px;flex-wrap:wrap"><a class="btn btn-primary" href="index.html">Xem trên trang chủ →</a>
      <button class="btn" onclick="S.justAdded=null;render()">Đăng thêm sản phẩm</button></div></div>
      <div class="card"><h2 style="font-size:17px;margin-bottom:12px">Danh sách sản phẩm</h2>${productTable(S.products)}</div>`;
  }
  return `<div class="sec-title"><h2>Đăng bán sản phẩm</h2></div>
  <div class="grid2" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)">
    <form class="card" id="addform" onsubmit="event.preventDefault();publishProduct(this)" oninput="previewProduct(this)">
      <label class="f">Tên sản phẩm</label><input class="inp" name="name" required maxlength="120" placeholder="vd: Ba lô chống nước TaChi">
      <div class="form-grid">
        <div><label class="f">Giá bán (đ)</label><input class="inp" name="price" type="number" min="1000" step="1000" required placeholder="329000"></div>
        <div><label class="f">Giá gốc (đ) · để trống nếu không giảm giá</label><input class="inp" name="old_price" type="number" min="1000" step="1000" placeholder="499000"></div>
        <div><label class="f">Mã sản phẩm</label><input class="inp" name="sku" maxlength="20" pattern="[A-Za-z0-9\\-]{3,20}" title="3–20 ký tự chữ, số hoặc dấu gạch ngang" placeholder="OC-SC10610" style="text-transform:uppercase"></div>
        <div><label class="f">Hãng sản xuất</label><input class="inp" name="brand" maxlength="60" placeholder="LDNIO" list="brandlist"><datalist id="brandlist">${[...new Set(S.products.map(p => p.brand).filter(Boolean))].map(b => `<option value="${esc(b)}">`).join('')}</datalist></div>
        <div><label class="f">Tồn kho</label><input class="inp" name="stock" type="number" min="0" step="1" required value="10"></div>
        <div><label class="f">Danh mục</label><select class="inp" name="category">${CATS.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
      </div>
      <label class="f">Ảnh sản phẩm (biểu tượng hoặc đường dẫn ảnh https://)</label>
      <div class="emoji-pick">${EMOJIS.map(e => `<button type="button" class="${S.newImg === e ? 'on' : ''}" onclick="pickImg('${e}')">${e}</button>`).join('')}</div>
      <input class="inp" name="image_url" style="margin-top:8px" maxlength="500" placeholder="hoặc dán URL ảnh https://…">
      <button class="btn btn-primary block" style="margin-top:16px" id="pubbtn">☁ Đăng bán lên đám mây</button>
    </form>
    <div class="card"><div class="muted" style="font-size:12px;margin-bottom:8px">XEM TRƯỚC TRÊN TRANG NGƯỜI MUA</div><div id="preview" style="max-width:240px">${pcard({ id: '', name: 'Tên sản phẩm', price: 0, category: CATS[0], stock: 10, image_url: S.newImg, created_at: new Date().toISOString() })}</div></div>
  </div>`;
}
function pickImg(e) { S.newImg = e; document.querySelectorAll('.emoji-pick button').forEach(b => b.classList.toggle('on', b.textContent === e)); const f = $('#addform'); if (f) previewProduct(f); }
function formProduct(f) {
  const url = f.image_url.value.trim();
  return {
    name: f.name.value.trim() || 'Tên sản phẩm', price: Number(f.price.value) || 0, old_price: Number(f.old_price.value) || null,
    sku: f.sku.value.trim().toUpperCase() || null, brand: f.brand.value.trim() || null,
    category: f.category.value, stock: Number(f.stock.value) || 0, image_url: /^https:\/\//.test(url) ? url : S.newImg,
  };
}
function previewProduct(f) { const p = formProduct(f); p.id = ''; p.created_at = new Date().toISOString(); $('#preview').innerHTML = pcard(p); }
async function publishProduct(f) {
  const btn = $('#pubbtn'); btn.disabled = true; btn.textContent = 'Đang đẩy lên Supabase…';
  const p = formProduct(f); p.stock = Number(f.stock.value);
  if (p.old_price && p.old_price <= p.price) { btn.disabled = false; btn.textContent = '☁ Đăng bán lên đám mây'; return toast('Giá gốc phải lớn hơn giá bán', 'err'); }
  const { data, error } = await addProductToCloud(p);
  if (error && error.code === '23505') { btn.disabled = false; btn.textContent = '☁ Đăng bán lên đám mây'; return toast('Mã sản phẩm đã tồn tại', 'err'); }
  if (error) { btn.disabled = false; btn.textContent = '☁ Đăng bán lên đám mây'; return toast('Đăng bán thất bại: ' + errText(error), 'err'); }
  S.justAdded = data[0].id; await loadSeller(); toast('Đã đăng bán: ' + data[0].name);
}

// ===================== Phân hệ Trung tâm quản trị =====================
async function loadAdmin() {
  if (!isAdmin()) { S.loading = false; return render(); }
  const [p, o] = await Promise.all([fetchProductsFromCloud(), fetchOrdersFromCloud()]);
  if (!p.error) S.products = p.data;
  if (!o.error) S.orders = o.data;
  S.loading = false;
  await syncComplaintsFromCloud(true);
}
async function syncComplaintsFromCloud(silent) {
  const btn = $('#syncbtn'); if (btn) { btn.disabled = true; btn.textContent = 'Đang đồng bộ…'; }
  const { data, error } = await fetchComplaintsFromCloud();
  if (error) toast('Đồng bộ thất bại: ' + errText(error), 'err');
  else {
    const before = S.complaints.length; S.complaints = data; S.lastSync = new Date();
    if (!S.selComplaint || !data.some(c => c.id === S.selComplaint)) S.selComplaint = data[0] ? data[0].id : null;
    if (!silent) toast(`Đã đồng bộ ${data.length} phiếu khiếu nại${before && data.length > before ? ` (+${data.length - before} mới)` : ''}`);
  }
  render();
}
function adminView() {
  if (S.loading) return staffHeader('TRUNG TÂM QUẢN TRỊ') + '<div class="empty">Đang tải…</div>';
  if (!isAdmin()) return staffHeader('TRUNG TÂM QUẢN TRỊ') + `<div class="wrap">${gateFor('quản trị viên')}</div>`;
  const pend = S.complaints.filter(c => c.status !== 'Đã xử lý').length, po = S.orders.filter(o => o.status === 'Chờ duyệt').length;
  const it = (k, ic, l, n) => `<a class="${S.adminTab === k ? 'on' : ''}" onclick="S.adminTab='${k}';render()">${ic} ${l}${n ? `<span class="n">${n}</span>` : ''}</a>`;
  const body = { overview: adminOverview, orders: adminOrders, complaints: adminComplaints }[S.adminTab]();
  return `${staffHeader('TRUNG TÂM QUẢN TRỊ')}
  <div class="wrap-wide layout"><aside class="side card"><div class="grp">TỔNG QUAN</div>${it('overview', '🏠', 'Bảng điều khiển')}
    <div class="grp">VẬN HÀNH & HỖ TRỢ</div>${it('orders', '🧾', 'Duyệt đơn hàng', po)}${it('complaints', '🚩', 'Khiếu nại & tranh chấp', pend)}</aside>
  <section class="stack">${body}</section></div>`;
}
function adminOverview() {
  const rev = S.orders.filter(o => o.status !== 'Đã huỷ').reduce((s, o) => s + o.total_amount, 0);
  return `<div class="sec-title"><div><h2>Bảng điều khiển</h2><small class="muted">Số liệu đọc trực tiếp từ products, orders, complaints</small></div><button class="btn btn-ghost sm" onclick="S.loading=true;render();loadAdmin()">↻ Làm mới</button></div>
  <div class="stats">
    <div class="stat"><div class="l">Sản phẩm trên sàn</div><div class="v">${S.products.length}</div></div>
    <div class="stat"><div class="l">Đơn hàng · chờ duyệt</div><div class="v">${S.orders.length} <small class="muted" style="font-size:14px">· ${S.orders.filter(o => o.status === 'Chờ duyệt').length}</small></div></div>
    <div class="stat"><div class="l">Giá trị đơn hàng</div><div class="v" style="font-size:20px">${fmt(rev)}</div></div>
    <div class="stat"><div class="l">Khiếu nại cần xử lý</div><div class="v">${S.complaints.filter(c => c.status !== 'Đã xử lý').length}</div></div></div>
  <div class="grid2">
    <div class="card"><h2 style="font-size:16px;margin-bottom:10px">Đơn hàng mới nhất</h2>${S.orders.length ? S.orders.slice(0, 5).map(o => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line);gap:8px"><span><b class="mono">#${short(o.id)}</b> · ${esc(o.customer_name)}</span><span>${fmt(o.total_amount)} ${pill(o.status)}</span></div>`).join('') : '<div class="empty">Chưa có đơn hàng.</div>'}</div>
    <div class="card"><h2 style="font-size:16px;margin-bottom:10px">Khiếu nại mới nhất</h2>${S.complaints.slice(0, 5).map(c => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--line);gap:8px"><span>${esc(c.subject)} · ${esc(c.user_name)}</span>${pill(c.status)}</div>`).join('') || '<div class="empty">Không có khiếu nại.</div>'}</div>
  </div>`;
}
function orderTable(list, editable) {
  if (!list.length) return '<div class="empty card">Chưa có đơn hàng.</div>';
  const sts = ['Chờ duyệt', 'Đã duyệt', 'Đang giao', 'Hoàn thành', 'Đã huỷ'];
  return `<div class="tbl-wrap"><table class="tbl"><tr><th>Mã đơn</th><th>Khách hàng</th><th>Sản phẩm</th><th>Tổng tiền</th><th>Trạng thái</th><th>Đặt lúc</th></tr>
  ${list.map(o => `<tr><td class="mono">#${short(o.id)}</td><td>${esc(o.customer_name)}<br><small class="muted">${esc(o.phone)} · ${esc(o.address)}</small></td>
    <td>${(o.items || []).map(i => `${esc(i.name)} × ${Number(i.qty)}`).join('<br>')}</td><td><b>${fmt(o.total_amount)}</b></td>
    <td>${editable ? `<select class="inp" style="padding:5px 8px;width:auto" onchange="setOrderStatus('${o.id}',this.value)">${sts.map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>` : pill(o.status)}</td>
    <td>${timeStr(o.created_at)}</td></tr>`).join('')}</table></div>`;
}
function adminOrders() { return `<div class="sec-title"><div><h2>Duyệt đơn hàng</h2><small class="muted">Đổi trạng thái được ghi ngay vào bảng orders</small></div><button class="btn btn-ghost sm" onclick="S.loading=true;render();loadAdmin()">↻ Làm mới</button></div>${orderTable(S.orders, true)}`; }
async function setOrderStatus(id, status) {
  const { data, error } = await updateOrderStatusOnCloud(id, status);
  if (error || !data || !data.length) { toast('Cập nhật thất bại: ' + errText(error || { message: 'không có quyền' }), 'err'); return render(); }
  const o = S.orders.find(x => x.id === id); if (o) o.status = status; toast('Đơn #' + short(id) + ' → ' + status); render();
}
function adminComplaints() {
  const c = S.complaints.find(x => x.id === S.selComplaint);
  return `<div class="sec-title"><div><h2>Khiếu nại & tranh chấp</h2><small class="muted">${S.lastSync ? 'Đồng bộ lần cuối ' + S.lastSync.toLocaleTimeString('vi-VN') : 'Chưa đồng bộ'} · nguồn: bảng complaints</small></div>
    <button class="btn btn-primary" id="syncbtn" onclick="syncComplaintsFromCloud()">☁ Đồng bộ từ đám mây</button></div>
  <div class="stats">
    <div class="stat"><div class="l">Tổng khiếu nại</div><div class="v">${S.complaints.length}</div></div>
    <div class="stat"><div class="l">Chờ xử lý</div><div class="v">${S.complaints.filter(x => x.status === 'Chờ xử lý').length}</div></div>
    <div class="stat"><div class="l">Đang xử lý</div><div class="v">${S.complaints.filter(x => x.status === 'Đang xử lý').length}</div></div>
    <div class="stat"><div class="l">Đã xử lý</div><div class="v">${S.complaints.filter(x => x.status === 'Đã xử lý').length}</div></div></div>
  <div class="cplx">
    <div class="card" style="padding:8px"><div class="row between" style="padding:8px 10px"><b>Danh sách vụ việc</b><small class="muted">${S.complaints.length} kết quả</small></div>
      <div class="clist">${S.complaints.map(x => `<div class="citem ${x.id === S.selComplaint ? 'on' : ''}" onclick="S.selComplaint='${x.id}';render()">
        <div class="row between" style="gap:6px"><b>${esc(x.subject)}</b>${pill(x.status)}</div><small class="muted mono">CV-${short(x.id)}</small>
        <div style="font-size:13px">${esc(x.user_name)}</div><small class="muted">${esc(x.content.slice(0, 70))}${x.content.length > 70 ? '…' : ''}</small><br><small class="muted">${timeStr(x.created_at)}</small></div>`).join('') || '<div class="empty">Không có phiếu.</div>'}</div></div>
    <div class="card">${c ? `<div class="row between" style="gap:8px"><h3>${esc(c.subject)}</h3>${pill(c.status)}</div><small class="muted">Mã vụ việc CV-${short(c.id)} · Tiếp nhận ${timeStr(c.created_at)}</small>
      <div class="kv" style="margin:14px 0"><div><small>Khách hàng</small><b>${esc(c.user_name)}</b></div><div><small>Liên hệ</small><b>${esc(c.contact)}</b></div><div><small>Mã phiếu</small><span class="mono">${short(c.id)}…</span></div></div>
      <div class="card" style="background:#fafcfb"><b>Nội dung khách hàng phản ánh</b><p style="margin:6px 0 0;white-space:pre-wrap">${esc(c.content)}</p></div>
      <div class="row gap" style="margin-top:14px;flex-wrap:wrap"><button class="btn" onclick="setComplaintStatus('${c.id}','Đang xử lý')">Nhận xử lý</button><button class="btn btn-primary" onclick="setComplaintStatus('${c.id}','Đã xử lý')">✓ Đánh dấu đã xử lý</button></div>`
      : '<div class="empty">Chọn một phiếu để xem chi tiết.</div>'}</div>
  </div>`;
}
async function setComplaintStatus(id, status) {
  const { data, error } = await updateComplaintStatusOnCloud(id, status);
  if (error || !data || !data.length) return toast('Cập nhật thất bại: ' + errText(error || { message: 'không có quyền' }), 'err');
  const c = S.complaints.find(x => x.id === id); if (c) c.status = status; toast('Phiếu CV-' + short(id) + ' → ' + status); render();
}

// ===================== Khởi động =====================
async function loadPage() {
  S.loading = true; render();
  if (PAGE === 'buyer') return loadProducts();
  if (PAGE === 'seller') return loadSeller();
  if (PAGE === 'admin') return loadAdmin();
}
(async function boot() {
  if (/YOUR-PROJECT-REF|YOUR-ANON/.test(SUPABASE_URL + SUPABASE_ANON_KEY)) {
    document.body.insertAdjacentHTML('afterbegin', '<div class="cfg-warn">Chưa cấu hình Supabase: hãy điền SUPABASE_URL và SUPABASE_ANON_KEY trong supabase-config.js</div>');
  }
  try { S.profile = await getCurrentProfile(); } catch (e) { S.profile = null; }
  supabaseClient.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && S.profile) { S.profile = null; loadPage(); }
  });
  await loadPage();
})();
