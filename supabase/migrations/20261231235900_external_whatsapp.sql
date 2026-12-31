begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>202 or (select max(version) from supabase_migrations.schema_migrations)<>'20261231235500'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'6b7051a5f385770ae5e18f37946c85e0'
 or to_regclass('partner_private.credential') is null then raise exception 'Unexpected WhatsApp baseline';end if;
end $$;
set local search_path=partner_private,welmity_network,welmity_admin,pg_catalog,pg_temp;
alter table challenge add column wa_number text,add column wa_session text,add column wa_person uuid references login,add column wa_proven boolean not null default false;
create table otp_dispatch(
 id uuid primary key, destination text not null check(destination ~ '^[0-9a-f]{64}$'),purpose text not null check(purpose in ('activate','otp','reset','mobile')),
 dispatch_day date not null default (now() at time zone 'Asia/Kolkata')::date,created timestamptz not null default now(),
 outcome text not null default 'reserved' check(outcome in ('reserved','accepted','failed','uncertain')),error_code integer);
create index otp_usage on otp_dispatch(dispatch_day,destination);
alter table otp_dispatch enable row level security;
revoke all on otp_dispatch from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Both ledgers reserve under the same transaction lock. No employee, recipient or inbox record is fabricated.
create function partner_private.wa_room(dest text,kind text) returns text language plpgsql
 set search_path=pg_catalog,partner_private,welmity_admin,pg_temp as $$
declare ctl whatsapp_live_release_control; b whatsapp_live_monthly_budgets; d date:=(now() at time zone 'Asia/Kolkata')::date;
 m date:=date_trunc('month',d)::date; spent numeric;
begin
 perform pg_advisory_xact_lock(28410,77);
 select * into strict ctl from whatsapp_live_release_control where singleton;
 if not (ctl.master_enabled and ctl.outbound_enabled and ctl.real_contacts_enabled) or (kind='template' and not ctl.template_enabled) then return 'paused';end if;
 select * into b from whatsapp_live_monthly_budgets where month_start=m;
 if not found then return 'missing_budget';end if;
 if ctl.daily_limit_enabled and (select count(*) from whatsapp_live_dispatch where dispatch_day=d)+(select count(*) from otp_dispatch where dispatch_day=d)>=ctl.daily_limit then return 'daily_limit';end if;
 if dest is not null and ctl.recipient_limit_enabled and (select count(*) from otp_dispatch where destination=dest and dispatch_day=d)+
  (select count(*) from whatsapp_live_dispatch x left join whatsapp_live_recipients r on r.id=x.recipient_id left join whatsapp_live_unknown_contacts u on u.id=x.unknown_contact_id
   where x.dispatch_day=d and (r.phone_digest=dest or u.phone_digest=dest))>=ctl.recipient_daily_limit then return 'recipient_limit';end if;
 if ctl.budget_enabled then
  select coalesce(sum(case when message_type='template' then b.template_units else b.freeform_units end),0) into spent from whatsapp_live_dispatch where dispatch_day>=m and dispatch_day<m+interval '1 month';
  if spent+(select count(*) from otp_dispatch where dispatch_day>=m and dispatch_day<m+interval '1 month')*b.template_units+
    (case when kind='template' then b.template_units else b.freeform_units end)>b.cap_units then return 'monthly_limit';end if;
 end if;
 return 'ready';
end $$;
create function partner_private.wa_shared_guard() returns trigger language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_admin,pg_temp as $$
declare dest text; state_key text;
begin
 perform pg_advisory_xact_lock(28410,77);
 if exists(select from otp_dispatch where dispatch_day>=date_trunc('month',new.dispatch_day)::date) then
  dest:=coalesce((select phone_digest from whatsapp_live_recipients where id=new.recipient_id),(select phone_digest from whatsapp_live_unknown_contacts where id=new.unknown_contact_id));
  state_key:=wa_room(dest,new.message_type);
  if state_key<>'ready' then raise exception 'Shared WhatsApp limit: %',state_key using errcode='PWB05';end if;
 end if;
 return new;
