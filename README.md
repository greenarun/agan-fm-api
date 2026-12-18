# Agan FM Radio API

A lightweight radio-directory API for the Agan FM React Native app. It runs on Netlify Functions and uses Radio Browser as its initial live directory source.

## Features

- `GET /api/stations` returns HTTPS stations from Radio Browser.
- Filter by language, country, category/tag and search text.
- Deduplicates stations by stream URL.
- Returns a consistent JSON shape for the mobile app.
- `GET /api/health` checks whether the API is running.
- Audio streams are played directly by the app; this API does not proxy audio.

> Important: directory availability is not permission to rebroadcast or redistribute a station. Confirm the station's terms and use authorised direct audio URLs. A station appearing in a directory does not guarantee that its stream works or is audio-only.

## 1. Deploy using GitHub + Netlify

1. Create a GitHub repository named `agan-fm-radio-api`.
2. Upload all files in this project to the repository root.
3. Sign in at https://app.netlify.com/.
4. Choose **Add new project → Import an existing project**.
5. Select your GitHub repository.
6. Build command: `npm run build`
7. Publish directory: leave blank.
8. Deploy.

Netlify Functions are deployed from `netlify/functions` as configured in `netlify.toml`.

## 2. Test the API

Replace `YOUR-SITE` with your Netlify site domain:

```text
https://YOUR-SITE.netlify.app/api/health
https://YOUR-SITE.netlify.app/api/stations
https://YOUR-SITE.netlify.app/api/stations?language=Tamil
https://YOUR-SITE.netlify.app/api/stations?language=Tamil&country=India
https://YOUR-SITE.netlify.app/api/stations?language=Tamil&category=news
https://YOUR-SITE.netlify.app/api/stations?q=Sun
```

Radio Browser station tags and language metadata are community supplied. Filters may return no results if a station is not correctly tagged. The `category=news` filter maps to Radio Browser's tag search; it is not a guarantee that the station is a 24x7 news channel.

## 3. Use it in React Native

```ts
const API_BASE_URL = "https://YOUR-SITE.netlify.app";

export async function getTamilNewsStations() {
  const response = await fetch(
    `${API_BASE_URL}/api/stations?language=Tamil&country=India&category=news`
  );

  if (!response.ok) {
    throw new Error(`Radio API failed: ${response.status}`);
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.error || "Unable to load stations");
  }

  return result.stations;
}
```

Use the returned `streamUrl` as the source for your existing audio player. Do not send audio bytes through the Netlify Function.

## 4. Add a verified station manually

The initial project deliberately does not include guessed Sun News, Polimer News or News18 Tamil stream URLs.

When you have a direct, authorised HTTPS audio stream, add it to `getCuratedStations()` in `netlify/functions/stations.mts`, for example:

```ts
const verifiedStations: Station[] = [
  {
    id: "sun-news-audio",
    name: "Sun News",
    language: "Tamil",
    category: "News",
    country: "India",
    streamUrl: "https://OFFICIAL-VERIFIED-AUDIO-STREAM",
    homepage: "https://OFFICIAL-STATION-WEBSITE",
    logo: "",
    source: "Official provider",
    isActive: true
  }
];

return verifiedStations.filter((station) =>
  station.isActive && station.streamUrl.startsWith("https://")
);
```

Replace the example URL with a real stream only after testing it and confirming that you are allowed to use it. Never activate the placeholder in `data/curated-stations.json`.

## 5. Local development

Install Node.js (LTS), then run:

```bash
npm install
npm run build
npx netlify dev
```

The local API will be available at:

```text
http://localhost:8888/api/health
http://localhost:8888/api/stations
```

## 6. Configuration

Optional Netlify environment variables:

- `RADIO_BROWSER_BASE_URL` – Radio Browser API base URL.
- `RADIO_BROWSER_LIMIT` – maximum directory results per request (1–500).
- `RADIO_BROWSER_USER_AGENT` – descriptive API client identifier.
- `ALLOWED_ORIGINS` – comma-separated allowed origins. Leave unset for `*`. For a public mobile app, wildcard CORS is normally acceptable because CORS is not authentication.

Set environment variables in **Netlify → Site configuration → Environment variables**, then redeploy.

## Notes / limitations

- This starter currently integrates Radio Browser and a curated-list extension point. It does not claim to integrate Online Radios until its response format and current API behaviour have been verified.
- Radio Browser may be temporarily unavailable; this version returns an HTTP 502 error rather than silently pretending it has data.
- This is a directory API, not a stream relay, DRM bypass, or rights-management system.
- For production, consider a database (Firebase or Netlify Blobs) for editing curated stations without code changes, plus a scheduled stream-health checker.
# agan-fm-api
