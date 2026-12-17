-- Additive production master switch. Existing provider policy, quotas and RLS unchanged.
alter table welmity_admin.amity_policy
  add column public_enabled boolean not null default false,
  add column public_revision integer not null default 0 check (public_revision >= 0);
-- The existing singleton row and restricted runtime select/update grants apply.
-- Public/anon/authenticated/service_role access remains revoked.
