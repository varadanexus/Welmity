begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>203 or (select max(version) from supabase_migrations.schema_migrations)<>'20261231235900'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'aef0dbbb2d9707e69a0e43670cd440fd'
 or to_regclass('partner_private.otp_dispatch') is null or not exists(select from welmity_network.identity_state where id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' and hospital is not null and provenance='synthetic') then raise exception 'Unexpected Partner Connect baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;
alter table partner_private.login add column test_site uuid references welmity_network.identity_state(id),
 add constraint partner_test_site check(test_site is null or (audience='representative' and test_site='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab'));
-- The genuine gate remains independent. A classified principal cannot inherit organization or real site access.
create or replace view partner_private.grants_live as
 select m.principal,m.id,m.site,m.organization,e.rights,m.expires_at,o.name organization_name,h.name,h.branch_name
 from membership m join entitlement e on e.member=m.id join principal p on p.id=m.principal join login l on l.person=p.id
 left join organization o on o.id=m.organization left join identity_state i on i.hospital=m.site left join hospital_master h on h.slug=m.site
 where p.realm='partner' and p.kind='representative' and p.status='active' and m.status='active' and m.expires_at>clock_timestamp()
 and ((l.test_site is null and ((o.id is not null and o.retired_at is null) or (i.provenance='genuine' and i.registration='registered' and i.portal='enabled')))
 or (l.test_site=i.id and i.provenance='synthetic' and i.portal='disabled' and m.organization is null and e.rights=array['profile','propose']));

alter function welmity_admin.partner_portal(text,text,jsonb) rename to partner_portal_203;
revoke all on function welmity_admin.partner_portal_203(text,text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.partner_portal(op text,token_hash text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare result jsonb; page_key text:=case when op='resume' then 'dashboard' else b->>'page' end;
begin
 if not exists(select from browser s join login l on l.person=s.person where s.token=token_hash and l.test_site is not null)
 or op in ('logout','everywhere') then return welmity_admin.partner_portal_203(op,token_hash,b);end if;
 if page_key is null or page_key not in ('dashboard','profile','contact','account') or op not in ('read','resume','save','submit','settings')
 or (op in ('save','submit') and page_key not in ('profile','contact')) or (op='settings' and page_key<>'account') then raise exception 'Practice scope only';end if;
 result:=welmity_admin.partner_portal_203(op,token_hash,b);
 if result is null then return null;end if;
 -- Suppress even incidental staff, credential or affiliation data on the shared dashboard.
 return (result-'overview'-'credentials'-'agreements')||jsonb_build_object('test',true,'scope',(result->'scope')||'{"test":true}'::jsonb);
end $$;

alter function welmity_admin.partner_staff(text,jsonb) rename to partner_staff_203;
revoke all on function welmity_admin.partner_staff_203(text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.partner_staff(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare emp uuid; person_id uuid; member_id uuid; site_key text; result jsonb; addr text:=lower(trim(b->>'email')); note text:=trim(b->>'reason');
 needle text:=lower(left(trim(coalesce(b->>'q','')),100)); skip_rows int:=greatest(0,least(10000,coalesce((b->>'offset')::int,0)));
 test_id constant uuid:='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab';
begin
 select u.id into strict emp from sessions s join users u on u.id=s.user_id join roles r on r.id=u.role_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password and r.is_owner;
 if op='dashboard' then
  return jsonb_build_object('accounts',(select count(*) from login where audience='representative' and test_site is null),
   'activated',(select count(*) from credential c join login l on l.person=c.person where l.test_site is null),
   'tests',(select count(*) from login where test_site is not null),
   'live',(select count(distinct principal) from grants_live g join login l on l.person=g.principal where l.test_site is null),
   'access',(select jsonb_object_agg(state,n) from (select case when m.status='active' and m.expires_at<=now() then 'expired' else m.status end state,count(*) n from membership m join login l on l.person=m.principal where l.test_site is null group by 1)x),
   'applications',(select jsonb_object_agg(state,n) from (select state,count(*) n from latest where area='registration' group by state)x),
   'pending',(select count(*) from latest q join login l on l.person=q.author where state='Submitted' and l.test_site is null),
   'practicePending',(select count(*) from latest q join login l on l.person=q.author where state='Submitted' and l.test_site is not null),
   'events',(select jsonb_agg(x) from (select e.at_time,coalesce(u.display_name,l.email) actor,e.operation,e.scope,l.test_site is not null test from event_log e left join users u on e.staff and u.id=e.actor_id left join login l on not e.staff and l.person=e.actor_id order by at_time desc limit 12)x));
 elsif op='register' then
  return jsonb_build_object('register',(select jsonb_agg(x) from (select m.id,m.site,m.organization,m.revision,m.expires_at,m.status,e.rights,l.email,l.display,l.test_site is not null test,
   coalesce(h.name,o.name) name,h.branch_name,p.status account,c.mobile,c.verified,c.activated,c.changed,exists(select from grants_live g where g.id=m.id) eligible,
   (select count(*) from browser where person=l.person and expires>now() and idle>now()) sessions
   from membership m join entitlement e on e.member=m.id join login l on l.person=m.principal join principal p on p.id=l.person left join credential c on c.person=l.person
   left join hospital_master h on h.slug=m.site left join organization o on o.id=m.organization
   where strpos(lower(concat_ws(' ',l.email,l.display,m.site,h.name,h.branch_name,o.name,m.status,case when l.test_site is not null then 'synthetic test' end)),needle)>0
   order by l.email,m.id limit 25 offset skip_rows)x));
 elsif op in ('requests','communications') then
  return jsonb_build_object('rows',(select jsonb_agg(x) from (select q.id,q.rev,q.site,q.area,q.state,q.happened,l.email,l.test_site is not null test
   from latest q join login l on l.person=q.author where q.state<>'Draft' and (nullif(b->>'filter','') is null or q.state=b->>'filter')
   and (op='requests' or q.area='contact' or (q.area='doctors' and q.state='Approved')) and strpos(lower(concat_ws(' ',q.site,q.area,l.email)),needle)>0
   order by q.happened desc,q.id limit 25 offset skip_rows)x),
   'events',(select jsonb_agg(x) from (select e.at_time,coalesce(u.display_name,l.email) actor,e.operation,e.scope,e.detail,l.test_site is not null test from event_log e left join users u on e.staff and u.id=e.actor_id left join login l on not e.staff and l.person=e.actor_id order by at_time desc limit 30)x));
 elsif op='detail' then
  result:=welmity_admin.partner_staff_203(op,b);
  return result||jsonb_build_object('test',exists(select from login where person=(result#>>'{item,author}')::uuid and test_site is not null));
 elsif op='scope' then
  result:=welmity_admin.partner_staff_203(op,b);
  return result||jsonb_build_object('testSite',(select i.hospital from identity_state i where i.id=test_id and i.provenance='synthetic' and i.portal='disabled'));
 end if;
 if op in ('grant','testGrant','change','gate') then perform pg_advisory_xact_lock(784392614);end if;
 if op='testGrant' then
  if coalesce(length(note),0) not between 4 and 500 or coalesce(addr,'')='' or exists(select from login where email=addr)
   or b->>'organization' is not null or b ? 'rights' then raise exception 'Use a dedicated test address';end if;
  select hospital into strict site_key from identity_state where id=test_id and hospital=b->>'site' and provenance='synthetic' and portal='disabled' for share;
  insert into principal(realm,kind,status,provisioned_by) values('partner','representative','active',emp) returning id into person_id;
  insert into login(person,email,audience,secret,test_site) values(person_id,addr,'representative',b->>'secret',test_id);
  insert into membership(principal,site,provisioned_by,status,expires_at) values(person_id,site_key,emp,'active',now()+interval '7 days') returning id into member_id;
  insert into entitlement values(member_id,array['profile','propose']);
  insert into event_log(actor_id,staff,operation,scope,detail) values(emp,true,'Synthetic test grant',site_key,jsonb_build_object('id',member_id,'reason',note));
  return '{"created":true}';
 elsif op='grant' and exists(select from login where email=addr and test_site is not null) then raise exception 'Test address isolated';
 elsif op='gate' and exists(select from identity_state where hospital=b->>'site' and id=test_id) then raise exception 'Synthetic portal gate is not used';
 elsif op='change' and exists(select from membership m join login l on l.person=m.principal where m.id=(b->>'id')::uuid and l.test_site is not null) then
  if coalesce(b->>'state','') not in ('suspended','revoked') then raise exception 'Test access cannot be extended';end if;
  b:=b||'{"rights":["profile","propose"]}'::jsonb;
 elsif op in ('invite','decide') and exists(select from latest q join login l on l.person=q.author where q.id=(b->>'id')::uuid and l.test_site is not null) then
  if op='invite' or coalesce(b->>'state','') not in ('Correction','Declined') then raise exception 'Practice only';end if;
 end if;
 return welmity_admin.partner_staff_203(op,b);
end $$;

-- Date-bounded report input: no destination, challenge, provider ID or message content.
create function welmity_admin.partner_otp_report(first_day date,last_day date) returns table(dispatch_day date,created timestamptz,outcome text)
 language sql security definer set search_path=pg_catalog,partner_private,pg_temp as $$
 select d.dispatch_day,d.created,d.outcome from otp_dispatch d where welmity_admin.whatsapp_live_owner()
 and last_day-first_day between 0 and 365 and d.dispatch_day between first_day and last_day
$$;
create function partner_private.keep_otp_rates() returns trigger language plpgsql security definer set search_path=pg_catalog,partner_private,pg_temp as $$
begin
 if (new.template_units,new.freeform_units) is distinct from (old.template_units,old.freeform_units) then
  perform pg_advisory_xact_lock(28410,77);
  if exists(select from otp_dispatch where dispatch_day>=old.month_start and dispatch_day<old.month_start+interval '1 month') then raise exception 'Rates locked after first reservation' using errcode='PWB03';end if;
 end if;
 return new;
end $$;
create trigger partner_otp_rate_lock before update on welmity_admin.whatsapp_live_monthly_budgets for each row execute function partner_private.keep_otp_rates();
revoke all on function partner_private.keep_otp_rates() from public,anon,authenticated,service_role,welmity_admin_runtime;
revoke all on function welmity_admin.partner_otp_report(date,date),welmity_admin.partner_staff(text,jsonb),welmity_admin.partner_portal(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.partner_otp_report(date,date),welmity_admin.partner_staff(text,jsonb),welmity_admin.partner_portal(text,text,jsonb) to welmity_admin_runtime;
commit;