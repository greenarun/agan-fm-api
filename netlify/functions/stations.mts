import type { Config } from "@netlify/functions";

type Station = {
  id: string;
  name: string;
  language: string;
  category: string;
  country: string;
  streamUrl: string;
  homepage?: string;
  logo?: string;
  source: string;
  isActive: boolean;
  bitrate?: number;
  codec?: string;
  lastCheckOk?: boolean;
};

type RadioBrowserStation = {
  stationuuid?: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  homepage?: string;
  favicon?: string;
  country?: string;
  countrycode?: string;
  language?: string;
  tags?: string;
  bitrate?: number;
  codec?: string;
  lastcheckok?: boolean | number;
  ssl_error?: boolean;
};

const DEFAULT_BASE = "https://de1.api.radio-browser.info";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "*")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

function corsHeaders(origin: string | null): HeadersInit {
  const allowed = ALLOWED_ORIGINS.includes("*")
    ? "*"
    : origin && ALLOWED_ORIGINS.includes(origin)
      ? origin
      : ALLOWED_ORIGINS[0] || "*";

  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "public, max-age=180, s-maxage=300",
    "Vary": "Origin"
  };
}

function json(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normaliseLanguage(value: string): string {
  return value.toLowerCase().trim();
}

function isHttpsAudioUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function mapRadioBrowser(item: RadioBrowserStation): Station | null {
  const streamUrl = clean(item.url_resolved || item.url);
  const name = clean(item.name);
  if (!name || !streamUrl || !isHttpsAudioUrl(streamUrl)) return null;

  const tags = clean(item.tags);
  const language = clean(item.language)
    .split(",")[0]
    .trim() || "Unknown";
  const isNews = /news|current affairs|talk/i.test(tags);
  const id = clean(item.stationuuid) || streamUrl;

  return {
    id: `rb-${id}`,
    name,
    language,
    category: isNews ? "News" : (tags.split(",")[0]?.trim() || "Radio"),
    country: clean(item.country) || "Unknown",
    streamUrl,
    homepage: clean(item.homepage),
    logo: clean(item.favicon),
    source: "Radio Browser",
    isActive: true,
    bitrate: Number(item.bitrate) || undefined,
    codec: clean(item.codec) || undefined,
    lastCheckOk: item.lastcheckok === true || item.lastcheckok === 1
  };
}

function dedupe(stations: Station[]): Station[] {
  const seen = new Set<string>();
  const result: Station[] = [];

  for (const station of stations) {
    const key = station.streamUrl.toLowerCase().replace(/\/$/, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(station);
  }
  return result;
}

async function fetchRadioBrowser(params: URLSearchParams): Promise<Station[]> {
  const base = (process.env.RADIO_BROWSER_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
  const limit = Math.min(
    Math.max(Number(process.env.RADIO_BROWSER_LIMIT || 100), 1),
    500
  );

  const language = params.get("language") || "";
  const country = params.get("country") || "";
  const category = params.get("category") || "";
  const query = params.get("q") || "";

  const apiParams = new URLSearchParams({
    hidebroken: "true",
    is_https: "true",
    limit: String(limit),
    order: "clickcount",
    reverse: "true"
  });

  if (language) apiParams.set("language", language);
  if (country) apiParams.set("country", country);
  if (category) apiParams.set("tag", category);
  if (query) apiParams.set("name", query);

  const endpoint = `${base}/json/stations/search?${apiParams.toString()}`;
  const response = await fetch(endpoint, {
    headers: {
      "User-Agent": process.env.RADIO_BROWSER_USER_AGENT || "AganFM/1.0",
      "Accept": "application/json"
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!response.ok) {
    throw new Error(`Radio Browser returned HTTP ${response.status}`);
  }

  const payload = await response.json() as RadioBrowserStation[];
  return Array.isArray(payload)
    ? payload.map(mapRadioBrowser).filter((station): station is Station => Boolean(station))
    : [];
}

async function getCuratedStations(): Promise<Station[]> {
  // Keep manually verified stations in this function for the initial deployment.
  // This avoids relying on a local JSON file path in the serverless bundle.
  return [];
}

export default async (request: Request) => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "GET") {
    return json({ success: false, error: "Method not allowed" }, 405, origin);
  }

  const url = new URL(request.url);
  const params = url.searchParams;
  const language = params.get("language") || "";
  const category = params.get("category") || "";
  const country = params.get("country") || "";
  const q = params.get("q") || "";

  try {
    const [directoryStations, curatedStations] = await Promise.all([
      fetchRadioBrowser(params),
      getCuratedStations()
    ]);

    // Curated stations are first, so their metadata wins during deduplication.
    let stations = dedupe([...curatedStations, ...directoryStations]);

    if (language) {
      stations = stations.filter((station) =>
        normaliseLanguage(station.language).includes(normaliseLanguage(language))
      );
    }
    if (category) {
      stations = stations.filter((station) =>
        station.category.toLowerCase().includes(category.toLowerCase())
      );
    }
    if (country) {
      stations = stations.filter((station) =>
        station.country.toLowerCase().includes(country.toLowerCase())
      );
    }
    if (q) {
      stations = stations.filter((station) =>
        `${station.name} ${station.language} ${station.category} ${station.country}`
          .toLowerCase()
          .includes(q.toLowerCase())
      );
    }

    return json({
      success: true,
      total: stations.length,
      filters: { language, category, country, q },
      sources: ["Radio Browser", "Agan FM curated list"],
      stations
    }, 200, origin);
  } catch (error) {
    return json({
      success: false,
      total: 0,
      stations: [],
      error: error instanceof Error ? error.message : "Unable to load stations",
      hint: "Try again later. The API does not proxy or host audio streams."
    }, 502, origin);
  }
};

export const config: Config = {
  path: "/api/stations"
};
