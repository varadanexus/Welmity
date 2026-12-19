-- L8C: confirmed bounded removal. Independent privileged release gate remains OFF.
alter table welmity_admin.whatsapp_live_inbox_control
 add column retention_manual_allowed boolean not null default false;
alter table welmity_admin.whatsapp_live_content_removal_batches
 add column preview_expected_count integer check(preview_expected_count>0 and removed_count<=preview_expected_count);

-- Only the confirmed wrapper may call the L8B primitive from the runtime role.
revoke execute on function welmity_admin.whatsapp_live_remove_content(uuid,integer,timestamptz,integer)
 from public,anon,authenticated,service_role,welmity_admin_runtime;

create function welmity_admin.whatsapp_live_execute_retention(
 p_request uuid,p_revision integer,p_cutoff timestamptz,p_expected integer,p_confirmation text
) returns integer language plpgsql security definer set search_path='' as $fn$
declare
 actor uuid;
 prior welmity_admin.whatsapp_live_content_removal_batches%rowtype;
 ctl welmity_admin.whatsapp_live_inbox_control%rowtype;
 release_ctl welmity_admin.whatsapp_live_release_control%rowtype;
 callback_ctl welmity_admin.whatsapp_live_callback_control%rowtype;
 eligible bigint;
 removed integer;
 latest_cutoff timestamptz;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' or p_request is null or p_revision is null or p_revision<0
 or p_expected is null or p_expected<1 or p_cutoff is null or not isfinite(p_cutoff)
 or p_confirmation is distinct from 'REMOVE EXPIRED CONTENT'
 then raise exception 'Invalid confirmed request' using errcode='PWC02'; end if;
 actor:=current_setting('welmity.whatsapp_actor')::uuid;
 perform pg_advisory_xact_lock(28410,77);
 select * into prior from welmity_admin.whatsapp_live_content_removal_batches where request_id=p_request;
 if found then
  if prior.actor_id<>actor or prior.policy_revision<>p_revision or prior.cutoff<>p_cutoff or prior.batch_limit<>50
   or prior.preview_expected_count is distinct from p_expected
  then raise exception 'Conflicting removal request' using errcode='PWC03'; end if;
  return prior.removed_count;
 end if;
 select * into release_ctl from welmity_admin.whatsapp_live_release_control where singleton for update;
 if not found or release_ctl.outbound_enabled or release_ctl.inbound_enabled or release_ctl.real_contacts_enabled then
  raise exception 'Release must be OFF' using errcode='PWC04';
 end if;
 select * into callback_ctl from welmity_admin.whatsapp_live_callback_control where singleton for update;
 if not found or callback_ctl.inbound_enabled or callback_ctl.status_enabled then
  raise exception 'Callbacks must be OFF' using errcode='PWC04';
 end if;
 select * into ctl from welmity_admin.whatsapp_live_inbox_control where singleton for update;
 if not found or not ctl.retention_manual_allowed or ctl.retention_removal_enabled or ctl.enabled or ctl.freeform_enabled then
  raise exception 'Manual removal not released' using errcode='PWC04';
 end if;
 latest_cutoff:=clock_timestamp()-make_interval(hours=>ctl.retention_days*24);
 if ctl.retention_revision<>p_revision or p_cutoff>latest_cutoff or p_cutoff<latest_cutoff-interval '10 minutes' then
  raise exception 'Retention preview expired or changed' using errcode='PWC05';
 end if;
 select count(*) into eligible from welmity_admin.whatsapp_live_messages m
 left join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id
 where m.content_removed_at is null and m.created_at<p_cutoff
 and (m.direction='inbound' or (m.direction='outbound' and
 (d.outcome='failed' or (d.outcome='accepted' and d.provider_status in ('delivered','read','failed','undelivered')))));
 if eligible<>p_expected then raise exception 'Preview candidate count changed' using errcode='PWC05'; end if;
 -- This internal gate is opened only within this transaction; no persisted ON state.
 update welmity_admin.whatsapp_live_inbox_control set retention_removal_enabled=true where singleton;
 removed:=welmity_admin.whatsapp_live_remove_content(p_request,p_revision,p_cutoff,50);
 if removed<>least(p_expected,50) then raise exception 'Preview changed during removal' using errcode='PWC05'; end if;
 update welmity_admin.whatsapp_live_content_removal_batches set preview_expected_count=p_expected where request_id=p_request;
 update welmity_admin.whatsapp_live_inbox_control set retention_removal_enabled=false where singleton;
 return removed;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_execute_retention(uuid,integer,timestamptz,integer,text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_execute_retention(uuid,integer,timestamptz,integer,text) to welmity_admin_runtime;
