-- No backfill. Preserve existing ownership, grants, immutable SIDs and audit history.
alter table welmity_admin.whatsapp_template_submission_events
 add column diagnostic jsonb check (diagnostic is null or (
  jsonb_typeof(diagnostic)='object' and octet_length(diagnostic::text)<=512 and
  diagnostic - array['stage','kind','http','code','request','status'] = '{}'::jsonb and
  diagnostic ?& array['stage','kind'] and
  diagnostic->>'stage' in ('content','approval','check') and
  diagnostic->>'kind' in ('permission','validation','rate_limited','timeout','network','unexpected','duplicate',
   'provider_error','endpoint','blocked','unsubmitted','confirmed','inconclusive') and
  (not diagnostic?'http' or diagnostic->>'http' ~ '^[1-5][0-9]{2}$') and
  (not diagnostic?'code' or diagnostic->>'code' ~ '^[1-9][0-9]{2,5}$') and
  (not diagnostic?'request' or diagnostic->>'request' ~ '^RQ[0-9a-fA-F]{32}$') and
  (not diagnostic?'status' or diagnostic->>'status' in ('pending','received','approved','rejected','paused','disabled','suspended'))
 ) is true);

-- Transaction-local projection only. No diagnostic column grants to runtime.
create or replace function welmity_admin.wa_template_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into welmity_admin.whatsapp_template_submission_events(draft_id,revision,actor_id,state,outcome,content_sid,diagnostic)
 values(new.id,new.revision,new.owner_id,new.state,new.outcome,new.content_sid,
  nullif(current_setting('welmity.template_diagnostic',true),'')::jsonb);
 return new;
end $$;

create or replace function welmity_admin.wa_template_transition() returns trigger language plpgsql set search_path='' as $$
declare
 evidence jsonb:=nullif(current_setting('welmity.template_diagnostic',true),'')::jsonb;
 verified boolean:=coalesce(evidence='{"stage":"check","kind":"unsubmitted"}'::jsonb,false);
 settled boolean:=clock_timestamp()>=old.updated_at+interval '90 seconds';
begin
 if (old.content_sid is not null and new.content_sid is distinct from old.content_sid)
 or (new.form<>old.form and not(old.state in ('draft','create_failed') and new.state='draft'))
 or not (case
  when old.state in ('draft','create_failed') then new.state in ('draft','deleted','creating')
  when old.state='creating' then new.state in ('create_failed','create_unknown','created','submitted')
  when old.state='create_unknown' then new.state in ('created','submitted')
  when old.state in ('created','approval_failed') then new.state in ('approving','submitted') or
   (new.state='created' and new.outcome='retryable' and verified)
  when old.state='approving' then new.state in ('approval_failed','approval_unknown','submitted')
  when old.state='approval_unknown' then new.state='submitted' or
   (settled and verified and new.state='approval_unknown' and new.outcome='reconciled') or
   (settled and verified and old.outcome='reconciled' and new.state='created' and new.outcome='retryable'
    and exists(select 1 from welmity_admin.whatsapp_template_submission_events e
     where e.draft_id=old.id and e.revision=old.revision and e.content_sid=old.content_sid and e.diagnostic=evidence))
  else false end) then raise exception 'Invalid draft transition'; end if;
 new.revision:=old.revision+1; new.updated_at:=clock_timestamp(); return new;
end $$;
revoke all on function welmity_admin.wa_template_transition(),welmity_admin.wa_template_audit() from public,anon,authenticated,service_role,welmity_admin_runtime;