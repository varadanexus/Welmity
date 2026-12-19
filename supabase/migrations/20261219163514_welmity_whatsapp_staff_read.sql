-- L8D.2: separately released, assigned-only, read-only staff access.
alter table welmity_admin.whatsapp_live_inbox_control
 add column staff_read_enabled boolean not null default false;
alter table welmity_admin.whatsapp_live_role_permissions
 add column staff_read_revision integer check(staff_read_revision between 1 and revision),
 add column staff_read_release_version integer not null default 0 check(staff_read_release_version>=0);
create table welmity_admin.whatsapp_live_staff_read_release_events(
 id uuid primary key default gen_random_uuid(),
 role_id uuid not null, permission_revision integer not null,
 release_version integer not null, enabled boolean not null,
 actor_id uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default clock_timestamp(),
 unique(role_id,release_version)
);
create table welmity_admin.whatsapp_live_staff_read_events(
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references welmity_admin.users(id),
 conversation_id uuid references welmity_admin.whatsapp_live_conversations(id),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table welmity_admin.whatsapp_live_staff_read_release_events enable row level security;
alter table welmity_admin.whatsapp_live_staff_read_events enable row level security;
revoke all on welmity_admin.whatsapp_live_staff_read_release_events,welmity_admin.whatsapp_live_staff_read_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_staff_read_release_events,welmity_admin.whatsapp_live_staff_read_events to welmity_admin_runtime;
create policy staff_read_release_events_owner on welmity_admin.whatsapp_live_staff_read_release_events for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create policy staff_read_events_owner on welmity_admin.whatsapp_live_staff_read_events for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create index whatsapp_live_staff_assigned_idx on welmity_admin.whatsapp_live_conversations(assigned_to,updated_at desc,id) where assigned_to is not null;

create function welmity_admin.whatsapp_live_release_staff_read(p_role uuid,p_revision integer,p_version integer,p_enabled boolean)
returns integer language plpgsql security definer set search_path='' as $fn$
declare p welmity_admin.whatsapp_live_role_permissions%rowtype; next_version integer;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' or p_role is null or p_revision is null or p_version is null or p_enabled is null then raise exception 'Invalid release' using errcode='PWP01'; end if;
 perform 1 from welmity_admin.roles where id=p_role and not is_owner for update;
 if not found then raise exception 'Invalid role' using errcode='PWP01'; end if;
 select * into p from welmity_admin.whatsapp_live_role_permissions where role_id=p_role for update;
 if not found or p.revision<>p_revision or p.staff_read_release_version<>p_version then raise exception 'Stale release revision' using errcode='PWP02'; end if;
 if p_enabled and not (p.assignable and p.plan_read_assigned) then raise exception 'Read plan required' using errcode='PWP01'; end if;
 if p_enabled and p.staff_read_revision=p_revision or not p_enabled and p.staff_read_revision is null then return p_version; end if;
 next_version:=p_version+1;
 update welmity_admin.whatsapp_live_role_permissions set staff_read_revision=case when p_enabled then p_revision else null end,staff_read_release_version=next_version where role_id=p_role;
 insert into welmity_admin.whatsapp_live_staff_read_release_events(role_id,permission_revision,release_version,enabled,actor_id)
 values(p_role,p_revision,next_version,p_enabled,current_setting('welmity.whatsapp_actor')::uuid);
 return next_version;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_release_staff_read(uuid,integer,integer,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_release_staff_read(uuid,integer,integer,boolean) to welmity_admin_runtime;

-- Private authorization helper; reads current user and role without broadening any table policy.
create function welmity_admin.whatsapp_live_staff_actor()
returns uuid language sql stable security definer set search_path='' as $fn$
 select u.id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 join welmity_admin.whatsapp_live_role_permissions p on p.role_id=r.id
 where u.id::text=current_setting('welmity.whatsapp_actor',true)
 and u.active and not u.must_change_password and not r.is_owner
 and p.assignable and p.plan_read_assigned and p.staff_read_revision=p.revision
 and exists(select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and enabled and staff_read_enabled)
 and exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and real_contacts_enabled)
$fn$;
revoke all on function welmity_admin.whatsapp_live_staff_actor() from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Both authorization and row scope are evaluated in a single SQL statement.
-- Null means unavailable; audit only successful reads. No message content in audit.
create function welmity_admin.whatsapp_live_staff_threads()
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare result jsonb; staff uuid;
begin
 if current_setting('transaction_isolation')<>'read committed' then return null; end if;
 with auth as materialized (select welmity_admin.whatsapp_live_staff_actor() as id)
 select a.id,case when a.id is null then null else
 (select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(t) order by t.updated_at desc,t.id),'[]'::jsonb))
 from (select c.id,r.reference,r.category,c.status,c.updated_at
 from welmity_admin.whatsapp_live_conversations c join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
 where c.assigned_to=a.id and c.status<>'archived' and not r.archived and r.consent_state='granted'
 order by c.updated_at desc,c.id limit 101)t) end into staff,result from auth a;
 if result is not null then insert into welmity_admin.whatsapp_live_staff_read_events(actor_id) values(staff); end if;
 return result;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_staff_threads() from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_staff_threads() to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_staff_thread(p_conversation uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare result jsonb; staff uuid;
begin
 if current_setting('transaction_isolation')<>'read committed' then return null; end if;
 with auth as materialized (select welmity_admin.whatsapp_live_staff_actor() as id)
 select a.id,jsonb_build_object('conversation',jsonb_build_object('id',c.id,'reference',r.reference,'category',r.category,'status',c.status,'updated_at',c.updated_at),
 'messages',(select coalesce(jsonb_agg(to_jsonb(m) order by m.occurred_at desc,m.id desc),'[]'::jsonb)
 from (select id,direction,provider_message_sid,dispatch_request_id,body_ciphertext,key_fingerprint,occurred_at,content_removed_at
 from welmity_admin.whatsapp_live_messages where conversation_id=c.id order by occurred_at desc,id desc limit 101)m))
 into staff,result from auth a join welmity_admin.whatsapp_live_conversations c on c.assigned_to=a.id
 join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
 where c.id=p_conversation and c.status<>'archived' and not r.archived and r.consent_state='granted';
 if result is not null then insert into welmity_admin.whatsapp_live_staff_read_events(actor_id,conversation_id) values(staff,p_conversation); end if;
 return result;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_staff_thread(uuid) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_staff_thread(uuid) to welmity_admin_runtime;
