-- Run this entire script in Supabase Dashboard > SQL Editor.
create table if not exists public.radio_stations (
  id uuid primary key default gen_random_uuid(),
  station_key text unique not null,
  name text not null,
  language text not null default 'Unknown',
  category text not null default 'Radio',
  country text not null default 'Unknown',
  countrycode text not null default '',
  languagecodes text not null default '',
  stream_url text not null,
  homepage text not null default '',
  logo text not null default '',
  source text not null default 'Agan FM',
  is_active boolean not null default true,
  is_disabled boolean not null default false,
  is_recommended boolean not null default false,
  description text not null default '',
  quality text not null default 'SD' constraint radio_stations_quality_check check (quality in ('HD', 'SD')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade for an existing database (safe to run again): is_disabled is independent of is_active.
-- A station is public only when is_active = true AND is_disabled = false. Existing rows are not changed.
alter table public.radio_stations add column if not exists is_disabled boolean not null default false;

-- Upgrade for an existing database (safe to run again): featured -> recommended.
-- Adds is_recommended and copies every existing is_featured value into it. The old is_featured column is NOT
-- dropped here, so nothing is lost; see the optional last step at the end of this file.
alter table public.radio_stations add column if not exists is_recommended boolean not null default false;
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'radio_stations' and column_name = 'is_featured') then
    update public.radio_stations set is_recommended = true where is_featured = true and is_recommended = false;
  end if;
end $$;

-- Upgrade for an existing database (safe to run again): Radio Browser metadata.
-- country and language already exist and are NOT touched. This only adds countrycode (ISO 3166-1 alpha-2, e.g. 'IN')
-- and languagecodes (comma-separated ISO 639 codes, e.g. 'ta'); existing rows start empty.
alter table public.radio_stations add column if not exists countrycode text not null default '';
alter table public.radio_stations add column if not exists languagecodes text not null default '';

-- Fill in only what can be read exactly, never guessed, and never over a value that is already there:
--  * countrycode: when country is already a two-letter code ('FR'), or exactly an English country name below.
--  * languagecodes: when language is exactly one of the language names below.
-- Anything else (for example the spelling 'Srilanka') stays empty: set it by hand in the admin panel.
update public.radio_stations
   set countrycode = upper(country)
 where countrycode = '' and country ~ '^[A-Za-z]{2}$';

update public.radio_stations s
   set countrycode = m.code
  from (values
    ('india','IN'),('sri lanka','LK'),('canada','CA'),('united kingdom','GB'),('united states','US'),
    ('france','FR'),('switzerland','CH'),('norway','NO'),('malaysia','MY'),('singapore','SG'),
    ('australia','AU'),('germany','DE'),('new zealand','NZ'),('qatar','QA'),('united arab emirates','AE'),
    ('saudi arabia','SA'),('kuwait','KW'),('oman','OM'),('bahrain','BH'),('sweden','SE'),
    ('denmark','DK'),('netherlands','NL'),('italy','IT'),('south africa','ZA'),('mauritius','MU'),
    ('indonesia','ID'),('japan','JP'),('pakistan','PK'),('bangladesh','BD'),('nepal','NP'),('israel','IL')
  ) as m(name, code)
 where s.countrycode = '' and lower(trim(s.country)) = m.name;

update public.radio_stations s
   set languagecodes = m.code
  from (values
    ('tamil','ta'),('hindi','hi'),('telugu','te'),('malayalam','ml'),('kannada','kn'),('english','en'),
    ('marathi','mr'),('bengali','bn'),('gujarati','gu'),('punjabi','pa'),('urdu','ur'),('sinhala','si')
  ) as m(name, code)
 where s.languagecodes = '' and lower(trim(s.language)) = m.name;

-- Upgrade for an existing database (safe to run again): adds the quality column.
-- Existing stations get 'SD'. Set 'HD' only after you have verified the stream's quality.
alter table public.radio_stations add column if not exists quality text not null default 'SD';
update public.radio_stations set quality = 'SD' where quality is null or quality not in ('HD', 'SD');
alter table public.radio_stations drop constraint if exists radio_stations_quality_check;
alter table public.radio_stations add constraint radio_stations_quality_check check (quality in ('HD', 'SD'));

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

-- OPTIONAL, run LAST and only after the new version is deployed and you have checked the stations in the admin
-- panel (older databases only; skip it on a new install). It removes the unused old column. This cannot be undone.
-- alter table public.radio_stations drop column if exists is_featured;
