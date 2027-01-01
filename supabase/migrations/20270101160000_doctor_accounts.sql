begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='15s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 perform pg_advisory_xact_lock(784392614);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>216 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101143000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '4097b472c18b93525feeefc2c2e360df'
 or not exists(select from welmity_network.identity_state where id='73dcf040-3ec6-472b-8374-d9c40c352cfd' and provenance='synthetic' and portal='disabled')
 then raise exception 'Unexpected provisioning target';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;
alter table partner_private.login drop constraint login_audience_check,drop constraint login_check,
 add constraint login_audience_check check(audience in ('applicant','representative','professional')),
 add constraint login_check check((audience='applicant' and secret is null) or (audience in ('representative','professional') and secret is not null and secret ~ '^[a-f0-9]{64}$'));
create table partner_private.doctor_invite(
 person uuid primary key references partner_private.login, identity_id uuid unique not null references welmity_network.identity_state,
 mobile text unique not null check(mobile ~ '^\+[1-9][0-9]{7,14}$'), sent timestamptz not null default clock_timestamp(),
 deadline timestamptz not null, withdrawn timestamptz, delivery text not null default 'unconfirmed' check(delivery in ('accepted','unconfirmed'))
);
alter table partner_private.doctor_invite enable row level security;
revoke all on partner_private.doctor_invite from public,anon,authenticated,service_role,welmity_admin_runtime;
create index doctor_events_by_person on partner_private.event_log(actor_id,at_time desc);
create function partner_private.contact_for(dr text) returns table(addr text,phone text) language sql stable set search_path=pg_catalog,pg_temp as $$
 select lower(trim(t.profile->>'email')),regexp_replace(regexp_replace(trim(t.profile->>'phone'),'[ ().-]','','g'),'^00','+')
 from welmity_admin.doctor_intake t join welmity_admin.doctor_master d on d.slug=t.doctor
 where t.doctor=dr and t.version<=d.version order by t.version desc limit 1
$$;
create function partner_private.site_current(site_key text) returns boolean language sql stable set search_path=pg_catalog,pg_temp as $$
 select welmity_network.site_ready(site_key) and exists(select from welmity_admin.hospital_partnerships h
 join welmity_network.identity_state i on i.hospital=h.hospital_slug where h.hospital_slug=site_key and h.stage='Active'
 and i.partnership not in ('suspended','ended','none') and i.portal not in ('suspended','revoked')
 and (h.starts is null or h.starts<=current_date) and (h.expires is null or h.expires>=current_date))
$$;
-- The external gateway admits an activated identity even when practice is restricted.
create function partner_private.doctor_login(uid uuid) returns boolean language sql stable set search_path=pg_catalog,pg_temp as $$
 select exists(select from partner_private.doctor_invite v join partner_private.login l using(person)
 join partner_private.doctor_access x on x.person=v.person and x.subject=v.person and x.member is null
 join welmity_network.principal p on p.id=v.person and p.realm='doctor' and p.kind='professional' and p.status='active'
 join welmity_network.identity_state i on i.id=v.identity_id and i.doctor=p.doctor
 join lateral partner_private.contact_for(p.doctor) t on t.addr=l.email and t.phone=v.mobile
 left join partner_private.credential c on c.person=v.person
 where v.person=uid and l.audience='professional' and l.test_site is null and i.provenance='genuine' and i.portal='enabled'
 and x.revoked_at is null and x.until_at>clock_timestamp() and v.withdrawn is null and
 ((c.person is null and v.deadline>clock_timestamp() and i.registration='registered') or (c.verified is not null and c.mobile=v.mobile)))
$$;
-- Reject later cross-realm contact collisions too. Existing partner/applicant pairs remain valid.
create function partner_private.doctor_collision() returns trigger language plpgsql security definer set search_path=pg_catalog,partner_private,pg_temp as $$
begin
 if tg_table_name='login' then
  if exists(select from login l where lower(l.email)=lower(new.email) and l.person<>new.person and 'professional' in (new.audience,l.audience)) then raise exception 'Contact unavailable';end if;
 elsif new.verified is not null and exists(select from doctor_invite v where v.mobile=new.mobile and v.person<>new.person) then raise exception 'Contact unavailable';end if;
 return new;
