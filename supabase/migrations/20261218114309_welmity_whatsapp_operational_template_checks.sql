-- 2.8.4K: metadata-only checks. Never modify the hard false operational flags
-- or provider_verified on the mapping table. No sends, provider credentials, or message bodies.
create table welmity_admin.whatsapp_operational_template_checks (
 id uuid primary key default gen_random_uuid(),
 purpose text not null references welmity_admin.whatsapp_operational_templates(purpose),
 mapping_revision integer not null check(mapping_revision>=0),
 policy_revision integer not null check(policy_revision>=0),
 configuration_binding text not null check(configuration_binding ~ '^[0-9a-f]{64}$'),
 actor_id uuid not null references welmity_admin.users(id),
 started_at timestamptz not null default now(),
 completed_at timestamptz,
 outcome text check(outcome in ('approved','received','pending','rejected','paused','disabled','not_submitted','unknown','unauthorized','not_found','rate_limited','provider_error','unavailable','invalid_response','account_mismatch','template_mismatch','invalidated')),
 category text check(category in ('utility','authentication','marketing','unknown')),
 content_kind text check(content_kind in ('text','other','unknown')),
 check((completed_at is null and outcome is null and category is null and content_kind is null) or (completed_at is not null and completed_at>=started_at and outcome is not null and category is not null and content_kind is not null))
);
create index whatsapp_operational_template_checks_latest on welmity_admin.whatsapp_operational_template_checks(purpose,started_at desc,id desc);
alter table welmity_admin.whatsapp_operational_template_checks enable row level security;
revoke all on welmity_admin.whatsapp_operational_template_checks from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_operational_template_checks to welmity_admin_runtime;
grant insert(purpose,mapping_revision,policy_revision,configuration_binding,actor_id) on welmity_admin.whatsapp_operational_template_checks to welmity_admin_runtime;
grant update(outcome,category,content_kind,completed_at) on welmity_admin.whatsapp_operational_template_checks to welmity_admin_runtime;
create policy whatsapp_operational_checks_read on welmity_admin.whatsapp_operational_template_checks for select to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_operational_checks_insert on welmity_admin.whatsapp_operational_template_checks for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and actor_id::text=current_setting('welmity.whatsapp_actor',true) and completed_at is null
 and exists(select 1 from welmity_admin.whatsapp_operations_control p where p.singleton and p.mode='preparation' and p.revision=policy_revision and not p.live_enabled and not p.incoming_enabled and not p.real_contacts_enabled)
 and exists(select 1 from welmity_admin.whatsapp_operational_templates t where t.purpose=whatsapp_operational_template_checks.purpose and t.revision=mapping_revision and t.content_sid is not null and not t.provider_verified)
);
create policy whatsapp_operational_checks_complete on welmity_admin.whatsapp_operational_template_checks for update to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and actor_id::text=current_setting('welmity.whatsapp_actor',true) and completed_at is null
) with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and actor_id::text=current_setting('welmity.whatsapp_actor',true) and completed_at is not null
);
create function welmity_admin.whatsapp_operational_check_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  -- All checks reserve quota before any provider request; serialize even direct runtime inserts.
  perform pg_advisory_xact_lock(784392613);
  if (select count(*) from welmity_admin.whatsapp_operational_template_checks where started_at>=now()-interval '24 hours')>=8 or exists(select 1 from welmity_admin.whatsapp_operational_template_checks where started_at>=now()-interval '60 seconds') then
   raise exception 'Operational metadata check quota reached';
  end if;
  return new;
 end if;
 if old.completed_at is not null or new.completed_at is null or new.outcome is null then raise exception 'Metadata evidence may be completed exactly once'; end if;
 if new.outcome<>'invalidated' and (
  old.started_at<now()-interval '60 seconds' or
  not exists(select 1 from welmity_admin.whatsapp_operations_control p where p.singleton and p.mode='preparation' and p.revision=old.policy_revision and not p.live_enabled and not p.incoming_enabled and not p.real_contacts_enabled) or
  not exists(select 1 from welmity_admin.whatsapp_operational_templates t where t.purpose=old.purpose and t.revision=old.mapping_revision and t.content_sid is not null and not t.provider_verified)
 ) then raise exception 'Operational metadata reservation invalidated'; end if;
 new.completed_at=now();
 return new;
end;
$$;
revoke all on function welmity_admin.whatsapp_operational_check_guard() from public,anon,authenticated,service_role;
create trigger whatsapp_operational_check_guard before insert or update on welmity_admin.whatsapp_operational_template_checks for each row execute function welmity_admin.whatsapp_operational_check_guard();
