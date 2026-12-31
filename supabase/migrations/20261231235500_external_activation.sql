begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>201 or (select max(version) from supabase_migrations.schema_migrations)<>'20261231235000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'c80d5d2b8910d347eb0a71a271ba4d6f'
 or to_regclass('partner_private.browser') is null then raise exception 'Unexpected external authentication target'; end if;
end $$;
set local search_path=partner_private,welmity_network,welmity_admin,pg_catalog,pg_temp;
create table credential(
 person uuid primary key references login, digest text not null check(digest ~ '^scrypt-v1\$[0-9a-f]{32}\$[0-9a-f]{128}$'),
 activated timestamptz not null default now(), changed timestamptz not null default now(),
 mobile text check(mobile ~ '^\+[1-9][0-9]{7,14}$'), verified timestamptz check(verified is null or mobile is not null));
create unique index verified_number on credential(mobile) where verified is not null;
create table access_limit(bucket text primary key, since timestamptz not null, hits integer not null);
create table welmity_admin.external_mail_usage(id uuid primary key,stamp timestamptz not null default now(),cost int not null check(cost>0),result text not null default 'reserved' check(result in ('reserved','accepted','unknown','rejected')));
create index external_mail_month on welmity_admin.external_mail_usage(stamp);
alter table welmity_admin.external_mail_usage enable row level security;
revoke all on welmity_admin.external_mail_usage from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert,update(result) on welmity_admin.external_mail_usage to welmity_admin_runtime;
create policy external_mail_read on welmity_admin.external_mail_usage for select to welmity_admin_runtime using(true);
create policy external_mail_worker on welmity_admin.external_mail_usage to welmity_admin_runtime using(current_setting('welmity.om_service',true)='dispatch');
alter table credential enable row level security;
alter table access_limit enable row level security;
revoke all on credential,access_limit from public,anon,authenticated,service_role,welmity_admin_runtime;
alter table challenge add column purpose text,add column permit text unique,add column until_at timestamptz;

-- Key replacement (including re-provisioning) removes the former password and phone binding.
create function partner_private.invalidate_key() returns trigger language plpgsql
 set search_path=pg_catalog,partner_private,pg_temp as $$ begin
 delete from credential where person=old.person;
 delete from challenge where email=old.email and audience='representative';
 delete from browser where person=old.person;
 return new;
end $$;
revoke all on function partner_private.invalidate_key() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger credential_replaced after update of secret on login for each row when(old.secret is distinct from new.secret) execute function partner_private.invalidate_key();