end $$;
create trigger wa_shared_auth_guard before insert on welmity_admin.whatsapp_live_dispatch for each row execute function partner_private.wa_shared_guard();
revoke all on function partner_private.wa_room(text,text),partner_private.wa_shared_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.otp_usage() returns table(dispatch_day date,message_type text,outcome text,provider_message_sid text,provider_status text)
 language sql security definer set search_path=pg_catalog,partner_private,pg_temp as $$
 select o.dispatch_day,'template'::text,o.outcome,null::text,null::text from otp_dispatch o where o.dispatch_day>=(now() at time zone 'Asia/Kolkata')::date-30 and welmity_admin.whatsapp_live_owner()
$$;

alter function welmity_admin.external_auth(text,jsonb) set schema partner_private;
revoke all on function partner_private.external_auth(text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.external_auth(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare ch challenge; who uuid; addr text; dest text:=b->>'mobile'; task text:=b->>'purpose'; result jsonb; current_hash text;
begin
 if op='waStatus' then return to_jsonb(wa_room(null,'template'));end if;
 if op='waResult' then
  update otp_dispatch set outcome=b->>'outcome',error_code=(b->>'error')::int where id=(b->>'id')::uuid and outcome='reserved';return 'true';
 end if;
 if op not in ('waIssue','reauth','verify','finish') then return partner_private.external_auth(op,b);end if;
 perform pg_advisory_xact_lock(784392614);
 if op='reauth' or (op='waIssue' and task='mobile') then
  select l.person,l.email,c.digest into who,addr,current_hash from browser s join credential c on s.person=c.person join login l on l.person=s.person
   where s.token=b->>'prior' and s.idle>clock_timestamp() and s.expires>clock_timestamp() and exists(select from grants_live where principal=l.person);
  if not found then return 'false';end if;
  if op='reauth' then return jsonb_build_object('digest',current_hash);end if;
  if current_hash is distinct from b->>'digest' then return 'false';end if;
 end if;
 if op='waIssue' then
  if dest is null or dest !~ '^\+[1-9][0-9]{7,14}$' or current_setting('transaction_isolation')<>'read committed' then return 'false';end if;
  delete from challenge where created<now()-interval '1 day';
  if task in ('otp','reset') then
   select c.person,l.email into who,addr from credential c join login l using(person) where c.mobile=dest and c.verified is not null and l.audience='representative';
   if not found then return 'false';end if;
  elsif task='activate' then
   select l.person,l.email into who,addr from challenge h join login l using(email,audience) where h.permit=b->>'activation' and h.until_at>clock_timestamp() and h.purpose='activate' and h.audience='representative' and h.wa_number is null;
   if not found then return 'false';end if;
  elsif task is distinct from 'mobile' then return 'false';end if;
  if not exists(select from grants_live where principal=who) or (task in ('activate','mobile') and exists(select from credential where mobile=dest and verified is not null and person<>who)) then return 'false';end if;
  if exists(select from otp_dispatch where destination=b->>'destination' and created>now()-interval '90 seconds') or
   (select count(*) from otp_dispatch where destination=b->>'destination' and created>now()-interval '1 day')>=6 or
   (select count(*) from challenge)>=100 or (select count(*) from challenge where email=addr)>=6 or
   exists(select from challenge where email=addr and created>now()-interval '90 seconds' and not(task='activate' and permit is not distinct from b->>'activation')) then return 'false';end if;
  if wa_room(b->>'destination','template')<>'ready' then return 'false';end if;
  insert into otp_dispatch(id,destination,purpose) values((b->>'id')::uuid,b->>'destination',task);
  update challenge set attempts=5,permit=null where audience='representative' and email=addr;
  insert into challenge(ticket,email,audience,proof,purpose,wa_number,wa_person,wa_session) values(b->>'ticket',addr,'representative',b->>'proof',task,dest,who,case when task='mobile' then b->>'prior' end);
  insert into event_log(actor_id,staff,operation) values(who,false,'WhatsApp '||task||' requested');return 'true';
 end if;
 if op='finish' then
  select * into ch from challenge where permit=b->>'permit' and wa_number is not null for update;
  if not found then return partner_private.external_auth(op,b);end if;
  if not ch.wa_proven then return 'false';end if;
  result:=partner_private.external_auth(op,b||jsonb_build_object('mobile',ch.wa_number));
  if ch.purpose='activate' and result='true'::jsonb then
   update credential set verified=now() where person=ch.wa_person and mobile=ch.wa_number;
   insert into event_log(actor_id,staff,operation) values(ch.wa_person,false,'WhatsApp ownership verified');
  end if;return result;
 end if;
 select * into ch from challenge where ticket=b->>'ticket' and wa_number is not null for update;
 if not found then return partner_private.external_auth(op,b);end if;
 who:=ch.wa_person;
 if ch.attempts>=5 or ch.created<=clock_timestamp()-interval '5 minutes' or not exists(select from grants_live where principal=who)
  or not exists(select from login where person=who and email=ch.email and audience='representative') then return 'false';end if;
 if ch.purpose in ('otp','reset') and not exists(select from credential where person=who and mobile=ch.wa_number and verified is not null) then return 'false';end if;
 if ch.purpose='otp' then
  update challenge set attempts=attempts+1 where ticket=ch.ticket;
  if ch.proof is distinct from b->>'proof' then
   insert into event_log(actor_id,staff,operation) values(who,false,'WhatsApp verification denied');return 'false';end if;
  update challenge set attempts=5 where ticket=ch.ticket;
  delete from browser where token=b->>'prior' or idle<=now() or expires<=now();
  insert into browser values(b->>'token',who,now()+interval '8 hours',now()+interval '30 minutes');
  insert into event_log(actor_id,staff,operation) values(who,false,'WhatsApp sign in');return 'true';
 end if;
 if ch.purpose='mobile' then
  if ch.wa_session is distinct from b->>'prior' or not exists(select from browser where token=ch.wa_session and person=who and idle>clock_timestamp() and expires>clock_timestamp()) then return 'false';end if;
  update challenge set attempts=attempts+1 where ticket=ch.ticket;
  if ch.proof is distinct from b->>'proof' then return 'false';end if;
  update credential set mobile=ch.wa_number,verified=now() where person=who;
  delete from browser where person=who;
  delete from challenge where email=ch.email and audience='representative';
  insert into event_log(actor_id,staff,operation) values(who,false,'WhatsApp mobile verified · sessions revoked');return '{"changed":true}';
 end if;
 result:=partner_private.external_auth(op,b);
 if result->>'next' is not null then update challenge set wa_proven=true where ticket=ch.ticket;end if;
 return result;
end $$;

alter function welmity_admin.partner_staff(text,jsonb) rename to partner_staff_202;
revoke all on function welmity_admin.partner_staff_202(text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.partner_staff(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_admin,pg_temp as $$
declare result jsonb;
begin
 if op='confirmMobile' then raise exception 'Mobile OTP required';end if;
 result:=welmity_admin.partner_staff_202(op,b);
 if op='queue' then
  result:=result||jsonb_build_object('waControl',wa_room(null,'template'),'waHistory',
   (select jsonb_agg(x) from (select created,purpose,outcome,error_code from otp_dispatch order by created desc limit 12)x));
 end if;
 return result;
end $$;
revoke all on function welmity_admin.partner_staff(text,jsonb),welmity_admin.external_auth(text,jsonb),welmity_admin.otp_usage() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.partner_staff(text,jsonb),welmity_admin.external_auth(text,jsonb),welmity_admin.otp_usage() to welmity_admin_runtime;
commit;