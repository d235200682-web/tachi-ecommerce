// Kết nối Supabase dùng chung cho 3 trang (mục 2.3.3).
// URL và khóa công khai (anon / publishable) được thiết kế để công khai;
// quyền của khóa bị giới hạn bởi GRANT + RLS trong cơ sở dữ liệu.
// TUYỆT ĐỐI không đặt khóa service_role / secret ở đây.
const SUPABASE_URL = 'https://fqjzabxzbqmzcbbazkam.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZxanphYnh6YnFtemNiYmF6a2FtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5MDE5NTMsImV4cCI6MjExMTQ3Nzk1M30.Ya9lM68kqGX0Q30RcoYtahWq4xxxsw-aVcO71voU2dI';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------- Sản phẩm ----------
async function fetchProductsFromCloud() {
  const { data, error } = await supabaseClient
    .from('products').select('*').order('created_at', { ascending: false });
  if (error) console.error('fetchProductsFromCloud', error);
  return { data: data || [], error };
}
async function addProductToCloud(productObj) {
  return supabaseClient.from('products').insert([productObj]).select();
}

// ---------- Đơn hàng ----------
// Không gọi .select() sau insert: người mua (anon) không có quyền đọc bảng orders.
// Máy chủ (trigger prepare_order) tự tính giá, tổng tiền và trừ tồn kho.
async function createOrderOnCloud(orderObj) {
  return supabaseClient.from('orders').insert([orderObj]);
}
async function fetchOrdersFromCloud() {
  const { data, error } = await supabaseClient
    .from('orders').select('*').order('created_at', { ascending: false });
  return { data: data || [], error };
}
async function updateOrderStatusOnCloud(id, status) {
  return supabaseClient.from('orders').update({ status }).eq('id', id).select();
}

// ---------- Khiếu nại ----------
async function submitComplaintToCloud(complaintObj) {
  return supabaseClient.from('complaints').insert([complaintObj]);
}
async function fetchComplaintsFromCloud() {
  const { data, error } = await supabaseClient
    .from('complaints').select('*').order('created_at', { ascending: false });
  return { data: data || [], error };
}
async function updateComplaintStatusOnCloud(id, status) {
  return supabaseClient.from('complaints').update({ status }).eq('id', id).select();
}

// ---------- Tài khoản (Edge Function username-auth) ----------
async function callUsernameAuth(action, username, password) {
  const { data, error } = await supabaseClient.functions.invoke('username-auth', {
    body: { action, username, password },
  });
  if (!error) {
    await supabaseClient.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });
    return { status: 200, body: data };
  }
  // Lỗi HTTP từ hàm: lấy mã trạng thái và thông báo
  const res = error.context;
  let body = { error: error.message };
  try { if (res && typeof res.json === 'function') body = await res.json(); } catch (e) { /* bỏ qua */ }
  return { status: res && res.status ? res.status : 0, body };
}
async function getCurrentProfile() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) return null;
  const { data: role, error } = await supabaseClient.rpc('my_role');
  const meta = session.user.user_metadata || {};
  return {
    id: session.user.id,
    username: meta.username || String(session.user.email || '').split('@')[0],
    role: error ? 'customer' : role,
  };
}
async function signOutFromCloud() {
  return supabaseClient.auth.signOut();
}
