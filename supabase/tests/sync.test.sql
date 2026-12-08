-- Behavioural tests for sync_push / sync_pull / limits. Run after shim.sql + migrations. Fails loudly on any mismatch.
\set ON_ERROR_STOP 1
insert into auth.users (id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into catalog_models values ('ducati-panigale-v4','Ducati','Panigale V4',2018,null,'petrol','manual',1) on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);

do $$
declare r jsonb; p jsonb;
  u1 text := '11111111-1111-4111-8111-111111111111';
  b1 text := 'aaaaaaaa-0000-4000-8000-000000000001';
begin
  -- 1. Insert profile + bike + reading + item + service log + log item
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'profiles', jsonb_build_array(jsonb_build_object('id',u1,'locale','ta','default_daily_km',40,'consent_version','2026-12-v1','consent_at',now(),'updated_at','2027-01-01T00:00:00Z')),
    'bikes', jsonb_build_array(jsonb_build_object('id',b1,'user_id',u1,'catalog_model_id','ducati-panigale-v4','brand','Ducati','model','Panigale V4','year',2022,'nickname','Red','updated_at','2027-01-01T00:00:00Z')),
    'odometer_readings', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'user_id',u1,'bike_id',b1,'km',1000,'recorded_on','2027-01-01','source','onboarding','updated_at','2027-01-01T00:00:00Z')),
    'maintenance_items', jsonb_build_array(jsonb_build_object('id','cccccccc-0000-4000-8000-000000000001','user_id',u1,'bike_id',b1,'item_code','engine_oil','interval_km',12000,'interval_months',12,'last_done_km',1000,'last_done_on','2027-01-01','updated_at','2027-01-01T00:00:00Z')),
    'service_logs', jsonb_build_array(jsonb_build_object('id','dddddddd-0000-4000-8000-000000000001','user_id',u1,'bike_id',b1,'done_on','2027-01-02','km',1100,'total_cost_paise',500000,'updated_at','2027-01-02T00:00:00Z')),
    'service_log_items', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'user_id',u1,'service_log_id','dddddddd-0000-4000-8000-000000000001','item_code','engine_oil','cost_paise',500000,'updated_at','2027-01-02T00:00:00Z'))
  ));
  assert (r->>'applied')::int = 6, 'applied 6: ' || r::text;
  assert jsonb_array_length(r->'rejected') = 0, 'no rejects: ' || r::text;

  -- 2. Idempotent replay → all skipped
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'bikes', jsonb_build_array(jsonb_build_object('id',b1,'user_id',u1,'brand','Ducati','model','Panigale V4','nickname','Red','updated_at','2027-01-01T00:00:00Z'))));
  assert (r->>'skipped_stale')::int = 1, 'replay skipped: ' || r::text;

  -- 3. Newer write wins
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'bikes', jsonb_build_array(jsonb_build_object('id',b1,'user_id',u1,'brand','Ducati','model','Panigale V4','nickname','Rosso','updated_at','2027-01-03T00:00:00Z'))));
  assert (r->>'applied')::int = 1, 'newer applied';
  assert (select nickname from bikes where id = b1::uuid) = 'Rosso', 'nickname updated';

  -- 4. Foreign user_id rejected FORBIDDEN, batch continues
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'bikes', jsonb_build_array(
      jsonb_build_object('id',gen_random_uuid(),'user_id','22222222-2222-4222-8222-222222222222','brand','X','model','Y','nickname','Z','updated_at','2027-01-03T00:00:00Z'),
      jsonb_build_object('id',gen_random_uuid(),'user_id',u1,'brand','KTM','model','390 Duke','nickname','D','updated_at','2027-01-03T00:00:00Z'))));
  assert r->'rejected'->0->>'code' = 'FORBIDDEN', 'forbidden: ' || r::text;
  assert (r->>'applied')::int = 1, 'second row applied';

  -- 5. Validation: insurance without expiry rejected
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'documents', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'user_id',u1,'bike_id',b1,'doc_type','insurance','updated_at','2027-01-03T00:00:00Z'))));
  assert r->'rejected'->0->>'code' = 'VALIDATION_FAILED', 'doc validation: ' || r::text;

  -- 6. Pull full snapshot
  p := sync_pull(null);
  assert jsonb_array_length(p->'changes'->'bikes') = 2, 'pull bikes: ' || (p->'changes'->'bikes')::text;
  assert jsonb_array_length(p->'changes'->'profiles') = 1, 'pull profile';
  assert (p->>'has_more')::boolean = false, 'no more';
  assert p->'entitlement'->>'tier' = 'free', 'tier free';
  assert (p->>'paywall_enabled')::boolean = false, 'paywall off';
  assert (p->>'catalog_version')::int = 1, 'catalog v1';
  -- Incremental pull from the future → empty
  p := sync_pull(now() + interval '1 hour');
  assert jsonb_array_length(p->'changes'->'bikes') = 0, 'incremental empty';

  -- 7. Paywall on: 3rd bike rejected LIMIT_REACHED (user has 2 active)
  perform set_config('role', 'postgres', true);
