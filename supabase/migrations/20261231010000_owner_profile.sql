-- M03.5.7. WELMITY gokdkwtgudroxvkmibmn only.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
do $$ begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>189
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261230120000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '397da2d5286a382326b3f7abf97eac20'
 then raise exception 'Provider baseline mismatch'; end if;
 if not exists(select from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.email='admin@varadanexus.com' and u.active and not u.qa_account and r.is_owner)
 then raise exception 'Protected account unavailable'; end if;
end $$;

-- Profile labels have no role, membership, routing, authentication or recovery authority.
create table welmity_admin.owner_profile_revisions(
 owner_id uuid not null references welmity_admin.users(id),
 revision integer not null check(revision>0),
 recorded_at timestamptz not null default clock_timestamp(),
 previous_display text not null, display_name text not null, full_name text not null,
 designation text not null,department text not null, business_mobile text not null,
 work_email text not null,office_phone text not null,
 portrait uuid,portrait_sha text,changed_fields text[] not null,
 primary key(owner_id,revision),check((portrait is null)=(portrait_sha is null))
);
alter table welmity_admin.owner_profile_revisions enable row level security;
revoke all on welmity_admin.owner_profile_revisions from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Direct runtime updates must never substitute for the session-bound procedure.
create function welmity_admin.guard_owner_labels() returns trigger language plpgsql
set search_path=pg_catalog,pg_temp as $$
begin
 if (new.display_name,new.username) is distinct from (old.display_name,old.username)
 and exists(select from welmity_admin.roles where id=old.role_id and is_owner)
 and (current_user<>'postgres' or welmity_admin.site_actor() is distinct from old.id
   or current_setting('welmity.owner_edit',true) is distinct from old.id::text)
 then raise insufficient_privilege; end if;
 return new;
end $$;
revoke all on function welmity_admin.guard_owner_labels() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger guard_owner_labels before update of display_name,username on welmity_admin.users
 for each row execute function welmity_admin.guard_owner_labels();

