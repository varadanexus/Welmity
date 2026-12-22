-- No seeded policy. Each case binds once; later versions never shorten its term.
create table welmity_admin.case_policy(
 version integer primary key check(version>0),
 effective date not null unique,
 review_days integer not null check(review_days between 1 and 365),
 closed_days integer not null check(closed_days between 1 and 3650),
 actor uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default now()
);
alter table welmity_admin.case_policy enable row level security;
revoke all on welmity_admin.case_policy from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert on welmity_admin.case_policy to welmity_admin_runtime;
create policy case_policy_owner on welmity_admin.case_policy to welmity_admin_runtime
 using(exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password and r.is_owner))
 with check(actor::text=current_setting('welmity.lead_owner',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=actor and u.active and not u.must_change_password and r.is_owner));

alter table welmity_admin.patient_coordination_cases
 add column policy_version int references welmity_admin.case_policy(version),
 add column consent_at timestamptz,
 add column consent_by uuid references welmity_admin.users(id),
 add column review_at timestamptz,
 add column remove_at timestamptz,
 add constraint case_retention_state check(policy_version is null or (consent_at is not null and consent_by is not null and
 ((closed_at is null and review_at is not null and remove_at is null) or (closed_at is not null and remove_at is not null and review_at is null))));
create index case_review_queue on welmity_admin.patient_coordination_cases(review_at) where closed_at is null;
create index case_removal_queue on welmity_admin.patient_coordination_cases(remove_at) where remove_at is not null;
grant update(policy_version,review_at) on welmity_admin.patient_coordination_cases to welmity_admin_runtime;
-- An active owner may coordinate a case created by another owner.
create policy case_owner_update on welmity_admin.patient_coordination_cases for update to welmity_admin_runtime
 using(exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password and r.is_owner));
create function welmity_admin.case_dates() returns trigger language plpgsql set search_path=pg_catalog as $$
declare p welmity_admin.case_policy%rowtype;
begin
 if tg_op='UPDATE' and old.policy_version is not null and (new.policy_version is distinct from old.policy_version or old.closed_at is not null) then raise exception 'Case policy and closure are final'; end if;
 select * into strict p from welmity_admin.case_policy where version=new.policy_version and effective<=(now() at time zone 'UTC')::date;
 if tg_op='INSERT' or old.policy_version is null then
  if p.version<>(select max(version) from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date) then raise exception 'Policy changed'; end if;
  new.consent_at:=now();new.consent_by:=current_setting('welmity.lead_owner')::uuid;
  new.review_at:=now()+p.review_days*interval '24 hours';
 elsif new.review_at is distinct from old.review_at then new.review_at:=now()+p.review_days*interval '24 hours';end if;
 if new.closed_at is not null then
  if tg_op='INSERT' or old.closed_at is null then new.closed_at:=now();end if;
  new.remove_at:=new.closed_at+p.closed_days*interval '24 hours';new.review_at:=null;
 end if;
 return new;
end $$;
create trigger case_dates before insert or update on welmity_admin.patient_coordination_cases for each row execute function welmity_admin.case_dates();
-- Make early closures eligible for the existing indexed cleanup, without
-- extending the legacy contact/AMITY access window for longer cases.
create function welmity_admin.case_early_expiry() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 update welmity_admin.amity_live_enquiries set expires_at=new.remove_at where reference=new.enquiry and expires_at>new.remove_at;
 return new;
end $$;
revoke all on function welmity_admin.case_early_expiry() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger case_early_expiry after insert or update on welmity_admin.patient_coordination_cases for each row when(new.remove_at is not null) execute function welmity_admin.case_early_expiry();

-- Existing cleanup runs without owner context. Protect the parent even there.
-- Never copy contact information. Strip expanded preferences and historical lead
-- notes at ordinary expiry, retaining only coordination identity and consent.
create function welmity_admin.protect_case() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare c welmity_admin.patient_coordination_cases%rowtype;
begin
 select * into c from welmity_admin.patient_coordination_cases where enquiry=old.reference for update;
 if not found then return old;end if;
 if c.remove_at<=now() then
  insert into welmity_admin.audit(actor_id,module,action,target) values(c.consent_by,'leads','case_term_elapsed',c.id::text);
  return old;
 end if;
 if old.expires_at<=now() and old.website_details is not null and not(old.website_details ? 'minimized') then
  update welmity_admin.amity_live_enquiries set website_details=jsonb_build_object('service',old.website_details->>'service','category',old.website_details->>'category','department',old.website_details->>'department','page','','preferences','{}'::jsonb,'consentVersion',old.consent_version,'minimized',true),revision=revision+1 where reference=old.reference;
  delete from welmity_admin.lead_activity where enquiry=old.reference and created_at<=old.expires_at and action='note';
 end if;
 return null;
end $$;
revoke all on function welmity_admin.protect_case() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger protect_case before delete on welmity_admin.amity_live_enquiries for each row execute function welmity_admin.protect_case();