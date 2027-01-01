begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>210 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101033000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'2031ec79b4be8d5af25ad8d142e0d53a'
 or to_regprocedure('partner_private.practice_doctors()') is null then raise exception 'Unexpected practice baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;

-- Discovery is read-only. Classification is part of the Owner's first explicit EMS save transaction.
create function welmity_admin.practice_site(dr text, classify boolean, requested text) returns text
language plpgsql security definer set search_path=pg_catalog,welmity_admin,welmity_network,pg_temp as $$
declare branch text; person uuid:=welmity_admin.site_actor(); identity_row welmity_network.identity_state;
begin
 if not exists(select from users u join roles r on r.id=u.role_id where u.id=person and r.is_owner and u.active and not u.qa_account and not u.must_change_password) then return null;end if;
 select hospital into branch from identity_state where id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' and provenance='synthetic' and portal='disabled';
 if branch is null then return null;end if;
 select * into identity_row from identity_state where doctor=dr and portal='disabled' and listing='unreleased' and partnership in ('unknown','none') and not verification_hold;
 if not found then return null;end if;
 if identity_row.provenance='synthetic' and not classify then return branch;end if;
 if identity_row.id<>'73dcf040-3ec6-472b-8374-d9c40c352cfd' or identity_row.provenance<>'unknown' or identity_row.registration<>'submitted'
  or not exists(select from doctor_master where slug=dr and doctor_number=1 and onboarding='submitted' and verified_version is null and verified_at is null)
  or exists(select from doctor_affiliations where doctor_slug=dr) or exists(select from doctor_schedules where doctor_slug=dr) then return null;end if;
 if classify then
  if requested is distinct from branch then raise insufficient_privilege;end if;
  update identity_state set provenance='synthetic',revision=revision+1 where id=identity_row.id and revision=identity_row.revision and provenance='unknown';
  if not found then raise exception 'Identity changed';end if;
  insert into audit(actor_id,module,action,target) values(person,'doctor-affiliations','classify_synthetic',dr);
 end if;
 return branch;
