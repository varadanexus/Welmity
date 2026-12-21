-- Extend the shared ledger. Retain both existing purpose branches unchanged.
alter table welmity_admin.whatsapp_live_dispatch
 add column campaign_job_id uuid references welmity_admin.wa_campaign_jobs(id),
 add constraint wa_dispatch_purposes check (
 (campaign_job_id is null and ((purpose in ('enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination','customer_service') and approved_template_id is null and grant_version is null and template_estimate is null)
 or (purpose='approved_template' and message_type='template' and approved_template_id is not null and grant_version is not null and template_estimate is not null and callback_correlation_digest is not null)))
 or (campaign_job_id is not null and purpose='campaign_template' and message_type='template' and approved_template_id is null and grant_version is null and template_estimate is not null and callback_correlation_digest is not null));
alter table welmity_admin.whatsapp_live_dispatch drop constraint whatsapp_live_dispatch_purpose_check;
create unique index wa_campaign_one_delivery on welmity_admin.whatsapp_live_dispatch(campaign_job_id) where campaign_job_id is not null and (outcome<>'failed' or provider_message_sid is not null);
create index wa_campaign_hour on welmity_admin.whatsapp_live_dispatch(created_at,campaign_job_id) where campaign_job_id is not null;
-- Deliberately no runtime INSERT grant on campaign_job_id. Only this narrow reservation can set it.
create function welmity_admin.wa_campaign_reserve(jid uuid,lid uuid,req uuid,proof text,body text,fp text) returns void language plpgsql security definer set search_path='' as $$
declare j welmity_admin.wa_campaign_jobs%rowtype; a welmity_admin.wa_campaign_reviews%rowtype;
 t welmity_admin.whatsapp_live_templates%rowtype; r welmity_admin.whatsapp_live_recipients%rowtype;
 ctl welmity_admin.wa_campaign_controls%rowtype; cid uuid; cat text; price integer;
begin
 perform pg_advisory_xact_lock(28410,77);
 if welmity_admin.whatsapp_live_owner() is not true then raise insufficient_privilege;end if;
 select * into strict ctl from welmity_admin.wa_campaign_controls where singleton and enabled and not stopped;
 select * into strict j from welmity_admin.wa_campaign_jobs where id=jid and owner_id::text=current_setting('welmity.whatsapp_actor',true)
  and state='leased' and lease=lid and expires>clock_timestamp() and request_id is null and available<=clock_timestamp() for update;
 select * into strict a from welmity_admin.wa_campaign_reviews where id=j.review_id and owner_id=j.owner_id and campaign_id=j.campaign_id and recorded_at>clock_timestamp()-interval '365 days';
 select c.category into strict cat from welmity_admin.whatsapp_campaigns c join welmity_admin.wa_campaign_runs x on x.campaign_id=c.id
  where x.review_id=a.id and x.state='running' and x.due<=clock_timestamp() and c.revision=a.revision and c.template_id=a.template_id and c.template_revision=a.template_revision
  and (c.intended_at is null or ctl.scheduled) and (c.category='UTILITY' or ctl.marketing);
 if not exists(select from welmity_admin.wa_campaign_review_rows where review_id=a.id and recipient_id=j.recipient_id and payload is not null)
  or (select count(*) from welmity_admin.wa_campaign_jobs where campaign_id=j.campaign_id)>ctl.maximum
  or (select count(*) from welmity_admin.whatsapp_live_dispatch where campaign_job_id is not null and created_at>clock_timestamp()-interval '1 hour')>=ctl.per_hour
  or not exists(select from welmity_admin.whatsapp_live_inbox_control where singleton and enabled)
  or not exists(select from welmity_admin.whatsapp_live_callback_control where singleton and status_enabled)
  or not exists(select from welmity_admin.whatsapp_live_release_control where singleton and budget_enabled)
 then raise insufficient_privilege;end if;
 select * into strict t from welmity_admin.whatsapp_live_templates where id=a.template_id and revision=a.template_revision and seen_at between clock_timestamp()-interval '24 hours' and clock_timestamp() for share;
 if not exists(select from welmity_admin.wa_campaign_grants g join welmity_admin.whatsapp_live_template_versions v on v.template_id=g.template_id and v.revision=g.revision
  where g.owner_id=j.owner_id and g.template_id=t.id and g.binding=t.binding and g.version=a.grant_version and g.enabled and g.revision=t.revision and g.category=lower(cat)
  and v.snapshot @> '{"isolated":false,"status":"approved"}'::jsonb and v.snapshot->>'category'=g.category and v.snapshot#>>'{components,0,kind}'='twilio/text'
  and t.last_sync=(select id from welmity_admin.whatsapp_live_template_sync_events where binding=t.binding and outcome='success' order by started_at desc limit 1)
  and not exists(select from welmity_admin.wa_campaign_grants where owner_id=j.owner_id and template_id=t.id and version>g.version)) then raise insufficient_privilege;end if;
 select * into strict r from welmity_admin.whatsapp_live_recipients where id=j.recipient_id and not archived and recycled is null for update;
 if (cat='UTILITY' and (r.consent_state<>'granted' or (select state='granted' and evidence_ciphertext is not null from welmity_admin.whatsapp_live_recipient_consent_events where recipient_id=r.id order by revision desc limit 1) is not true))
  or (cat='MARKETING' and (select state='granted' and evidence_ciphertext is not null from welmity_admin.wa_preference_events where destination=r.phone_digest and purpose='marketing' order by recorded_at desc,id desc limit 1) is not true)
  or exists(select from (select distinct on(purpose) purpose,state from welmity_admin.wa_preference_events where destination=r.phone_digest order by purpose,recorded_at desc,id desc) p where state='blocked' and (purpose='all_block' or cat='MARKETING'))
  or exists(select from welmity_admin.whatsapp_live_dispatch where recipient_id=r.id and outcome in ('reserved','uncertain')) then raise insufficient_privilege;end if;
 select template_units into strict price from welmity_admin.whatsapp_live_monthly_budgets where month_start=date_trunc('month',now() at time zone 'Asia/Kolkata')::date and template_units=(a.evidence#>>'{summary,unit}')::integer;
 insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by,message_type,callback_correlation_digest,template_estimate,campaign_job_id)
 values(req,r.id,'campaign_template',t.content_sid,t.revision,j.owner_id,'template',proof,price,j.id);
 select id into cid from welmity_admin.whatsapp_live_conversations where recipient_id=r.id;
 if cid is null then insert into welmity_admin.whatsapp_live_conversations(recipient_id) values(r.id) returning id into cid;end if;
 insert into welmity_admin.whatsapp_live_messages(conversation_id,dispatch_request_id,direction,body_ciphertext,key_fingerprint,occurred_at) values(cid,req,'outbound',body,fp,clock_timestamp());
 update welmity_admin.wa_campaign_jobs set request_id=req,state='reserved',updated_at=clock_timestamp() where id=j.id;
