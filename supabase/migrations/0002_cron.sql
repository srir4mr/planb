-- Plan B Garage: daily reminder job (09:00 IST = 03:30 UTC).
-- Before applying, store two secrets in Supabase Vault (SQL editor, once per project):
--   select vault.create_secret('https://planbclub.in/api/garage/cron/daily', 'garage_cron_url');
--   select vault.create_secret('<same value as Vercel CRON_SECRET>', 'garage_cron_secret');
-- For planb-dev, point garage_cron_url at a preview URL that bypasses Deployment Protection, or skip this migration.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('garage-daily-push')
 where exists (select 1 from cron.job where jobname = 'garage-daily-push');

select cron.schedule(
  'garage-daily-push',
  '30 3 * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'garage_cron_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'garage_cron_secret')
      ),
      body := '{"cursor": null}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);