alter function welmity_admin.partner_auth(text,jsonb) set schema partner_private;
revoke all on function partner_private.partner_auth(text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.external_auth(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare addr text:=b->>'email'; purpose_key text:=b->>'purpose'; k text:=b->>'ticket'; who uuid;
 ch challenge; cred credential; hits_now int; label text; result jsonb;
begin
 if op='limit' then
  delete from access_limit where since<now()-interval '1 day';
  foreach label in array array['source:'||(b->>'source'),'identifier:'||(b->>'identifier')] loop
   insert into access_limit values(label,now(),1) on conflict(bucket) do update set
    hits=case when access_limit.since<now()-interval '15 minutes' then 1 else access_limit.hits+1 end,
    since=case when access_limit.since<now()-interval '15 minutes' then now() else access_limit.since end returning hits into hits_now;
   if hits_now>(case when label like 'source:%' then 60 else 10 end) then return 'false';end if;
  end loop;
  return 'true';
 end if;
 perform pg_advisory_xact_lock(784392614);
 if op='issue' then
  if purpose_key='applicant' then
   result:=partner_private.partner_auth('issue',b||'{"mode":"applicant"}'::jsonb);
   if result='true'::jsonb then update challenge set attempts=5 where email=addr and audience='applicant' and ticket<>k;end if;
   return result;
  end if;
  delete from challenge where created<now()-interval '1 day';
  delete from browser where idle<=now() or expires<=now();
  select person into who from login where audience='representative' and email=addr for update;
  if who is null or not exists(select from grants_live where principal=who) then return 'false';end if;
  if purpose_key='activate' then
   if exists(select from credential where person=who) or not exists(select from login where person=who and secret=b->>'secret') then
    insert into event_log(actor_id,staff,operation) values(who,false,'Activation denied');return 'false';end if;
  elsif purpose_key in ('reset','otp') then
   if not exists(select from credential where person=who) then return 'false';end if;
  else return 'false';end if;
  if (select count(*) from challenge)>=100 or exists(select from challenge where email=addr and created>now()-interval '90 seconds')
   or (select count(*) from challenge where email=addr)>=6 then return 'false';end if;
  update challenge set attempts=5,permit=null where audience='representative' and email=addr;
  insert into challenge(ticket,email,audience,proof,purpose) values(k,addr,'representative',b->>'proof',purpose_key);
  insert into event_log(actor_id,staff,operation) values(who,false,purpose_key||' requested');return 'true';
 elsif op='verify' then
  select * into ch from challenge where ticket=k for update;
  if not found then return 'false';end if;
  if ch.audience='applicant' then
   result:=partner_private.partner_auth('verify',b);
   if result='true'::jsonb then delete from browser where token=b->>'prior';end if;return result;
  end if;
  if ch.purpose is null or ch.attempts>=5 or ch.created<=clock_timestamp()-interval '10 minutes' then return 'false';end if;
  update challenge set attempts=attempts+1 where ticket=k;
  select person into who from login where email=ch.email and audience='representative' for update;
  if who is null or not exists(select from grants_live where principal=who) then return 'false';end if;
  if ch.proof is distinct from b->>'proof' then
   insert into event_log(actor_id,staff,operation) values(who,false,'Verification denied');return 'false';end if;
  update challenge set attempts=5 where ticket=k;
  if ch.purpose in ('activate','reset') then
   update challenge set permit=b->>'permit',until_at=clock_timestamp()+interval '5 minutes' where ticket=k;
   return jsonb_build_object('next',ch.purpose);
  end if;
  if ch.purpose<>'otp' or not exists(select from credential where person=who) then return 'false';end if;
  label:='Email OTP sign in';
 elsif op in ('prepare','finish') then
  select * into ch from challenge where permit=b->>'permit' and until_at>clock_timestamp() and audience='representative' and purpose in ('activate','reset') for update;
  if not found then return 'false';end if;
  select person into who from login where audience='representative' and email=ch.email for update;
  if who is null or not exists(select from grants_live where principal=who) then return 'false';end if;
  if op='prepare' then return 'true';end if;
  if ch.purpose='reset' then
   update credential set digest=b->>'digest',changed=clock_timestamp() where person=who and digest<>b->>'digest';
   if not found then return 'false';end if;
   delete from challenge where email=ch.email and audience='representative';
   delete from browser where person=who;
   insert into event_log(actor_id,staff,operation) values(who,false,'Password reset · sessions revoked');
   return jsonb_build_object('notify',ch.email);
  end if;
  if exists(select from credential where person=who) then return 'false';end if;
  update login set secret=b->>'replacement' where person=who;
  insert into credential(person,digest,mobile) values(who,b->>'digest',b->>'mobile');
  label:='Activated and signed in';
 elsif op in ('lookup','password','denied') then
  select c.* into cred from credential c join login l on l.person=c.person where l.audience='representative'
   and (l.email=addr or (c.verified is not null and c.mobile=b->>'mobile')) and exists(select from grants_live g where g.principal=l.person) for update of l;
  if not found then return 'false';end if;
  if op='lookup' then return jsonb_build_object('digest',cred.digest);end if;
  who:=cred.person;
  if op='denied' or cred.digest is distinct from b->>'digest' then
   insert into event_log(actor_id,staff,operation) values(who,false,'Password denied');return 'false';end if;
  label:='Password sign in';
 else raise exception 'Unknown operation';end if;
 delete from browser where token=b->>'prior' or idle<=now() or expires<=now();
 insert into browser values(b->>'token',who,now()+interval '8 hours',now()+interval '30 minutes');
 insert into event_log(actor_id,staff,operation) values(who,false,label);return 'true';
end $$;

-- Only applicant requests from the previous deployment can use its API during rollout.
create function welmity_admin.partner_auth(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,pg_temp as $$ begin
 if op='issue' and b->>'mode'='applicant' then
  return welmity_admin.external_auth('issue',b||'{"purpose":"applicant"}'::jsonb);
 elsif op='verify' and exists(select from challenge where ticket=b->>'ticket' and audience='applicant') then
  return welmity_admin.external_auth('verify',b);
 end if;
 return 'false';
end $$;
revoke all on function welmity_admin.partner_auth(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.partner_auth(text,jsonb) to welmity_admin_runtime;

-- Retain the existing Owner gate, scoped register, audit trail and optimistic revisions.
alter function welmity_admin.partner_staff(text,jsonb) set schema partner_private;
revoke all on function partner_private.partner_staff(text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.partner_staff(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare result jsonb; people jsonb; emp uuid; m membership; note text:=trim(b->>'reason');
begin
 if op not in ('scope','signout','confirmMobile','removeMobile') then
  if op in ('rotate','grant','change','gate') then perform pg_advisory_xact_lock(784392614);end if;
  return partner_private.partner_staff(op,b);
 end if;
 if op='scope' then
  result:=partner_private.partner_staff(op,b);
  select jsonb_agg(x.entry||jsonb_build_object('account',p.status,'activated',c.activated,'changed',c.changed,
   'mobile',c.mobile,'verified',c.verified,'sessions',(select count(*) from browser where person=p.id and expires>now() and idle>now())) order by x.n)
   into people from jsonb_array_elements(coalesce(nullif(result->'members','null'::jsonb),'[]'::jsonb)) with ordinality x(entry,n)
   join membership a on a.id=(x.entry->>'id')::uuid join principal p on p.id=a.principal left join credential c on c.person=p.id;
  return result||jsonb_build_object('members',people);
 end if;
 select u.id into strict emp from sessions s join users u on u.id=s.user_id join roles r on r.id=u.role_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password and r.is_owner;
 if coalesce(length(note),0) not between 4 and 500 then raise exception 'Reason required';end if;
 perform pg_advisory_xact_lock(784392614);
 update membership set revision=revision+1 where id=(b->>'id')::uuid and revision=(b->>'rev')::bigint and status<>'revoked' returning * into strict m;
 if op='confirmMobile' then
  if not exists(select from grants_live where id=m.id) or length(note)<12 then raise exception 'Document independent ownership check';end if;
  update credential set verified=now() where person=m.principal and verified is null and mobile=b->>'mobile';
  if not found then raise exception 'Reload mobile request';end if;
 elsif op='removeMobile' then
  update credential set verified=null,mobile=null where person=m.principal and mobile=b->>'mobile';
  if not found then raise exception 'Reload mobile request';end if;
 end if;
 delete from browser where person=m.principal;
 delete from challenge where audience='representative' and email=(select email from login where person=m.principal);
 insert into event_log(actor_id,staff,operation,scope,detail) values(emp,true,op,coalesce(m.site,m.organization::text),jsonb_build_object('id',m.id,'reason',note));
 return '{"ok":true}';
end $$;
revoke all on function welmity_admin.partner_staff(text,jsonb),welmity_admin.external_auth(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.partner_staff(text,jsonb),welmity_admin.external_auth(text,jsonb) to welmity_admin_runtime;
commit;