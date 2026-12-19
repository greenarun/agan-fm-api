# Agan FM Radio API + Admin Panel

Version 2.0. This project adds a protected browser-based admin panel so you can create, edit, enable, disable and delete stations without editing GitHub files.

## What is included

- Netlify Functions API: `/api/stations`, `/api/health`
- Protected admin API: `/api/admin/stations`
- Admin dashboard: `/admin/`
- Supabase database for persistent station records
- Supabase email/password sign-in
- Server-side allowlist (`ADMIN_EMAILS`) to restrict admin access
- Radio Browser integration for directory discovery
- Curated stations take priority over directory results during deduplication
- Only HTTPS stream URLs are accepted in the admin panel
- A `quality` field (HD or SD, default SD) on every station, set by hand in the admin panel

The API returns station metadata and direct stream URLs. It does not proxy audio.

## A. Create Supabase database

1. Create a project at https://supabase.com/.
2. Open **SQL Editor → New query**.
3. Copy and run all SQL from `supabase/schema.sql`.
4. Open **Project Settings → API** and copy:
   - Project URL
   - anon / publishable key
   - service_role / secret key

Never put the service-role key in browser code, GitHub, or the React Native app.

## B. Create the admin login

1. In Supabase, open **Authentication → Users**.
2. Add a user with your email and a strong password.
3. Disable public sign-ups in Authentication settings if they are enabled.
4. Use this exact email in the Netlify `ADMIN_EMAILS` environment variable.

Only emails listed in `ADMIN_EMAILS` can use the admin API, even if another Supabase user can sign in.

## C. Push to GitHub and deploy

1. Create a GitHub repository, e.g. `agan-fm-radio-api`.
2. Upload the project files and folders to the repository root.
3. In Netlify, choose **Add new project → Import an existing project**.
4. Select the GitHub repository.
5. Build command: `npm run build`
6. Publish directory: `public`
7. Deploy.

## D. Add Netlify environment variables

In Netlify: **Site configuration → Environment variables**, add:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_ANON_KEY` | Your Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase service-role/secret key |
| `ADMIN_EMAILS` | Your admin email (comma-separated for multiple admins) |
| `RADIO_BROWSER_LIMIT` | `100` (optional) |
| `RADIO_BROWSER_BASE_URL` | `https://de1.api.radio-browser.info` (optional) |

Then trigger a new deploy.

**Visibility:** the public API returns a station only when `is_active = true` AND `is_disabled = false`. The admin panel always lists every station, so disabled ones can be edited and re-enabled.

**Upgrading an existing database:** run the whole of `supabase/schema.sql` again in the SQL Editor (it is safe to repeat). It adds the `countrycode` and `languagecodes` columns (existing `country` and `language` are not touched; only exact matches such as `FR` or `India` and `Tamil` are filled in, the rest stay empty for you to set in the admin panel), adds the `quality` column (every existing station becomes `SD`) and the `is_recommended` column, copying every existing `is_featured` value into it. The old `is_featured` column is kept; once the new version works, you can drop it with the optional last statement in the file. Do this before deploying the new version, otherwise saving a station in the admin panel fails. The public anon key is delivered to the admin page by `/admin-config.json`; the service-role key stays server-side.

## E. Open the admin panel

Visit:

`https://YOUR-SITE.netlify.app/admin/`

Sign in with the Supabase user you created.

You can:
- Add stations
- Edit station details and stream URLs
- Mark stations Active or Inactive (`is_active`), and separately Disabled ("Want to disable", `is_disabled`); filter the list by All / Active / Inactive / Disabled
- Mark stations as recommended
- Search and filter stations
- Delete stations

The panel validates HTTPS URLs, but cannot guarantee that a URL is a working audio stream. Test each stream in your app before enabling it. Do not add a video-only HLS stream to an audio-only station list.

## F. Test the API

```text
https://YOUR-SITE.netlify.app/api/health
https://YOUR-SITE.netlify.app/api/stations
https://YOUR-SITE.netlify.app/api/stations?language=Tamil
https://YOUR-SITE.netlify.app/api/stations?language=Tamil&category=News&country=India
https://YOUR-SITE.netlify.app/api/stations?source=curated
```

Query parameters:
- `language` — language name, e.g. Tamil
- `category` — category/tag, e.g. News
- `country` — country name, e.g. India
- `q` — search text
- `source=curated` — only stations you manage in the admin panel
- `source=directory` — only Radio Browser results
- `source=all` — curated + Radio Browser (default)
- `quality` — `HD` or `SD` (anything else returns HTTP 400). Example: `/api/stations?language=Tamil&source=curated&quality=HD`

### Quality (HD / SD)

Every station also carries four Radio Browser style location fields: `country`, `countrycode` (two letters, e.g. `IN`), `language` and `languagecodes` (comma-separated codes, e.g. `ta`). They are empty strings when not known. For Radio Browser (directory) stations they are filled from Radio Browser's own `country`, `countrycode`, `language` and `languagecodes`. Nothing is guessed. All existing fields are unchanged.

Every station in the response has `"quality": "HD"` or `"SD"`, and `"isRecommended": true` or `false` (the old `isFeatured` field is gone).

- Curated stations: set in the admin panel (Add / Edit station → Quality). The default is SD, and stations saved before this field existed are SD.
- Set HD only when you have checked the stream yourself. The API never labels a station HD from its name or bitrate.
- Radio Browser (directory) stations are always `SD`, because their quality cannot be verified here. `?quality=HD` therefore returns curated stations only.

## G. Connect to React Native

```ts
const API_BASE_URL = "https://YOUR-SITE.netlify.app";

export async function getTamilNewsStations() {
  const response = await fetch(
    `${API_BASE_URL}/api/stations?language=Tamil&category=News&country=India&source=curated`
  );

  if (!response.ok) {
    throw new Error(`Radio API failed: ${response.status}`);
  }

  const result = await response.json();
  if (!result.success) throw new Error(result.error || "Unable to load stations");

  return result.stations;
}
```

Use `station.streamUrl` with your existing audio player. `source=curated` is recommended for a controlled Tamil news category because directory tags are user-submitted and not always accurate.

## Security notes

- Do not commit `.env` files.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` in the admin JavaScript, public config endpoint, or mobile app.
- Keep `ADMIN_EMAILS` restricted to trusted administrators.
- Use a strong unique password and enable MFA for the Supabase admin account if available.
- The admin endpoint checks the Supabase access token and the email allowlist on every request.
- Supabase RLS is enabled; Netlify Functions use the service-role key only on the server.
- HTTPS URL validation does not prove stream ownership, audio-only format, availability, or permission to rebroadcast.