create function welmity_admin.owner_profile_v1(p jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 u welmity_admin.users%rowtype; old_card welmity_admin.owner_profile_revisions%rowtype;
 card jsonb; field text; diff text[]; photo uuid; digest text; fresh boolean;
begin
 select a.* into u from welmity_admin.users a join welmity_admin.roles r on r.id=a.role_id
 where a.id=welmity_admin.site_actor() and a.email='admin@varadanexus.com'
 and r.is_owner and a.active and not a.must_change_password and not a.qa_account;
 if not found then raise insufficient_privilege; end if;
 if p is not null then
  perform pg_advisory_xact_lock(784392635);
  perform 1 from welmity_admin.users a join welmity_admin.roles r on r.id=a.role_id
   where a.id=u.id and a.email=u.email and a.active and not a.qa_account and not a.must_change_password and r.is_owner
   for update of a for share of r;
  if not found then raise insufficient_privilege; end if;
  select * into strict u from welmity_admin.users where id=u.id;
 end if;
 select s.created_at>=clock_timestamp()-interval '10 minutes' into fresh
 from welmity_admin.sessions s where s.user_id=u.id and s.token_hash=current_setting('welmity.register_session',true)
 and s.expires_at>clock_timestamp();
 if not found then raise insufficient_privilege; end if;
 select * into old_card from welmity_admin.owner_profile_revisions where owner_id=u.id order by revision desc limit 1;
 card:=jsonb_build_object('revision',coalesce(old_card.revision,0),'display_name',u.display_name,'username',coalesce(u.username,''),
   'full_name',coalesce(old_card.full_name,''),'designation',coalesce(old_card.designation,''),'department',coalesce(old_card.department,''),
   'business_mobile',coalesce(old_card.business_mobile,''),'work_email',coalesce(old_card.work_email,''),'office_phone',coalesce(old_card.office_phone,''),
   'portrait',coalesce(old_card.portrait::text,''));
 if p is null then
  return card||jsonb_build_object('email',u.email,'fresh',fresh,'portrait_sha',old_card.portrait_sha);
 end if;
 if jsonb_typeof(p)<>'object' or p->'revision' is distinct from card->'revision' then raise serialization_failure; end if;
 if (p-array(select jsonb_object_keys(card)))<>'{}'::jsonb then raise insufficient_privilege; end if;
 foreach field in array array['display_name','username','full_name','designation','department','business_mobile','work_email','office_phone','portrait'] loop
  if jsonb_typeof(p->field) is distinct from 'string' or btrim(p->>field)<>p->>field or (p->>field)~'[[:cntrl:]]'
   or length(p->>field)>(case field when 'full_name' then 150 when 'work_email' then 254 else 100 end)
  then raise exception 'Invalid profile field'; end if;
 end loop;
 if length(p->>'display_name')<2 or length(p->>'full_name')<2
  or (p->>'username')!~'^([a-z][a-z0-9._-]{2,39})?$'
  or (p->>'business_mobile')!~'^([+][1-9][0-9]{7,14})?$'
  or (p->>'office_phone')!~'^([+][1-9][0-9]{7,14})?$'
  or (p->>'work_email')!~'^([^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+)?$'
 then raise exception 'Invalid profile'; end if;
 select array_agg(k order by k) into diff from jsonb_object_keys(card) k where p->k is distinct from card->k;
 if diff is null then return card; end if;
 perform 1 from welmity_admin.sessions s where s.user_id=u.id and s.token_hash=current_setting('welmity.register_session',true)
 and s.expires_at>clock_timestamp() for share;
 if not found then raise insufficient_privilege; end if;
 if diff && array['username','business_mobile'] and fresh is not true then raise exception 'Sign in again' using errcode='P0557'; end if;
 photo:=nullif(p->>'portrait','')::uuid;
 if photo is not distinct from old_card.portrait then digest:=old_card.portrait_sha;
 elsif photo is not null then
  select sha256 into digest from welmity_admin.drive_document_registry
   where id=photo and created_by=u.id and status='ready' and mime='image/jpeg'
    and size_bytes between 1 and 262144 and name ~ '^Owner-portrait-[a-f0-9-]{36}[.]jpg$'
    and folder_id='1C64Ek6XFSlVr1RHcYsQH1iiz4I1VnP_5' and subfolder_id is null for share;
  if not found then raise exception 'Portrait unavailable'; end if;
 end if;
 if diff && array['display_name','username'] then
  perform set_config('welmity.owner_edit',u.id::text,true);
  update welmity_admin.users set display_name=p->>'display_name',username=nullif(p->>'username','') where id=u.id;
  perform set_config('welmity.owner_edit','',true);
 end if;
 insert into welmity_admin.owner_profile_revisions(owner_id,revision,previous_display,display_name,full_name,designation,department,business_mobile,work_email,office_phone,portrait,portrait_sha,changed_fields)
 values(u.id,coalesce(old_card.revision,0)+1,u.display_name,p->>'display_name',p->>'full_name',p->>'designation',p->>'department',p->>'business_mobile',p->>'work_email',p->>'office_phone',photo,digest,diff);
 insert into welmity_admin.audit(actor_id,module,action,target) values(u.id,'users','owner_profile_updated',u.id::text);
 return p||jsonb_build_object('revision',coalesce(old_card.revision,0)+1);
end $$;
revoke all on function welmity_admin.owner_profile_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.owner_profile_v1(jsonb) to welmity_admin_runtime;

-- Use only the designation already in force when an authorized hospital event occurred.
create or replace function welmity_admin.site_event_title(person uuid, moment timestamptz)
returns text language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 with viewer as (
  select u.id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id=welmity_admin.site_actor() and (r.is_owner or
    (welmity_admin.employee_rights_v1(u.id,r.permissions) @> array['org_memberships.read','org_positions.read','org_designations.read']
     and to_regclass('welmity_admin.employee_projection_policy') is null))
 ), event_day as (select (moment at time zone welmity_admin.site_clock())::date as day)
 select coalesce(
  (select nullif(o.designation,'') from welmity_admin.owner_profile_revisions o
   where o.owner_id=person and o.recorded_at<=moment order by o.revision desc limit 1),
  (select case when count(*)=1 then min(d.title::text) end
 from welmity_admin.org_memberships m
 join welmity_admin.org_positions p on p.org_id=m.org_id and p.id=m.position_id
 join welmity_admin.org_designations d on d.org_id=p.org_id and d.id=p.designation_id
 cross join event_day e
 where m.user_id=person and m.is_primary
 and m.period @> e.day and p.period @> e.day and d.period @> e.day))
 where exists(select from viewer)
 and (exists(select from welmity_admin.audit where actor_id=person and created_at=moment and module='hospitals')
  or exists(select from welmity_network.journal where actor=person and recorded_at=moment and relation_name in ('hospital_master','hospital_credentials','identity_state','site_detail')))
$$;
commit;
