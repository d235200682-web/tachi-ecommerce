// Edge Function username-auth: đăng ký / đăng nhập bằng tên tài khoản (mục 2.3.5)
// POST { action: "register" | "login", username, password }
import { createClient, type Session } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Thiếu SUPABASE_URL, SUPABASE_ANON_KEY hoặc SUPABASE_SERVICE_ROLE_KEY");
}

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
// adminClient dùng khóa service_role: bỏ qua RLS, tạo tài khoản, đọc username_accounts
const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, clientOptions);
// authClient dùng khóa công khai: đăng nhập thay người dùng (tạo mới mỗi lần, không dùng chung phiên)
const newAuthClient = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, clientOptions);

const LOGIN_FAILED = "Tên đăng nhập hoặc mật khẩu không đúng";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9_]{3,24}$/.test(username) ? username : null;
}

function validPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 128;
}

function publicSession(session: Session) {
  return {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in,
    expires_at: session.expires_at,
    token_type: session.token_type,
  };
}

async function register(username: string, password: string): Promise<Response> {
  const { data: existing, error: lookupError } = await adminClient
    .from("username_accounts").select("user_id").eq("username", username).maybeSingle();
  if (lookupError) return jsonResponse({ error: "Không tra cứu được tài khoản" }, 500);
  if (existing) return jsonResponse({ error: "Tên đăng nhập đã được sử dụng" }, 409);

  // Email giả, đã xác nhận sẵn: người dùng không cần email thật
  const authEmail = `${username}@username-auth.invalid`;
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
    user_metadata: { username },
  });
  if (createError || !created?.user) {
    if (createError?.code === "email_exists" || createError?.status === 422) {
      return jsonResponse({ error: "Tên đăng nhập đã được sử dụng" }, 409);
    }
    return jsonResponse({ error: "Không tạo được tài khoản" }, 500);
  }

  const { error: insertError } = await adminClient
    .from("username_accounts")
    .insert({ user_id: created.user.id, username, auth_email: authEmail });
  if (insertError) {
    // Hoàn tác: không để lại tài khoản "mồ côi" không có tên đăng nhập
    await adminClient.auth.admin.deleteUser(created.user.id);
    if (insertError.code === "23505") {
      return jsonResponse({ error: "Tên đăng nhập đã được sử dụng" }, 409);
    }
    return jsonResponse({ error: "Không lưu được ánh xạ tài khoản" }, 500);
  }

  const { data: signIn, error: signInError } = await newAuthClient().auth
    .signInWithPassword({ email: authEmail, password });
  if (signInError || !signIn.session) {
    return jsonResponse({ error: "Đã tạo tài khoản nhưng đăng nhập tự động thất bại, vui lòng đăng nhập lại" }, 503);
  }
  return jsonResponse({ session: publicSession(signIn.session), username, role: "customer" });
}

async function login(username: string, password: string): Promise<Response> {
  const { data: account, error: lookupError } = await adminClient
    .from("username_accounts").select("auth_email, role").eq("username", username).maybeSingle();
  if (lookupError) return jsonResponse({ error: "Không tra cứu được tài khoản" }, 500);
  // Cùng một thông báo cho sai tên và sai mật khẩu để không dò được tên đã tồn tại
  if (!account) return jsonResponse({ error: LOGIN_FAILED }, 401);

  const { data: signIn, error: signInError } = await newAuthClient().auth
    .signInWithPassword({ email: account.auth_email, password });
  if (signInError || !signIn.session) return jsonResponse({ error: LOGIN_FAILED }, 401);
  return jsonResponse({ session: publicSession(signIn.session), username, role: account.role });
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "Chỉ hỗ trợ phương thức POST" }, 405);

  let body: { action?: unknown; username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Nội dung yêu cầu không hợp lệ" }, 400);
  }
  if (!body || typeof body !== "object") return jsonResponse({ error: "Nội dung yêu cầu không hợp lệ" }, 400);

  const username = normalizeUsername(body.username);
  if (!username) return jsonResponse({ error: "Tên tài khoản gồm 3–24 ký tự a-z, 0-9 hoặc _" }, 400);
  if (!validPassword(body.password)) return jsonResponse({ error: "Mật khẩu phải dài 8–128 ký tự" }, 400);

  try {
    if (body.action === "register") return await register(username, body.password);
    if (body.action === "login") return await login(username, body.password);
  } catch (_error) {
    return jsonResponse({ error: "Lỗi hệ thống" }, 500);
  }
  return jsonResponse({ error: "action không hợp lệ" }, 400);
});
