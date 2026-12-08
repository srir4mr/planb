-- Run ONCE on 2027-02-01 (planb-prod), immediately BEFORE flipping paywall_enabled.
-- Grants Pro until 2027-07-01 to every account created before launch-month end. Never downgrades a paid user.
begin;

insert into entitlements (user_id, tier, source, expires_at, updated_at)
select u.id, 'pro', 'beta', '2027-07-01T00:00:00+05:30', now()
  from auth.users u
 where u.created_at < '2027-02-01T00:00:00+05:30'
on conflict (user_id) do update
   set tier = 'pro', source = 'beta', expires_at = excluded.expires_at, updated_at = now()
 where entitlements.source <> 'razorpay' and entitlements.tier = 'free';

update app_config set value = 'true' where key = 'paywall_enabled';

commit;
