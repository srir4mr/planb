-- Plan B Garage: initial schema, RLS, sync RPCs, storage.
-- Apply to both planb-dev and planb-prod (Supabase, Mumbai region).

create extension if not exists pgcrypto;

-- ───────────────────────────── Types ─────────────────────────────
create type item_code as enum ('periodic_service','engine_oil','oil_filter','air_filter','spark_plug',
  'chain_lube','chain_kit','brake_pads_front','brake_pads_rear','brake_fluid','tyre_front','tyre_rear',
  'coolant','battery');
create type doc_type as enum ('insurance','puc','rc','licence');
create type reading_source as enum ('manual','service','fuel','onboarding');
create type tier as enum ('free','pro','fleet');

-- ─────────────────────────── Catalogue ───────────────────────────
create table catalog_models (
  id text primary key, brand text not null, model text not null,
  year_from int, year_to int, fuel text not null default 'petrol',
  source_ref text not null, catalog_version int not null
);
create table catalog_intervals (
  model_id text references catalog_models(id) on delete cascade,
  item_code item_code not null, interval_km int, interval_months int,
  primary key (model_id, item_code),
  check (interval_km is not null or interval_months is not null)
);

create table app_config (key text primary key, value jsonb not null);
insert into app_config (key, value) values ('paywall_enabled', 'false');

-- ─────────────────────────── User data ───────────────────────────
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  locale text not null default 'en' check (locale in ('en','ta')),
  default_daily_km int not null default 30 check (default_daily_km between 1 and 500),
  consent_version text not null, consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null, server_updated_at timestamptz not null default now()
);

