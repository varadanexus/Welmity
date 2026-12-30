-- M03.5.6. WELMITY gokdkwtgudroxvkmibmn only.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
do $$ begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>188
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261230110000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from 'da878bcc0b789e0d6cd42c7f64f266e6'
 then raise exception 'Provider baseline mismatch'; end if;
end $$;

-- No UPDATE, inferred correlation, or timestamp conversion of existing records.
alter table welmity_network.journal add column event_transaction xid8, add column hospital_action text;
alter table welmity_network.journal alter column event_transaction set default pg_current_xact_id();
alter table welmity_network.journal alter column hospital_action set default nullif(current_setting('welmity.hospital_action',true),'');

create function welmity_admin.site_clock() returns text
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select coalesce((select z.name from welmity_admin.org_profiles p
   join pg_timezone_names z on z.name=p.timezone
   where p.scope_key='WELMITY' and p.period @> current_date
     and welmity_admin.site_actor() is not null),'Asia/Kolkata')
$$;
revoke all on function welmity_admin.site_clock() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.site_clock() to welmity_admin_runtime;

-- Project only the primary designation covering the event's business date.
-- The API additionally applies page grants and the employee projection before calling.
create function welmity_admin.site_event_title(person uuid, moment timestamptz)
returns text language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 with viewer as (
  select u.id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id=welmity_admin.site_actor() and (r.is_owner or
    (welmity_admin.employee_rights_v1(u.id,r.permissions) @> array['org_memberships.read','org_positions.read','org_designations.read']
     and to_regclass('welmity_admin.employee_projection_policy') is null))
 ), event_day as (select (moment at time zone welmity_admin.site_clock())::date as day)
 select case when count(*)=1 then min(d.title::text) end
 from welmity_admin.org_memberships m
 join welmity_admin.org_positions p on p.org_id=m.org_id and p.id=m.position_id
 join welmity_admin.org_designations d on d.org_id=p.org_id and d.id=p.designation_id
 cross join event_day e
 where exists(select from viewer) and m.user_id=person and m.is_primary
 and m.period @> e.day and p.period @> e.day and d.period @> e.day
 and (exists(select from welmity_admin.audit where actor_id=person and created_at=moment and module='hospitals')
  or exists(select from welmity_network.journal where actor=person and recorded_at=moment and relation_name in ('hospital_master','hospital_credentials','identity_state','site_detail')))