end $$;
revoke all on function welmity_admin.practice_site(text,boolean,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.practice_site(text,boolean,text) to welmity_admin_runtime;

create function welmity_admin.protect_practice_link() returns trigger language plpgsql security definer
set search_path=pg_catalog,welmity_admin,welmity_network,pg_temp as $$
declare branch text; marked boolean; synthetic boolean; link doctor_affiliations;
begin
 select provenance='synthetic' into synthetic from identity_state where doctor=new.doctor_slug;
 if tg_table_name='doctor_affiliations' then
  branch:=new.hospital_slug;marked:=new.appointment->>'state'='TEST';
  if synthetic and not (new.status='pending' and coalesce(marked,false) or new.status='archived') then raise insufficient_privilege;end if;
 else
  marked:=new.calendar->>'state'='TEST';
  select * into link from doctor_affiliations where id::text=new.calendar->>'affiliation' and doctor_slug=new.doctor_slug;
  branch:=link.hospital_slug;
  if synthetic and new.status<>'archived' and not coalesce(new.status='draft' and marked and link.status='pending' and link.appointment->>'state'='TEST' and link.version::text=new.calendar->>'affiliationVersion',false) then raise insufficient_privilege;end if;
 end if;
 if synthetic or marked or exists(select from identity_state where hospital=branch and provenance='synthetic') then
  if synthetic is not true or branch is null or branch is distinct from welmity_admin.practice_site(new.doctor_slug,false,null) then raise insufficient_privilege;end if;
 end if;
 return new;
end $$;
revoke all on function welmity_admin.protect_practice_link() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger isolate_test before insert or update on doctor_affiliations for each row execute function welmity_admin.protect_practice_link();
create trigger isolate_test before insert or update on doctor_schedules for each row execute function welmity_admin.protect_practice_link();

-- Reuse the existing bounded schedule formatter and version-bound joins. Genuine callers retain the original signature.
do $migration$
declare f text:=pg_get_functiondef('partner_private.doctor_card(text,uuid,boolean)'::regprocedure);
 a text:=$a$i.provenance='genuine' and f.state='confirmed' and a.status='confirmed'$a$;
 w text:=$a$a.ready and s.status='active'$a$;
begin
 if strpos(f,a)=0 or strpos(f,w)=0 or strpos(f,'with_hours boolean)')=0 then raise exception 'Unexpected card';end if;
 f:=replace(f,'with_hours boolean)','with_hours boolean, practice boolean)');
 f:=replace(f,a,$b$((not practice and i.provenance='genuine' and f.state='confirmed' and a.status='confirmed') or
  (practice and i.provenance='synthetic' and i.portal='disabled' and i.listing='unreleased' and not i.verification_hold
   and a.status='pending' and a.appointment->>'state'='TEST' and f.state='pending' and daterange(a.starts_on,a.expires_on,'[]') @> current_date
   and exists(select from identity_state h where h.hospital=location_key and h.id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' and h.provenance='synthetic' and h.portal='disabled')))$b$);
 f:=replace(f,w,$b$((not practice and a.ready and s.status='active') or (practice and s.status='draft' and s.calendar->>'state'='TEST'))$b$);
 execute f;
end $migration$;
revoke all on function partner_private.doctor_card(text,uuid,boolean,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;
create or replace function partner_private.doctor_card(location_key text,link_key uuid,with_hours boolean) returns jsonb language sql stable set search_path=pg_catalog,pg_temp as $$
 select partner_private.doctor_card(location_key,link_key,with_hours,false)
$$;

create function partner_private.practice_doctors(branch_key text, hours boolean, needle text, start_row int, exact_link text)
returns table(code text,card jsonb) language sql stable set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
 with candidates as materialized (
  select a.id,d.name,'WLM-DR-'||lpad(d.doctor_number::text,greatest(6,length(d.doctor_number::text)),'0') ref
  from doctor_affiliations a join doctor_master d on d.slug=a.doctor_slug join identity_state i on i.doctor=d.slug
  join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version and f.state='pending'
  where a.hospital_slug=branch_key and i.provenance='synthetic' and i.portal='disabled' and i.listing='unreleased' and not i.verification_hold
   and a.status='pending' and a.appointment->>'state'='TEST' and daterange(a.starts_on,a.expires_on,'[]') @> current_date
   and (exact_link is null or a.id::text=exact_link)
   and strpos(lower(concat_ws(' ',d.name,a.designation,f.department,'WLM-DR-'||lpad(d.doctor_number::text,6,'0'))),lower(left(coalesce(needle,''),100)))>0
  order by a.id limit 40 offset greatest(0,least(start_row,10000))
 ), cards as materialized (select id,ref,partner_private.doctor_card(branch_key,id,hours,true) body from candidates)
 select id::text,body||jsonb_build_object('reference',ref,'environment','TEST','professionally_eligible',false) from cards where body is not null
$$;
revoke all on function partner_private.practice_doctors(text,boolean,text,int,text) from public,anon,authenticated,service_role,welmity_admin_runtime;

do $migration$
declare f text:=pg_get_functiondef('welmity_admin.partner_portal_203(text,text,jsonb)'::regprocedure);
 marker text:=$a$if data_in?'professional_email' or data_in::text like '%@%'$a$;
 payload text:=$a$data_in:=data_in||jsonb_build_object('environment','TEST');$a$;
begin
 if strpos(f,marker)=0 or strpos(f,payload)=0 then raise exception 'Unexpected TEST request handler';end if;
 f:=replace(f,marker,$b$
   if item.id is not null and (not (item.payload?'ems_link') or item.payload->>'ems_link' is distinct from coalesce(data_in->>'affiliation_id',data_in->>'doctor')) then raise insufficient_privilege;end if;
   if not (data_in?'change_type') and nullif(data_in->>'doctor','') is null then raise insufficient_privilege;end if;
   $b$||marker);
 f:=replace(f,payload,$b$data_in:=data_in||jsonb_build_object('environment','TEST','ems_link',coalesce(data_in->>'affiliation_id',data_in->>'doctor'));$b$);
 f:=replace(f,$a$practice_doctors() p where p.card$a$,$b$practice_doctors(branch,data_in->>'change_type'='Schedule change','',0,data_in->>'affiliation_id') p where p.card$b$);
 f:=replace(f,$a$practice_doctors() p where p.code$a$,$b$practice_doctors(branch,false,'',0,data_in->>'doctor') p where p.code$b$);
 f:=replace(f,$a$practice_doctors() p where strpos(lower(p.card->>'name'),lower(trim(coalesce(b->>'q',''))))>0$a$,$b$practice_doctors(branch,false,b->>'q',skip_rows,null) p$b$);
 f:=replace(f,$a$practice_doctors() p$a$,$b$practice_doctors(branch,b->>'doctorView'='schedules',b->>'doctorFilter',skip_rows,null) p$b$);
 f:=replace(f,$a$where skip_rows=0 and strpos(lower(concat_ws(' ',p.card->>'name',p.card->>'designation',p.card->>'department')),lower(coalesce(b->>'doctorFilter','')))>0$a$,'');
 if strpos(f,'practice_doctors()')>0 or strpos(f,'where skip_rows=0')>0 or strpos(f,'practice_doctors(branch,false,b->>')=0 then raise exception 'Unexpected TEST projection';end if;
 execute f;
end $migration$;
drop function partner_private.practice_doctors();

-- Retain all prior snapshots without allowing an old fixture to become a current request.
create function partner_private.guard_doctor_practice_revision() returns trigger language plpgsql security definer
set search_path=pg_catalog,partner_private,pg_temp as $$
begin
 if exists(select from login where person=new.author and test_site is not null) and
  (new.state='Approved' or new.payload->>'environment' is distinct from 'TEST' or nullif(new.payload->>'ems_link','') is null
   or exists(select from request_log r where r.id=new.id and r.rev=1 and not (r.payload?'ems_link'))) then raise insufficient_privilege;end if;
 return new;
end $$;
revoke all on function partner_private.guard_doctor_practice_revision() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger practice_doctor_revision before insert on partner_private.request_log for each row when(new.area='doctors') execute function partner_private.guard_doctor_practice_revision();
commit;