create table bikes (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  catalog_model_id text references catalog_models(id),
  brand text not null, model text not null, year int, nickname text not null,
  reg_number text, purchase_date date,
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table odometer_readings (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  bike_id uuid not null references bikes(id) on delete cascade,
  km int not null check (km >= 0), recorded_on date not null,
  source reading_source not null, is_meter_reset boolean not null default false,
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table maintenance_items (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  bike_id uuid not null references bikes(id) on delete cascade,
  item_code item_code not null, interval_km int, interval_months int,
  last_done_km int, last_done_on date, enabled boolean not null default true,
  is_custom boolean not null default false, is_generic boolean not null default false,
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (bike_id, item_code)
);

create table service_logs (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  bike_id uuid not null references bikes(id) on delete cascade,
  done_on date not null, km int not null check (km >= 0),
  garage_name text, total_cost_paise int not null default 0 check (total_cost_paise >= 0),
  notes text, bill_photo_path text,
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table service_log_items (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  service_log_id uuid not null references service_logs(id) on delete cascade,
  item_code item_code not null, cost_paise int not null default 0 check (cost_paise >= 0),
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (service_log_id, item_code)
);

create table documents (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  bike_id uuid not null references bikes(id) on delete cascade,
  doc_type doc_type not null, expires_on date, photo_path text,
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (doc_type in ('rc','licence') or expires_on is not null)
);

create table fuel_logs (
  id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
  bike_id uuid not null references bikes(id) on delete cascade,
  filled_on date not null, km int not null check (km >= 0),
  litres numeric(6,2) not null check (litres > 0),
  amount_paise int not null check (amount_paise >= 0), full_tank boolean not null default true,
  updated_at timestamptz not null, server_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Server-written only (service role). Clients: select own rows.
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null,
  user_agent text, last_push_at timestamptz, last_push_digest text,
  last_stale_nudge_at timestamptz, created_at timestamptz not null default now()
);
create table entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier tier not null default 'free',
  source text not null check (source in ('razorpay','beta','manual')),
  razorpay_subscription_id text unique, expires_at timestamptz,
  updated_at timestamptz not null default now()
);
create table billing_events (
  event_id text primary key, user_id uuid, type text not null,
  payload jsonb not null, received_at timestamptz not null default now()
);

create index on bikes (user_id, server_updated_at);
create index on odometer_readings (user_id, server_updated_at);
create index on odometer_readings (bike_id, recorded_on desc);
create index on maintenance_items (user_id, server_updated_at);
create index on service_logs (user_id, server_updated_at);
create index on service_logs (bike_id, done_on desc);
create index on service_log_items (user_id, server_updated_at);
create index on documents (user_id, server_updated_at);
create index on documents (expires_on) where deleted_at is null;
create index on fuel_logs (user_id, server_updated_at);
create index on fuel_logs (bike_id, filled_on desc);
create index on push_subscriptions (user_id);
create index on profiles (id, server_updated_at);

-- ─────────────────── server_updated_at triggers ───────────────────
create or replace function garage_touch_server_updated_at() returns trigger
language plpgsql as $$
begin
  new.server_updated_at := now();
  return new;
end $$;

create or replace function garage_profiles_defaults() returns trigger
language plpgsql as $$
begin
  new.created_at := coalesce(new.created_at, now());
  return new;
end $$;
create trigger profiles_defaults before insert on profiles
  for each row execute function garage_profiles_defaults();

do $$
declare t text;
begin
  foreach t in array array['profiles','bikes','odometer_readings','maintenance_items','service_logs',
                           'service_log_items','documents','fuel_logs'] loop
    execute format('create trigger %I before insert or update on %I
                    for each row execute function garage_touch_server_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- ─────────────────────────────── RLS ───────────────────────────────
alter table catalog_models enable row level security;
alter table catalog_intervals enable row level security;
alter table app_config enable row level security;
create policy catalog_models_read on catalog_models for select to anon, authenticated using (true);
create policy catalog_intervals_read on catalog_intervals for select to anon, authenticated using (true);
create policy app_config_read on app_config for select to anon, authenticated using (true);

alter table profiles enable row level security;
create policy profiles_select on profiles for select to authenticated using (id = auth.uid());
create policy profiles_insert on profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_update on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

alter table bikes enable row level security;
create policy bikes_select on bikes for select to authenticated using (user_id = auth.uid());
create policy bikes_insert on bikes for insert to authenticated with check (user_id = auth.uid());
create policy bikes_update on bikes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Children: owner check plus the parent must belong to the same user (blocks cross-tenant FK attachment).
do $$
declare t text;
begin
  foreach t in array array['odometer_readings','maintenance_items','service_logs','documents','fuel_logs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (user_id = auth.uid())', t || '_select', t);
    execute format('create policy %I on %I for insert to authenticated with check (user_id = auth.uid()
                    and exists (select 1 from bikes b where b.id = bike_id and b.user_id = auth.uid()))', t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated using (user_id = auth.uid())
                    with check (user_id = auth.uid()
                    and exists (select 1 from bikes b where b.id = bike_id and b.user_id = auth.uid()))', t || '_update', t);
  end loop;
end $$;

alter table service_log_items enable row level security;
create policy service_log_items_select on service_log_items for select to authenticated using (user_id = auth.uid());
create policy service_log_items_insert on service_log_items for insert to authenticated with check (user_id = auth.uid()
  and exists (select 1 from service_logs s where s.id = service_log_id and s.user_id = auth.uid()));
create policy service_log_items_update on service_log_items for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid()
  and exists (select 1 from service_logs s where s.id = service_log_id and s.user_id = auth.uid()));

alter table push_subscriptions enable row level security;
create policy push_subscriptions_select on push_subscriptions for select to authenticated using (user_id = auth.uid());
alter table entitlements enable row level security;
create policy entitlements_select on entitlements for select to authenticated using (user_id = auth.uid());
alter table billing_events enable row level security; -- service role only

-- ─────────────────────── Entitlement helpers ───────────────────────
create or replace function garage_paywall_enabled() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (value)::text::boolean from app_config where key = 'paywall_enabled'), false)
$$;

create or replace function garage_effective_tier(uid uuid) returns tier
language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.tier from entitlements e
    where e.user_id = uid and e.tier <> 'free' and (e.expires_at is null or e.expires_at > now())
  ), 'free'::tier)
$$;

create or replace function photo_quota_ok(uid uuid) returns boolean
language sql stable security definer set search_path = public, storage as $$
  select not garage_paywall_enabled()
      or garage_effective_tier(uid) <> 'free'
      or (select count(*) from storage.objects o
          where o.bucket_id = 'garage-files' and o.name like uid::text || '/%') < 10
$$;