end $$;
revoke all on function welmity_admin.wa_campaign_reserve(uuid,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_campaign_reserve(uuid,uuid,uuid,text,text,text) to welmity_admin_runtime;

-- No cross-owner job listing. Only return the owner of the next eligible work item.
create function welmity_admin.wa_campaign_next_owner() returns uuid language sql security definer set search_path='' as $$
 select j.owner_id from welmity_admin.wa_campaign_jobs j join welmity_admin.wa_campaign_runs x using(campaign_id)
 join welmity_admin.whatsapp_campaigns c on c.id=x.campaign_id join welmity_admin.users u on u.id=j.owner_id join welmity_admin.roles z on z.id=u.role_id
 cross join welmity_admin.wa_campaign_controls k
 where k.enabled and not k.stopped and (c.category='UTILITY' or k.marketing) and (c.intended_at is null or k.scheduled)
 and x.state in ('scheduled','queued','running') and x.due<=clock_timestamp() and j.available<=clock_timestamp()
 and (j.state='queued' or (j.state in ('leased','reserved') and j.expires<=clock_timestamp()))
 and u.active and not u.must_change_password and z.is_owner order by j.available,j.id limit 1
$$;
revoke all on function welmity_admin.wa_campaign_next_owner() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_campaign_next_owner() to welmity_admin_runtime;

-- Reuse verified callback ordering and SID binding. No second delivery ledger.
create function welmity_admin.wa_campaign_receipt() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid; final_state text;
begin
 update welmity_admin.wa_campaign_jobs set state=case when new.provider_status in ('failed','undelivered') then 'failed' else new.outcome end,
  error=case when new.outcome='uncertain' then 'uncertain' when new.outcome='failed' or new.provider_status in ('failed','undelivered') then 'provider_failure' end,
  updated_at=clock_timestamp() where id=new.campaign_job_id and request_id=new.request_id returning campaign_id into cid;
 -- A local rejection without a SID may still be eligible for bounded backoff.
 if cid is not null and (new.provider_message_sid is not null or new.outcome='uncertain')
  and not exists(select from welmity_admin.wa_campaign_jobs where campaign_id=cid and state in ('queued','leased','reserved')) then
  final_state:=case when exists(select from welmity_admin.wa_campaign_jobs where campaign_id=cid and state<>'accepted') then 'completed_with_failures' else 'completed' end;
  update welmity_admin.wa_campaign_runs set state=final_state where campaign_id=cid and state<>final_state and state in ('running','paused','completed','completed_with_failures');
 end if;
 return new;
end $$;
revoke all on function welmity_admin.wa_campaign_receipt() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger wa_campaign_receipt after update of outcome,provider_status on welmity_admin.whatsapp_live_dispatch for each row when(new.campaign_job_id is not null) execute function welmity_admin.wa_campaign_receipt();