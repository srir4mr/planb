# Plan B Garage: go-live checklist (owner tasks)

Everything below needs your accounts. Code is ready; nothing here requires a developer.
Target: live on **2027-01-01**. Paywall stays off until **2027-02-01**.

## 1. Supabase (≈30 min, free plan)
1. Create two projects, region **Mumbai (ap-south-1)**: `planb-dev` and `planb-prod`.
2. In each: SQL editor → run `supabase/migrations/0001_init.sql`, then `supabase/seed/catalog.sql`.
3. Auth → Providers → **Google**: enable, paste a Google OAuth client ID/secret
   (Google Cloud Console → Credentials → OAuth client, type Web; authorised redirect URI = the one Supabase shows).
4. Auth → URL configuration: Site URL `https://planbclub.in`; add redirect URLs
   `https://planbclub.in/garage/auth/callback` and `http://localhost:3000/garage/auth/callback` (dev).
5. prod only: Database → Extensions: enable `pg_cron` and `pg_net`. In the SQL editor:
   ```sql
   select vault.create_secret('https://planbclub.in/api/garage/cron/daily', 'garage_cron_url');
   select vault.create_secret('<CRON_SECRET from step 3>', 'garage_cron_secret');
   ```
   then run `supabase/migrations/0002_cron.sql`.

## 2. Keys to generate
- VAPID: `npx web-push generate-vapid-keys`
- CRON_SECRET: `openssl rand -hex 32`

## 3. Vercel env vars (project `planb`)
Preview → planb-dev values, Production → planb-prod values.

| Variable | Where from |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | same page (secret, server only) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | step 2 |
| `VAPID_SUBJECT` | `mailto:<your email>` |
| `CRON_SECRET` | step 2 (same value as the Vault secret) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay → Settings → API keys (test keys on Preview) |
| `RAZORPAY_WEBHOOK_SECRET` | the secret you type when creating the webhook (step 4) |
| `RAZORPAY_PLAN_PRO_MONTHLY`, `RAZORPAY_PLAN_PRO_YEARLY` | plan IDs from step 4 |

## 4. Razorpay (can wait until late January; paywall is off until 2027-02-01)
1. Subscriptions → Plans: create **Pro Monthly ₹99 / 1 month** and **Pro Yearly ₹999 / 1 year**. Copy the `plan_...` IDs.
2. Settings → Webhooks: URL `https://planbclub.in/api/garage/billing/webhook`, events
   `subscription.activated`, `subscription.charged`, `subscription.cancelled`, `subscription.completed`, `subscription.halted`.
3. Fleet customers: send a Payment Link monthly (₹79 × bikes), then in Supabase SQL:
   `insert into entitlements (user_id, tier, source, expires_at) values ('<uid>','fleet','manual','<date>') on conflict (user_id) do update set tier='fleet', source='manual', expires_at=excluded.expires_at, updated_at=now();`

## 5. Vercel launch blockers (from SPEC §0)
1. Attach `planbclub.in` to the project (PWA install, push and Google sign-in all need the real domain).
2. Set the production branch to `main` and merge this PR there.
3. `*.vercel.app` URLs are behind Deployment Protection, so test with the custom domain or a protection bypass.

## 6. Content you own
- **Catalogue (by 2026-12-20):** add your 15 models to `lib/garage/catalog/models.json` with a real `source_ref`
  (owner's manual page). Replace the SAMPLE Panigale V4 numbers too: they are placeholders, not Ducati's schedule.
  Run `npm run catalog:check` (validates against the site's bike list) and `npm run catalog:seed`, then run
  `supabase/seed/catalog.sql` in both projects. Bump `catalog_version` each release so phones pick up changes.
- **Tamil strings:** `lib/garage/i18n/ta.ts` and the Tamil privacy notice are a machine-assisted draft. Get a native speaker to proof them.
- **Privacy notice:** `lib/garage/i18n/privacy.ts` is a DPDP-aligned draft naming `ride@planbclub.in` as grievance contact. Have counsel review.

## 7. 2027-02-01 (paywall on)
Run `supabase/scripts/2027-02-01_beta_entitlements.sql` in planb-prod. It grants every launch-month user Pro until
2027-07-01 and flips `paywall_enabled` to true in one transaction.

## Smoke test after deploy
1. Open `https://planbclub.in/garage` on Android Chrome → onboarding → Google sign-in → add a bike.
2. Log a service, check the item returns to OK, airplane mode, reopen: app still loads with data.
3. Enable reminders. Trigger the job once by hand:
   `curl -X POST https://planbclub.in/api/garage/cron/daily -H "Authorization: Bearer $CRON_SECRET" -H 'Content-Type: application/json' -d '{"cursor":null}'`
