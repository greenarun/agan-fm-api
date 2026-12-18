-- Run this entire script in Supabase Dashboard > SQL Editor.
create table if not exists public.radio_stations (
  id uuid primary key default gen_random_uuid(),
  station_key text unique not null,
  name text not null,
  language text not null default 'Unknown',
  category text not null default 'Radio',
  country text not null default 'Unknown',
  stream_url text not null,
  homepage text not null default '',
  logo text not null default '',
  source text not null default 'Agan FM',
  is_active boolean not null default true,
  is_featured boolean not null default false,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists radio_stations_active_idx
  on public.radio_stations (is_active, language, category);

alter table public.radio_stations enable row level security;

-- All access is performed by Netlify Functions using the service-role key.
-- Do not create public insert/update/delete policies.
-- The service-role key must NEVER be placed in browser code.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists radio_stations_updated_at on public.radio_stations;
create trigger radio_stations_updated_at
before update on public.radio_stations
for each row execute function public.set_updated_at();