end $$;
create trigger doctor_email before insert or update of email,audience on partner_private.login for each row execute function partner_private.doctor_collision();
create trigger doctor_phone before insert or update of mobile,verified on partner_private.credential for each row execute function partner_private.doctor_collision();
revoke all on function partner_private.contact_for(text),partner_private.site_current(text),partner_private.doctor_login(uuid),partner_private.doctor_collision() from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Only the two existing authentication functions use this union. Never broaden grants_live.
create view partner_private.auth_subjects as select principal from partner_private.grants_live union all
 select person from partner_private.doctor_invite where partner_private.doctor_login(person);
revoke all on partner_private.auth_subjects from public,anon,authenticated,service_role,welmity_admin_runtime;
create function partner_private.auth_audience(payload jsonb) returns text language sql stable set search_path=pg_catalog,partner_private,pg_temp as $$
 select case when exists(select from challenge h where h.audience='professional' and
 (h.ticket=payload->>'ticket' or h.permit=payload->>'permit' or h.permit=payload->>'activation')) or
 exists(select from login l left join credential c using(person) where l.audience='professional' and
 (l.email=payload->>'email' or (c.verified is not null and c.mobile=payload->>'mobile'))) then 'professional' else 'representative' end
$$;
revoke all on function partner_private.auth_audience(jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
-- Preserve installed rate limits, proof checks, OTP budgets, locks and ACLs. Abort on drift.
do $migration$
declare f text; src text; sig regprocedure;
begin
 foreach sig in array array['partner_private.external_auth(text,jsonb)'::regprocedure,'welmity_admin.external_auth(text,jsonb)'::regprocedure] loop
  select prosrc,pg_get_functiondef(oid) into src,f from pg_proc where oid=sig;
  if md5(src)<>(case when sig='partner_private.external_auth(text,jsonb)'::regprocedure then '2ab1b98a182568c07281b7bf8985f050' else 'e0fdd5b05829c0f8b92ec1dd1cf5b8c4' end) then raise exception 'Authentication drift';end if;
  f:=replace(replace(f,'''representative''','audience_key'),'from grants_live','from partner_private.auth_subjects');
  f:=replace(f,'declare ','declare audience_key text; ');
  f:=replace(f,'perform pg_advisory_xact_lock(784392614);',$patch$perform pg_advisory_xact_lock(784392614);
   audience_key:=partner_private.auth_audience(b);$patch$);
  if sig='welmity_admin.external_auth(text,jsonb)'::regprocedure then
   -- Mobile changes and partner reauthentication are not doctor provisioning operations.
   f:=replace(f,'and exists(select from partner_private.auth_subjects where principal=l.person);','and exists(select from grants_live where principal=l.person);');
   if strpos(f,'from grants_live where principal=l.person')=0 then raise exception 'Partner reauthentication mismatch';end if;
   f:=replace(f,'if op=''waIssue'' then',$patch$if audience_key='professional' and op='waIssue' and task='activate' and not exists(
    select from challenge h join login l using(email,audience) join doctor_invite v using(person)
    where h.permit=b->>'activation' and h.audience='professional' and v.mobile=dest) then return 'false';end if;
   if op='waIssue' then$patch$);
   f:=replace(f,'if op=''finish'' then',$patch$if op='finish' and audience_key='professional' and exists(select from challenge h where h.permit=b->>'permit' and h.purpose='activate' and not h.wa_proven) then return 'false';end if;
   if op='finish' then$patch$);
   f:=replace(f,'if not found then return partner_private.external_auth(op,b);end if;', $patch$if not found then
    result:=partner_private.external_auth(op,b);
    if op='verify' and result->>'next'='activate' and audience_key='professional' then return result||'{"mobileRequired":true}'::jsonb;end if;
    return result;end if;$patch$);
   if strpos(f,'mobileRequired')=0 or strpos(f,'v.mobile=dest')=0 or strpos(f,'not h.wa_proven')=0 then raise exception 'Activation patch mismatch';end if;
  else
   f:=replace(f,'if purpose_key=''applicant'' then',$patch$if purpose_key='applicant' then
    if audience_key='professional' then return 'false';end if;$patch$);
   f:=replace(f,'update login set secret=b->>''replacement'' where person=who;', $patch$if audience_key='professional' then
    if not ch.wa_proven or not exists(select from doctor_invite v where v.person=who and v.mobile=ch.wa_number and ch.wa_person=who and v.mobile=b->>'mobile') then return 'false';end if;
    delete from challenge where email=ch.email and audience=audience_key;
    update partner_private.doctor_access set version=version+1 where subject=who;
   end if;
   update login set secret=b->>'replacement' where person=who;$patch$);
   if strpos(f,'not ch.wa_proven')=0 then raise exception 'Credential patch mismatch';end if;
  end if;
  if strpos(f,'audience_key:=')=0 or strpos(f,'auth_subjects')=0 then raise exception 'Audience patch mismatch';end if;
  execute f;
 end loop;
 select prosrc,pg_get_functiondef(oid) into src,f from pg_proc where oid='welmity_admin.doctor_portal(text,text,text)'::regprocedure;
 if md5(src)<>'772af3b149c500e343b55847d27b7f28' then raise exception 'Portal drift';end if;
 f:=replace(f,'and welmity_network.doctor_ready(access_row.doctor) then doctor_mode:=''professional'';', $patch$
  and partner_private.doctor_login((select person from partner_private.browser where token=key_hash))
  and exists(select from partner_private.browser b join partner_private.credential c on c.person=b.person where b.token=key_hash and c.verified is not null) then
   doctor_mode:=case when welmity_network.doctor_ready(access_row.doctor) then 'professional' else 'restricted' end;$patch$);
 f:=replace(f,'if doctor_mode<>''applicant'' then','if doctor_mode in (''test'',''professional'') then');
 f:=replace(f,'welmity_network.site_ready(site.hospital)','partner_private.site_current(site.hospital)');
 f:=replace(f,'expiry:=least(', $patch$if doctor_mode='professional' and jsonb_array_length(scopes)=0 then doctor_mode:='restricted';end if;
 if doctor_mode='restricted' then pages:=array['dashboard','account'];end if;
 expiry:=least($patch$);
 if strpos(f,'partner_private.doctor_login')=0 or strpos(f,'site_current')=0 or strpos(f,'jsonb_array_length(scopes)')=0 then raise exception 'Portal patch mismatch';end if;
 execute f;
 select pg_get_functiondef(oid) into f from pg_proc where oid='welmity_admin.partner_portal(text,text,jsonb)'::regprocedure;
 f:=replace(f,'result:=welmity_admin.partner_portal_204(op,token_hash,b);',$patch$
 if exists(select from partner_private.browser s join partner_private.login l using(person) where s.token=token_hash and l.audience='professional') then
  if op='logout' then
   delete from partner_private.browser where token=token_hash returning person into who;
   if found then insert into partner_private.event_log(actor_id,staff,operation) values(who,false,'Signed out');end if;
  end if;
  return null;
 end if;
 result:=welmity_admin.partner_portal_204(op,token_hash,b);$patch$);
 if strpos(f,'Signed out')=0 then raise exception 'Partner gate mismatch';end if;
 execute f;
end $migration$;

create view partner_private.doctor_roster as
 select i.id,d.slug,d.name,d.version as master,i.revision as network,i.registration,i.portal,
 'WLM-DR-'||lpad(d.doctor_number::text,greatest(6,length(d.doctor_number::text)),'0') as reference,
 case when i.verification_hold then 'Hold' when d.verified_at is not null and d.verified_version=d.version and d.onboarding='approved' then 'Verified' else 'Not current' end verification,
 v.person,v.deadline,v.delivery,v.mobile,l.email,c.activated,c.verified,x.version,
 concat_ws(':',d.version,i.revision,coalesce(x.version,0)) as stamp,
 case when v.person is null then 'Unprovisioned' when p.status='revoked' then 'Deactivated' when p.status='suspended' then 'Suspended'
 when c.activated is not null then 'Active' when v.withdrawn is not null then 'Revoked' when v.deadline<=clock_timestamp() then 'Expired' else 'Invited' end as status
 from welmity_network.identity_state i join welmity_admin.doctor_master d on d.slug=i.doctor
 left join partner_private.doctor_invite v on v.identity_id=i.id left join partner_private.login l on l.person=v.person
 left join welmity_network.principal p on p.id=v.person left join partner_private.credential c on c.person=v.person
 left join partner_private.doctor_access x on x.subject=v.person
 where i.provenance='genuine' and d.doctor_number is not null and (i.registration='registered' or v.person is not null);
revoke all on partner_private.doctor_roster from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.doctor_accounts(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare staff_id uuid; r partner_private.doctor_roster; uid uuid; addr text; dest text; sites jsonb; activity jsonb; stats jsonb; items jsonb;
 needle text:=lower(left(trim(coalesce(b->>'q','')),80)); skip_rows int:=least(10000,greatest(0,(b->>'offset')::int));
 action_name text; issuing boolean:=op in ('invite','resend');
begin
 select u.id into staff_id from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles z on z.id=u.role_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp()
 and u.active and not u.qa_account and not u.must_change_password and z.is_owner for share of s,u,z;
 if staff_id is null then raise insufficient_privilege;end if;
 if op='list' then
  with base as materialized (select id,name,reference,status,verification,registration,email from partner_private.doctor_roster),
  totals as (select status,count(*) as n from base group by status),
  matches as (select id,name,reference,status,verification,registration from base where (coalesce(b->>'filter','')='' or status=b->>'filter')
   and (needle='' or strpos(lower(concat_ws(' ',name,reference,email)),needle)>0)),
  batch as (select * from matches order by name,id limit 12 offset skip_rows)
  select coalesce((select jsonb_object_agg(status,n) from totals),'{}'),jsonb_build_object('total',(select count(*) from matches),'rows',coalesce((select jsonb_agg(batch order by name,id) from batch),'[]')) into stats,items;
  return items||jsonb_build_object('counts',stats);
 end if;
 if op<>'detail' then
  perform pg_advisory_xact_lock(784392614);
  perform from welmity_network.identity_state i join welmity_admin.doctor_master d on d.slug=i.doctor
   where i.id=(b->>'id')::uuid and i.provenance='genuine' for update of i,d;
 end if;
 select * into r from partner_private.doctor_roster where id=(b->>'id')::uuid;
 if not found then return null;end if;
 uid:=r.person;
 select t.addr,t.phone into addr,dest from partner_private.contact_for(r.slug) t;
 if op='detail' then
  select coalesce(jsonb_agg(s),'[]') into sites from (
   select concat_ws(' · ',h.name,nullif(h.branch_name,'')) as name,a.status,
    coalesce(a.status='confirmed' and f.state='confirmed' and daterange(a.starts_on,a.expires_on,'[]') @> current_date and partner_private.site_current(a.hospital_slug),false) as eligible
   from welmity_admin.doctor_affiliations a join welmity_admin.hospital_master h on h.slug=a.hospital_slug
   left join welmity_network.affiliation_decision f on f.id=a.id and f.affiliation_version=a.version
   where a.doctor_slug=r.slug order by eligible desc,h.name,a.id limit 100) s;
  select coalesce(jsonb_agg(e),'[]') into activity from (select at_time,operation from partner_private.event_log where actor_id=uid order by at_time desc limit 40) e;
  return (to_jsonb(r)-'person'-'slug')||jsonb_build_object('email',coalesce(r.email,addr),'mobile',coalesce(r.mobile,dest),'sites',sites,'activity',activity,
   'matched',uid is null or (r.email=addr and r.mobile=dest) is true,'eligible',r.status='Active' and partner_private.doctor_login(uid) and welmity_network.doctor_ready(r.slug) and sites @> '[{"eligible":true}]');
 end if;
 if op='delivery' then
  update partner_private.doctor_invite v set delivery='accepted' where v.person=uid and v.withdrawn is null and exists(select from partner_private.login l where l.person=uid and l.secret=b->>'digest');
  if found then insert into partner_private.event_log(actor_id,staff,operation) values(uid,true,'Invitation accepted by provider');end if;
  return 'true';
 end if;
 if r.stamp is distinct from b->>'stamp' or (b->>'confirmed') is distinct from 'true' then return null;end if;
 if issuing then
  if r.registration<>'registered' or r.portal in ('revoked','suspended') or addr is null or dest is null or addr is distinct from b->>'email' or dest is distinct from b->>'mobile'
   or (op='invite' and uid is not null) or (op='resend' and r.status not in ('Invited','Revoked','Expired'))
   or exists(select from partner_private.login l where lower(l.email)=addr and l.person is distinct from uid)
   or exists(select from partner_private.credential c where c.mobile=dest and c.verified is not null and c.person is distinct from uid)
   or exists(select from partner_private.doctor_invite v where v.mobile=dest and v.person is distinct from uid)
   or exists(select from welmity_network.identity_state i cross join lateral partner_private.contact_for(i.doctor) t where i.doctor<>r.slug and (t.addr=addr or t.phone=dest))
   or exists(select from partner_private.doctor_invite v where v.person=uid and v.sent>now()-interval '90 seconds')
   or (select count(*) from partner_private.event_log where actor_id=uid and operation in ('invite','resend') and at_time>now()-interval '1 day')>=4 then return null;end if;
  if op='invite' then
   if exists(select from welmity_network.principal p where p.doctor=r.slug) then return null;end if;
   insert into welmity_network.principal(realm,kind,doctor,provisioned_by,status) values('doctor','professional',r.slug,staff_id,'active') returning id into uid;
   insert into partner_private.login(person,email,audience,secret,display) values(uid,addr,'professional',b->>'digest',r.name);
   insert into partner_private.doctor_access(subject,person,until_at) values(uid,uid,timestamptz '9999-12-31 00:00:00+00');
   insert into partner_private.doctor_invite(person,identity_id,mobile,deadline) values(uid,r.id,dest,clock_timestamp()+interval '24 hours');
   update welmity_network.identity_state set portal='enabled',revision=revision+1 where id=r.id and revision=r.network;
   if not found then raise serialization_failure;end if;
  else
   if addr<>r.email or dest<>r.mobile then return null;end if;
   update partner_private.login set secret=b->>'digest' where person=uid;
   update partner_private.doctor_invite set sent=clock_timestamp(),deadline=clock_timestamp()+interval '24 hours',withdrawn=null,delivery='unconfirmed' where person=uid;
  end if;
 elsif op='withdraw' and r.status='Invited' then
  update partner_private.doctor_invite set withdrawn=clock_timestamp() where person=uid;
 elsif (op='suspend' and r.status='Active') or (op='reinstate' and r.status='Suspended' and r.portal='enabled' and r.registration='registered') or (op='deactivate' and r.status in ('Suspended','Active','Invited','Expired','Revoked')) then
  update welmity_network.principal set status=case op when 'suspend' then 'suspended' when 'reinstate' then 'active' else 'revoked' end,revision=revision+1 where id=uid;
  if op='deactivate' then
   update partner_private.doctor_invite set withdrawn=clock_timestamp() where person=uid;
   update partner_private.doctor_access set revoked_at=clock_timestamp() where subject=uid;
   update welmity_network.identity_state set portal='revoked',revision=revision+1 where id=r.id;
  end if;
 elsif op='sessions' and r.status='Active' then null;
 else return null;end if;
 if op<>'invite' then
  update partner_private.doctor_access set version=version+1 where subject=uid;
  delete from partner_private.challenge where audience='professional' and email=r.email;
  delete from partner_private.browser where person=uid;
 end if;
 action_name:='doctor-account-'||op;
 insert into welmity_admin.audit(actor_id,module,action,target) values(staff_id,'doctors',action_name,uid::text);
 insert into partner_private.event_log(actor_id,staff,operation) values(uid,true,op);
 return jsonb_build_object('saved',true);
end $$;
revoke all on function welmity_admin.doctor_accounts(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.doctor_accounts(text,jsonb) to welmity_admin_runtime;
commit;