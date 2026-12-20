alter table welmity_admin.whatsapp_live_release_control
 add column template_creation_enabled boolean not null default false;

-- Share the Operations Control revision, lock order and append-only configuration log.
create function welmity_admin.whatsapp_save_template_control(p_revision integer,p_enabled boolean,p_confirm boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare old_value boolean; rev integer;
begin
 if welmity_admin.whatsapp_live_owner() is not true then
  raise exception 'Owner required' using errcode='42501';
 end if;
 if p_enabled is null or (p_enabled and p_confirm is distinct from true) then
  raise exception 'Confirmation required' using errcode='PWO01';
 end if;
 perform pg_advisory_xact_lock(28410,77);
 select template_creation_enabled,revision into strict old_value,rev
 from welmity_admin.whatsapp_live_release_control where singleton for update;
 if rev is distinct from p_revision then raise exception 'Stale controls' using errcode='PWO02'; end if;
 if old_value=p_enabled then return rev; end if;
 update welmity_admin.whatsapp_live_release_control set template_creation_enabled=p_enabled,
  revision=revision+1,updated_at=clock_timestamp() where singleton returning revision into rev;
 insert into welmity_admin.whatsapp_live_configuration_events(actor_id,revision,setting,previous_value,new_value)
 values(current_setting('welmity.whatsapp_actor')::uuid,rev,'template_creation_enabled',to_jsonb(old_value),to_jsonb(p_enabled));
 return rev;
end $$;
revoke all on function welmity_admin.whatsapp_save_template_control(integer,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_save_template_control(integer,boolean,boolean) to welmity_admin_runtime;