import type { Config } from "@netlify/functions";
import { json, requireAdmin, isValidHttpsUrl } from "./_shared.mts";

const allowedFields = ["station_key", "name", "language", "category", "country", "countrycode", "languagecodes",
  "stream_url", "homepage", "logo", "source", "is_active", "is_disabled", "is_recommended", "description", "quality"];

function toDb(body: any) {
  return {
    station_key: String(body.stationKey || body.id || "").trim(),
    name: String(body.name || "").trim(),
    language: String(body.language || "Unknown").trim(),
    category: String(body.category || "Radio").trim(),
    country: String(body.country || "Unknown").trim(),
    countrycode: String(body.countrycode || "").trim().toUpperCase(),
    languagecodes: String(body.languagecodes || "").split(",").map((c: string) => c.trim().toLowerCase()).filter(Boolean).join(","),
    stream_url: String(body.streamUrl || "").trim(),
    homepage: String(body.homepage || "").trim(),
    logo: String(body.logo || "").trim(),
    source: String(body.source || "Agan FM").trim(),
    is_active: body.isActive !== false,
    is_disabled: body.isDisabled === true,
    is_recommended: body.isRecommended === true,
    description: String(body.description || "").trim(),
    // Only HD or SD; a missing value means SD. Anything else is rejected by validate().
    quality: body.quality === undefined || body.quality === null || body.quality === "" ? "SD" : String(body.quality).trim().toUpperCase()
  };
}

function validate(row: ReturnType<typeof toDb>) {
  if (!row.station_key || !row.name || !row.language || !row.category || !row.country) {
    return "Station ID, name, language, category and country are required.";
  }
  if (row.countrycode && !/^[A-Z]{2}$/.test(row.countrycode)) return "Country code must be two letters, for example IN.";
  if (row.languagecodes && !/^[a-z]{2,3}(,[a-z]{2,3})*$/.test(row.languagecodes)) return "Language codes must be comma-separated ISO codes, for example ta or ta,en.";
  if (row.quality !== "HD" && row.quality !== "SD") return "Quality must be HD or SD.";
  if (!isValidHttpsUrl(row.stream_url)) return "Stream URL must be a valid HTTPS URL.";
  if (!isValidHttpsUrl(row.homepage, false)) return "Homepage must be a valid HTTPS URL.";
  if (!isValidHttpsUrl(row.logo, false)) return "Logo URL must be a valid HTTPS URL.";
  return null;
}

export default async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) {
    return json({ success: false, error: "Method not allowed" }, 405, origin);
  }

  try {
    const auth = await requireAdmin(request);
    if ("error" in auth) return json({ success: false, error: auth.error }, auth.status, origin);
    const { supabase } = auth;

    if (request.method === "GET") {
      const { data, error } = await supabase.from("radio_stations").select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return json({ success: true, stations: data || [] }, 200, origin);
    }

    if (request.method === "POST") {
      const body = await request.json();
      const row = toDb(body);
      const invalid = validate(row);
      if (invalid) return json({ success: false, error: invalid }, 400, origin);
      const { data, error } = await supabase.from("radio_stations").insert(row).select().single();
      if (error) return json({ success: false, error: error.message }, 400, origin);
      return json({ success: true, station: data }, 201, origin);
    }

    if (request.method === "PATCH") {
      const body = await request.json();
      const id = String(body.id || "").trim();
      if (!id) return json({ success: false, error: "Station record ID is required." }, 400, origin);
      const row = toDb(body);
      const invalid = validate(row);
      if (invalid) return json({ success: false, error: invalid }, 400, origin);
      const update: Record<string, unknown> = {};
      for (const field of allowedFields) if (field in row) update[field] = (row as any)[field];
      // A request that does not mention a checkbox must not reset it (the defaults above are for new stations).
      const flags: [string, string][] = [["isActive", "is_active"], ["isDisabled", "is_disabled"], ["isRecommended", "is_recommended"]];
      for (const [key, column] of flags) if (typeof body[key] !== "boolean") delete update[column];
      const { data, error } = await supabase.from("radio_stations").update(update)
        .eq("id", id).select().single();
      if (error) return json({ success: false, error: error.message }, 400, origin);
      return json({ success: true, station: data }, 200, origin);
    }

    const url = new URL(request.url);
    const id = url.searchParams.get("id") || "";
    if (!id) return json({ success: false, error: "Station record ID is required." }, 400, origin);
    const { error } = await supabase.from("radio_stations").delete().eq("id", id);
    if (error) return json({ success: false, error: error.message }, 400, origin);
    return json({ success: true }, 200, origin);
  } catch (error) {
    return json({ success: false, error: error instanceof Error ? error.message : "Unexpected server error" }, 500, origin);
  }
};

export const config: Config = { path: "/api/admin/stations" };