-- ─────────────────────────── sync_push ───────────────────────────
-- Idempotent LWW upsert. security invoker: RLS applies to every row.
create or replace function sync_push(device_id uuid, batch_id uuid, changes jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  tables text[] := array['profiles','bikes','odometer_readings','maintenance_items','service_logs',
                         'documents','fuel_logs','service_log_items'];
  t text; r jsonb; cols text; ins_cols text; tcols text[]; n int; total int := 0;
  applied int := 0; skipped int := 0; rejected jsonb := '[]'::jsonb;
  owner_col text; is_new boolean; active_bikes int;
begin
  if uid is null then
    raise exception using errcode = '28000', message = 'UNAUTHENTICATED';
  end if;

  foreach t in array tables loop
    total := total + coalesce(jsonb_array_length(changes -> t), 0);
  end loop;
  if total > 500 then
    raise exception using errcode = '22023', message = 'VALIDATION_FAILED: max 500 rows per request';
  end if;

  foreach t in array tables loop
    continue when changes -> t is null or jsonb_typeof(changes -> t) <> 'array';
    owner_col := case when t = 'profiles' then 'id' else 'user_id' end;

    select array_agg(column_name::text) into tcols
      from information_schema.columns
     where table_schema = 'public' and table_name = t
       and column_name not in ('server_updated_at', 'created_at');

    for r in select * from jsonb_array_elements(changes -> t) loop
      begin
        if (r ->> owner_col) is null or (r ->> owner_col)::uuid <> uid then
          rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'FORBIDDEN',
                                                     'message', 'Row does not belong to you');
          continue;
        end if;
        if (r ->> 'updated_at') is null then
          rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'VALIDATION_FAILED',
                                                     'message', 'updated_at is required');
          continue;
        end if;

        if t = 'bikes' and (r ->> 'deleted_at') is null then
          select not exists (select 1 from bikes where id = (r ->> 'id')::uuid) into is_new;
          if is_new then
            select count(*) into active_bikes from bikes where user_id = uid and deleted_at is null;
            if garage_paywall_enabled() and garage_effective_tier(uid) = 'free' and active_bikes >= 2 then
              rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'LIMIT_REACHED',
                                                         'message', 'Free plan allows 2 active bikes');
              continue;
            end if;
          end if;
        end if;

        -- Only columns present in the payload are written, so omitted columns keep their defaults.
        select string_agg(format('%I', c), ', '),
               string_agg(format('%I = excluded.%I', c, c), ', ') filter (where c <> 'id')
          into ins_cols, cols
          from unnest(tcols) c where r ? c;
        execute format(
          'insert into %1$I (%2$s) select %2$s from jsonb_populate_record(null::%1$I, $1)
           on conflict (id) do update set %3$s where %1$I.updated_at < excluded.updated_at',
          t, ins_cols, cols) using r;
        get diagnostics n = row_count;
        if n > 0 then applied := applied + 1; else skipped := skipped + 1; end if;
      exception
        when unique_violation then
          rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'CONFLICT', 'message', sqlerrm);
        when insufficient_privilege then
          rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'FORBIDDEN', 'message', sqlerrm);
        when others then
          if sqlstate = '42501' then
            rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'FORBIDDEN', 'message', sqlerrm);
          else
            rejected := rejected || jsonb_build_object('table', t, 'id', r ->> 'id', 'code', 'VALIDATION_FAILED', 'message', sqlerrm);
          end if;
      end;
    end loop;
  end loop;

  return jsonb_build_object('batch_id', batch_id, 'applied', applied, 'skipped_stale', skipped,
                            'rejected', rejected, 'server_time', now());
end $$;

-- ─────────────────────────── sync_pull ───────────────────────────
-- Cursor = server_updated_at (inclusive). A page never splits a group of rows that share one
-- server_updated_at (one push transaction), so the next cursor can safely be cutoff + 1 µs.
-- When the snapshot is complete, server_time is now() - 60 s so rows from transactions that began
-- before this call but committed after it are never skipped (re-sent rows are harmless under LWW).
create or replace function garage_user_rows(uid uuid, since timestamptz)
returns table (t text, ts timestamptz, r jsonb)
language sql stable security invoker set search_path = public as $$
  select 'profiles', server_updated_at, to_jsonb(x) from profiles x where id = uid and (since is null or server_updated_at >= since)
  union all select 'bikes', server_updated_at, to_jsonb(x) from bikes x where user_id = uid and (since is null or server_updated_at >= since)
  union all select 'odometer_readings', server_updated_at, to_jsonb(x) from odometer_readings x where user_id = uid and (since is null or server_updated_at >= since)
  union all select 'maintenance_items', server_updated_at, to_jsonb(x) from maintenance_items x where user_id = uid and (since is null or server_updated_at >= since)
  union all select 'service_logs', server_updated_at, to_jsonb(x) from service_logs x where user_id = uid and (since is null or server_updated_at >= since)
  union all select 'service_log_items', server_updated_at, to_jsonb(x) from service_log_items x where user_id = uid and (since is null or server_updated_at >= since)
  union all select 'documents', server_updated_at, to_jsonb(x) from documents x where user_id = uid and (since is null or server_updated_at >= since)
  union all select 'fuel_logs', server_updated_at, to_jsonb(x) from fuel_logs x where user_id = uid and (since is null or server_updated_at >= since)
