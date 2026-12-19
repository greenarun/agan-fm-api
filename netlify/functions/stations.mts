import type { Config } from "@netlify/functions";
import { getSupabaseAdmin, json } from "./_shared.mts";

type RBStation = {
  stationuuid?: string; name?: string; url?: string; url_resolved?: string;
  homepage?: string; favicon?: string; country?: string; language?: string;
  tags?: string; countrycode?: string; languagecodes?: string; bitrate?: number; codec?: string; lastcheckok?: boolean | number;
};

function fromRadioBrowser(s: RBStation) {
  const streamUrl = (s.url_resolved || s.url || "").trim();
  if (!s.name || !streamUrl.startsWith("https://")) return null;
  const tags = s.tags || "";
  return {
    id: `rb-${s.stationuuid || streamUrl}`,
    name: s.name,
    language: (s.language || "Unknown").split(",")[0].trim(),
    languagecodes: (s.languagecodes || "").trim().toLowerCase(),
    category: /news|current affairs/i.test(tags) ? "News" : (tags.split(",")[0] || "Radio").trim(),
    country: s.country || "Unknown",
    countrycode: (s.countrycode || "").trim().toUpperCase(),
    streamUrl,
    homepage: s.homepage || "",
    logo: s.favicon || "",
    source: "Radio Browser",
    isActive: true,
    // Quality is only HD when it has been verified by hand, and a directory record cannot be verified: always SD.
    quality: "SD",
    bitrate: s.bitrate || null,
    codec: s.codec || null,
    lastCheckOk: s.lastcheckok === true || s.lastcheckok === 1
  };
}

export default async (request: Request) => {
  if (request.method !== "GET") return json({ success: false, error: "Method not allowed" }, 405);
  const params = new URL(request.url).searchParams;
  const language = (params.get("language") || "").toLowerCase();
  const category = (params.get("category") || "").toLowerCase();
  const country = (params.get("country") || "").toLowerCase();
  const q = (params.get("q") || "").toLowerCase();
  const source = params.get("source") || "all";
  const qualityParam = (params.get("quality") || "").trim().toUpperCase();
  if (qualityParam && qualityParam !== "HD" && qualityParam !== "SD") {
    return json({ success: false, total: 0, stations: [], error: "quality must be HD or SD" }, 400, request.headers.get("origin"));
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("radio_stations")
      .select("*").eq("is_active", true).eq("is_disabled", false).order("is_recommended", { ascending: false })
      .order("name", { ascending: true });
    if (error) throw error;

    const curated = (data || []).map((s: any) => ({
      id: s.station_key,
      name: s.name,
      language: s.language,
      category: s.category,
      country: s.country,
      countrycode: s.countrycode || "",
      languagecodes: s.languagecodes || "",
      streamUrl: s.stream_url,
      homepage: s.homepage,
      logo: s.logo,
      source: s.source,
      isActive: s.is_active,
      isRecommended: s.is_recommended === true,
      description: s.description,
      // Stations saved before this field existed have no value: they are SD.
      quality: String(s.quality || "").toUpperCase() === "HD" ? "HD" : "SD"
    }));

    let directory: any[] = [];
    if (source !== "curated") {
      const limit = Math.min(Math.max(Number(process.env.RADIO_BROWSER_LIMIT || 100), 1), 500);
      const rb = new URLSearchParams({
        hidebroken: "true", is_https: "true", limit: String(limit),
        order: "clickcount", reverse: "true"
      });
      if (language) rb.set("language", params.get("language")!);
      if (country) rb.set("country", params.get("country")!);
      if (category) rb.set("tag", params.get("category")!);
      if (q) rb.set("name", params.get("q")!);

      const base = (process.env.RADIO_BROWSER_BASE_URL || "https://de1.api.radio-browser.info").replace(/\/$/, "");
      const response = await fetch(`${base}/json/stations/search?${rb}`, {
        headers: { "User-Agent": process.env.RADIO_BROWSER_USER_AGENT || "AganFM/2.0", "Accept": "application/json" },
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error(`Radio Browser returned HTTP ${response.status}`);
      const rows = await response.json() as RBStation[];
      directory = rows.map(fromRadioBrowser).filter(Boolean) as any[];
    }

    let stations = source === "curated" ? curated : source === "directory" ? directory : [...curated, ...directory];
    const seen = new Set<string>();
    stations = stations.filter((s: any) => {
      const key = String(s.streamUrl || "").toLowerCase().replace(/\/$/, "");
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    });

    if (language) stations = stations.filter((s: any) => String(s.language).toLowerCase().includes(language));
    if (category) stations = stations.filter((s: any) => String(s.category).toLowerCase().includes(category) ||
      (s.source === "Radio Browser" && String(s.category).toLowerCase() === category));
    if (country) stations = stations.filter((s: any) => String(s.country).toLowerCase().includes(country));
    if (q) stations = stations.filter((s: any) => `${s.name} ${s.language} ${s.category} ${s.country}`.toLowerCase().includes(q));

    if (qualityParam) stations = stations.filter((s: any) => s.quality === qualityParam);

    return json({
      success: true, total: stations.length,
      filters: { language, category, country, q, source, quality: qualityParam },
      stations
    }, 200, request.headers.get("origin"));
  } catch (error) {
    return json({
      success: false, total: 0, stations: [],
      error: error instanceof Error ? error.message : "Unable to load stations"
    }, 502, request.headers.get("origin"));
  }
};

export const config: Config = { path: "/api/stations" };
