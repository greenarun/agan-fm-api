import type { Config } from "@netlify/functions";

export default async () => {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";
  return Response.json({ supabaseUrl, supabaseAnonKey }, {
    headers: { "Cache-Control": "no-store" }
  });
};
export const config: Config = { path: "/admin-config.json" };