$$;

create or replace function sync_pull(since timestamptz default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  uid uuid := auth.uid();
  lim constant int := 1000;
  cutoff timestamptz;
  more boolean := false;
  result jsonb;
  ent record;
begin
  if uid is null then
    raise exception using errcode = '28000', message = 'UNAUTHENTICATED';
  end if;

  select u.ts into cutoff from garage_user_rows(uid, since) u order by u.ts offset lim - 1 limit 1;
  if cutoff is not null then
    select exists (select 1 from garage_user_rows(uid, since) u where u.ts > cutoff) into more;
  end if;

  select e.tier, e.expires_at into ent from entitlements e where e.user_id = uid;

  with page as (
    select * from garage_user_rows(uid, since) u where not more or u.ts <= cutoff
  ),
  grouped as (select page.t, jsonb_agg(page.r order by page.ts) rs from page group by page.t)
  select jsonb_build_object(
    'server_time', case when more then cutoff + interval '1 microsecond' else now() - interval '60 seconds' end,
    'changes', jsonb_build_object(
      'profiles', coalesce((select rs from grouped g where g.t = 'profiles'), '[]'),
      'bikes', coalesce((select rs from grouped g where g.t = 'bikes'), '[]'),
      'odometer_readings', coalesce((select rs from grouped g where g.t = 'odometer_readings'), '[]'),
      'maintenance_items', coalesce((select rs from grouped g where g.t = 'maintenance_items'), '[]'),
      'service_logs', coalesce((select rs from grouped g where g.t = 'service_logs'), '[]'),
      'service_log_items', coalesce((select rs from grouped g where g.t = 'service_log_items'), '[]'),
      'documents', coalesce((select rs from grouped g where g.t = 'documents'), '[]'),
      'fuel_logs', coalesce((select rs from grouped g where g.t = 'fuel_logs'), '[]')
    ),
    'entitlement', jsonb_build_object('tier', coalesce(ent.tier::text, 'free'), 'expires_at', ent.expires_at),
    'paywall_enabled', garage_paywall_enabled(),
    'catalog_version', coalesce((select max(catalog_version) from catalog_models), 0),
    'has_more', more
  ) into result;

  return result;
end $$;

grant execute on function sync_push(uuid, uuid, jsonb) to authenticated;
grant execute on function sync_pull(timestamptz) to authenticated;
revoke execute on function sync_push(uuid, uuid, jsonb) from anon;
revoke execute on function sync_pull(timestamptz) from anon;
revoke execute on function garage_user_rows(uuid, timestamptz) from anon;

-- ───────────────────── Cron helper (service role) ─────────────────────
-- Readings needed by the reminder engine: last 120 days plus the latest reading of every bike.
create or replace function garage_cron_readings(uids uuid[]) returns setof odometer_readings
language sql stable security definer set search_path = public as $$
  select * from odometer_readings
   where user_id = any(uids) and deleted_at is null and recorded_on >= current_date - 120
  union
  (select distinct on (bike_id) * from odometer_readings
    where user_id = any(uids) and deleted_at is null
    order by bike_id, recorded_on desc, km desc)
$$;
revoke execute on function garage_cron_readings(uuid[]) from anon, authenticated;

-- ─────────────────────────────── Storage ───────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('garage-files', 'garage-files', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

create policy garage_files_select on storage.objects for select to authenticated
  using (bucket_id = 'garage-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy garage_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'garage-files' and (storage.foldername(name))[1] = auth.uid()::text
              and photo_quota_ok(auth.uid()));