end $$;

reset role;
update app_config set value = 'true' where key = 'paywall_enabled';
set role authenticated;

do $$
declare r jsonb; u1 text := '11111111-1111-4111-8111-111111111111';
begin
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'bikes', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'user_id',u1,'brand','Honda','model','CBR650R','nickname','H','updated_at','2027-02-03T00:00:00Z'))));
  assert r->'rejected'->0->>'code' = 'LIMIT_REACHED', 'limit: ' || r::text;
  assert photo_quota_ok(u1::uuid), 'photo quota ok at 0';
end $$;

reset role;
insert into entitlements (user_id, tier, source, expires_at) values ('11111111-1111-4111-8111-111111111111','pro','beta','2099-01-01');
set role authenticated;
do $$
declare r jsonb; u1 text := '11111111-1111-4111-8111-111111111111';
begin
  r := sync_push(gen_random_uuid(), gen_random_uuid(), jsonb_build_object(
    'bikes', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'user_id',u1,'brand','Honda','model','CBR650R','nickname','H','updated_at','2027-02-03T00:00:00Z'))));
  assert (r->>'applied')::int = 1, 'pro can add: ' || r::text;
  assert (sync_pull(null)->'entitlement'->>'tier') = 'pro', 'pull shows pro';
end $$;

-- 8. User 2 sees nothing of user 1
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', false);
do $$ begin
  assert jsonb_array_length(sync_pull(null)->'changes'->'bikes') = 0, 'tenant isolation';
end $$;

-- 9. Pagination: has_more when > 1000 rows, tie groups never split
reset role;
insert into odometer_readings (id, user_id, bike_id, km, recorded_on, source, updated_at)
select gen_random_uuid(), '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', g, current_date, 'manual', now()
  from generate_series(1, 1100) g;
insert into odometer_readings (id, user_id, bike_id, km, recorded_on, source, updated_at)
select gen_random_uuid(), '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', g, current_date, 'manual', now()
  from generate_series(1, 400) g;
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
do $$ declare p jsonb; begin
  p := sync_pull(null);
  assert (p->>'has_more')::boolean, 'has_more true';
  assert jsonb_array_length(p->'changes'->'odometer_readings') = 1101, 'page 1 keeps the whole tie group: ' || jsonb_array_length(p->'changes'->'odometer_readings');
  p := sync_pull((p->>'server_time')::timestamptz);
  assert (p->>'has_more')::boolean = false, 'second page complete';
  assert jsonb_array_length(p->'changes'->'odometer_readings') = 400, 'second page rows';
end $$;

reset role;
select garage_cron_readings(array['11111111-1111-4111-8111-111111111111'::uuid]) limit 1;
\echo SYNC_TESTS_PASSED
