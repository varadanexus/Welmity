-- L8D.1: role-scoped assignment eligibility, and staged future permission preferences.
-- No non-owner message access, sending, or customer-data grants.
create table welmity_admin.whatsapp_live_role_permissions (
 role_id uuid primary key references welmity_admin.roles(id) on delete cascade,
 assignable boolean not null default false,
 plan_read_assigned boolean not null default false,
 plan_manage_assigned boolean not null default false,
 plan_send_template boolean not null default false,
 plan_send_freeform boolean not null default false,
 revision integer not null check(revision>0),
 updated_by uuid not null references welmity_admin.users(id),
 updated_at timestamptz not null default now(),
 check(not plan_read_assigned or assignable),
 check(not(plan_manage_assigned or plan_send_template or plan_send_freeform) or plan_read_assigned)
);
create table welmity_admin.whatsapp_live_role_permission_events (
 id uuid primary key default gen_random_uuid(),
 role_id uuid not null,
 role_name text not null,
 assignable boolean not null,
 plan_read_assigned boolean not null,
 plan_manage_assigned boolean not null,
 plan_send_template boolean not null,
 plan_send_freeform boolean not null,
 revision integer not null check(revision>0),
 actor_id uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default now(),
 unique(role_id,revision)
);
alter table welmity_admin.whatsapp_live_role_permissions enable row level security;
alter table welmity_admin.whatsapp_live_role_permission_events enable row level security;
revoke all on welmity_admin.whatsapp_live_role_permissions,welmity_admin.whatsapp_live_role_permission_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_role_permissions,welmity_admin.whatsapp_live_role_permission_events to welmity_admin_runtime;
create policy whatsapp_live_role_permissions_owner_read on welmity_admin.whatsapp_live_role_permissions for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create policy whatsapp_live_role_permission_events_owner_read on welmity_admin.whatsapp_live_role_permission_events for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

create function welmity_admin.whatsapp_live_save_role_permissions(
 p_role uuid,p_revision integer,p_assignable boolean,p_read boolean,p_manage boolean,p_template boolean,p_freeform boolean
) returns integer language plpgsql security definer set search_path='' as $fn$
declare
 role_row welmity_admin.roles%rowtype;
 old_row welmity_admin.whatsapp_live_role_permissions%rowtype;
 actor uuid;
 next_revision integer;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' or p_role is null or p_revision is null or p_revision<0
 or p_assignable is null or p_read is null or p_manage is null or p_template is null or p_freeform is null
 or (p_read and not p_assignable) or ((p_manage or p_template or p_freeform) and not p_read)
 then raise exception 'Invalid role permission plan' using errcode='PWP01'; end if;
 actor:=current_setting('welmity.whatsapp_actor')::uuid;
 -- Same role row is locked by assignment guard. No conversation rewrite on revoke.
 select * into role_row from welmity_admin.roles where id=p_role for update;
 if not found or role_row.is_owner then raise exception 'Non-owner role required' using errcode='PWP01'; end if;
 select * into old_row from welmity_admin.whatsapp_live_role_permissions where role_id=p_role;
 if p_revision<>coalesce(old_row.revision,0) then raise exception 'Stale role permission revision' using errcode='PWP02'; end if;
 if coalesce(old_row.assignable,false)=p_assignable and coalesce(old_row.plan_read_assigned,false)=p_read
 and coalesce(old_row.plan_manage_assigned,false)=p_manage and coalesce(old_row.plan_send_template,false)=p_template
 and coalesce(old_row.plan_send_freeform,false)=p_freeform then return p_revision; end if;
 next_revision:=p_revision+1;
 insert into welmity_admin.whatsapp_live_role_permissions(role_id,assignable,plan_read_assigned,plan_manage_assigned,plan_send_template,plan_send_freeform,revision,updated_by)
 values(p_role,p_assignable,p_read,p_manage,p_template,p_freeform,next_revision,actor)
 on conflict(role_id) do update set assignable=excluded.assignable,plan_read_assigned=excluded.plan_read_assigned,
 plan_manage_assigned=excluded.plan_manage_assigned,plan_send_template=excluded.plan_send_template,plan_send_freeform=excluded.plan_send_freeform,
 revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();
 insert into welmity_admin.whatsapp_live_role_permission_events(role_id,role_name,assignable,plan_read_assigned,plan_manage_assigned,plan_send_template,plan_send_freeform,revision,actor_id)
 values(p_role,role_row.name,p_assignable,p_read,p_manage,p_template,p_freeform,next_revision,actor);
 return next_revision;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_save_role_permissions(uuid,integer,boolean,boolean,boolean,boolean,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_save_role_permissions(uuid,integer,boolean,boolean,boolean,boolean,boolean) to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_assignment_eligible(p_user uuid)
returns boolean language sql stable security invoker set search_path='' as $fn$
 select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 left join welmity_admin.whatsapp_live_role_permissions p on p.role_id=r.id
 where u.id=p_user and u.active and not u.must_change_password and (r.is_owner or coalesce(p.assignable,false)))
 and welmity_admin.whatsapp_live_owner()
$fn$;
revoke all on function welmity_admin.whatsapp_live_assignment_eligible(uuid) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_assignment_eligible(uuid) to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_assignment_guard()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.assigned_to is null then return new; end if;
 if tg_op='UPDATE' then
  if new.assigned_to is not distinct from old.assigned_to then return new; end if;
 end if;
 if not welmity_admin.whatsapp_live_owner() or current_setting('transaction_isolation')<>'read committed'
 then raise exception 'Owner assignment required' using errcode='42501'; end if;
 -- Hold user and role against concurrent deactivation or permission change.
 perform 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 where u.id=new.assigned_to for share of u,r;
 if not found or not welmity_admin.whatsapp_live_assignment_eligible(new.assigned_to) then
  raise exception 'Role is not eligible for WhatsApp assignment' using errcode='22023';
 end if;
 return new;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_assignment_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_assignment_guard before insert or update of assigned_to on welmity_admin.whatsapp_live_conversations
 for each row execute function welmity_admin.whatsapp_live_assignment_guard();