$$;
revoke all on function welmity_admin.site_event_title(uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.site_event_title(uuid,timestamptz) to welmity_admin_runtime;

-- Flatten only known business fields. Exclude evidence, free-form decisions, references,
-- contacts, private notes, staff IDs, source leads, file mappings and commercial data.
create function welmity_network.history_fields(rel text,s jsonb) returns jsonb
language sql immutable strict set search_path=pg_catalog,pg_temp as $$
 select coalesce(jsonb_object_agg(field,val),'{}'::jsonb) from (
  select k field,v val from jsonb_each(s) t(k,v) where k=any(case rel
   when 'hospital_master' then array['name','city','state','address','branch_name','group_name','website','description','specialty_slugs','beds','icu_beds','facilities','onboarding','verified_version','published_version']
   when 'identity_state' then array['registration','country','jurisdiction','postal_code','currency','zone','provenance','partnership','verification_hold','portal','listing']
   when 'hospital_credentials' then array['kind','category','issuer','issued_on','valid_from','expires_on','reminder_days','status']
   when 'site_detail' then array['registration_source','hospital_type','requirements','required_credentials'] else '{}'::text[] end)
  union all
  select part||'.'||k,v from unnest(array['capacity','international']) part
   cross join lateral jsonb_each(case when jsonb_typeof(s->part)='object' then s->part else '{}'::jsonb end) t(k,v)
   where rel='site_detail' and k in ('beds_unavailable','icu_beds_unavailable','critical_care_beds','critical_care_beds_unavailable','operation_theatres','operation_theatres_unavailable','rooms','rooms_unavailable','diagnostics','equipment','technology','emergency_facilities','ambulance','pharmacy','supporting_facilities','accessibility','as_of','international_department','languages','interpreters','visa_invitations','airport_assistance','transportation','accommodation','international_payments','dietary_support','accessibility_support','other_services')
  union all
  select 'clinical.'||idx||'.'||k,v from jsonb_array_elements(case when jsonb_typeof(s->'clinical')='array' then s->'clinical' else '[]'::jsonb end) with ordinality a(item,idx)
   cross join lateral jsonb_each(case when jsonb_typeof(item)='object' then item else '{}'::jsonb end) t(k,v)
   where rel='site_detail' and k in ('department','specialty','subspecialties','centre_of_excellence','services','treatments','emergency','critical_care')
 ) fields
$$;
revoke all on function welmity_network.history_fields(text,jsonb) from public,anon,authenticated,service_role;

-- A separate bounded reader keeps the old projection intact during deployment.
create function welmity_admin.site_revisions(site_key text,credential uuid,skip_count int,take_count int)
returns table(revisions jsonb) language plpgsql stable security definer set search_path=pg_catalog,pg_temp as $$
declare viewer uuid:=welmity_admin.site_actor(); target uuid; root boolean; page text; rights text[]; lim jsonb; record_key text;
begin
 if viewer is null or skip_count is null or skip_count<0 or take_count is null or take_count not between 1 and 61 then raise insufficient_privilege; end if;
 if credential is null then
  page:='hospitals';record_key:=site_key;
  select id into strict target from welmity_network.identity_state where hospital=site_key;
 else
  page:='hospital-credentials';record_key:=credential::text;
  select id into strict target from welmity_admin.hospital_credentials where id=credential and hospital_slug=site_key;
 end if;
 select r.is_owner,case when r.is_owner then r.permissions else welmity_admin.employee_rights_v1(u.id,r.permissions) end into strict root,rights
 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=viewer;
 if not root then
  lim:=welmity_admin.ems_limits_v1(viewer,null)->page;
  if ((page||'.read')=any(rights) and (not 'pages.explicit'=any(rights) or ('page:hospitals/'||page||'.open')=any(rights))
   and (lim is null or (lim->>'active'='true' and (lim->>'ends' is null or (lim->>'ends')::timestamptz>statement_timestamp())
    and (lim->>'mode'='full' or (lim->>'mode'='assigned' and (lim->'resources') ? record_key))))) is not true then raise insufficient_privilege; end if;
 end if;
 return query
 with events as materialized (
  select j.relation_name,j.revision,j.actor,j.recorded_at,j.snapshot,j.hospital_action,coalesce(j.event_transaction::text,j.relation_name||'/'||j.revision) as grp
  from welmity_network.journal j where j.record_id=target and
   ((credential is null and j.relation_name in ('hospital_master','identity_state','site_detail')) or
    (credential is not null and j.relation_name='hospital_credentials'))
 ), windowed as (
  select grp,max(recorded_at) latest from events group by grp order by latest desc,grp desc limit take_count offset skip_count
 )
 select jsonb_agg(jsonb_build_object('relation_name',e.relation_name,'revision',e.revision,'recorded_at',e.recorded_at,
   'actor_id',e.actor,'operation',case when e.actor is not null and e.hospital_action in
     ('site_create','site_import','site_general','site_capacity','site_clinical','site_international','site_relationship','site_manager','site_endManager','site_endLink','site_contact','site_unlink','site_rules','site_classify','site_verify','site_submit','site_correct','site_hold','site_release','site_restore','site_suspend','credential_create','credential_edit','credential_review')
     then e.hospital_action end,'has_previous',prev.record_id is not null,
   'decision',case when e.relation_name='site_detail' and e.snapshot->>'decision' is distinct from prev.snapshot->>'decision'
     and split_part(e.snapshot->>'decision',':',1) in ('classify','correct','suspend','restore','verify','submit','hold','release')
     then split_part(e.snapshot->>'decision',':',1) end,
   'changes',delta.changes) order by e.recorded_at,e.relation_name,e.revision)
 from windowed w join events e using(grp)
 left join welmity_network.journal prev on prev.record_id=target and prev.relation_name=e.relation_name and prev.revision=e.revision-1
 cross join lateral (
  select coalesce(jsonb_agg(jsonb_build_object('key',k,'before',older.v,'after',curr.v,'had',older.v is not null,'has',curr.v is not null) order by k),'[]'::jsonb) changes
  from jsonb_each(welmity_network.history_fields(e.relation_name,prev.snapshot)) older(k,v)
  full join jsonb_each(welmity_network.history_fields(e.relation_name,e.snapshot)) curr(k,v) using(k)
  where older.v is distinct from curr.v and (prev.record_id is not null or curr.v not in ('null'::jsonb,'""'::jsonb,'[]'::jsonb))
 ) delta
 group by w.grp,w.latest order by w.latest desc,w.grp desc;
end $$;
revoke all on function welmity_admin.site_revisions(text,uuid,int,int) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.site_revisions(text,uuid,int,int) to welmity_admin_runtime;

commit;
