import { createClient } from "@supabase/supabase-js";

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Supabase server environment variables are missing.");
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export function corsHeaders(origin: string | null): HeadersInit {
  const allowed = (process.env.ALLOWED_ORIGINS || "*").split(",").map(v => v.trim());
  return {
    "Access-Control-Allow-Origin": allowed.includes("*") ? "*" :
      (origin && allowed.includes(origin) ? origin : (allowed[0] || "*")),
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin"
  };
}

export function json(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8" }
  });
}

export async function requireAdmin(request: Request) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { error: "Sign in is required.", status: 401 as const };

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) {
    return { error: "Your session is invalid or expired. Please sign in again.", status: 401 as const };
  }

  const allowedEmails = (process.env.ADMIN_EMAILS || "")
    .split(",").map(v => v.trim().toLowerCase()).filter(Boolean);

  if (!allowedEmails.includes(data.user.email.toLowerCase())) {
    return { error: "This account is not authorised as an Agan FM administrator.", status: 403 as const };
  }
  return { user: data.user, supabase };
}

export function isValidHttpsUrl(value: unknown, required = true): boolean {
  if (typeof value !== "string" || (!value.trim() && !required)) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}
