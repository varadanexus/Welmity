-- Appended to the existing local fixture, before its transaction is rolled back.
\ir ../supabase/migrations/20261219103829_welmity_whatsapp_monthly_budget.sql
\ir ../supabase/migrations/20261219171339_welmity_whatsapp_dispatch_review.sql
\ir ../supabase/migrations/20261219172359_welmity_whatsapp_dispatch_correlation.sql
\ir ../supabase/migrations/20261220140000_welmity_whatsapp_outbound_media.sql
select gen_random_uuid() as upload_id \gset
select recipient_id as rid from welmity_admin.whatsapp_live_conversations where id=:'known_cid' \gset
update welmity_admin.whatsapp_live_conversations set last_verified_inbound_at=clock_timestamp(),last_verified_inbound_sid='SM'||lpad('1',32,'0') where id=:'known_cid' returning last_verified_inbound_at as inbound \gset
update welmity_admin.whatsapp_live_inbox_control set enabled=true,freeform_enabled=true where singleton;
update welmity_admin.whatsapp_live_release_control set outbound_enabled=true where singleton;
update welmity_admin.whatsapp_live_callback_control set status_enabled=true where singleton;
insert into welmity_admin.whatsapp_outbound_uploads(id,actor_id,conversation_id,mime,size_bytes,source_sha,state,drive_id,drive_parent,cipher_sha,wrapped_key,key_fingerprint)
values(:'upload_id',:'owner_id',:'known_cid','application/pdf',100,repeat('a',64),'ready','qaOutboundDrive','qaOutboundParent',repeat('c',64),'syntheticWrappedKey',repeat('d',64));
select set_config('welmity.whatsapp_actor','',true);
set local role welmity_admin_runtime;
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_uploads),'outbound uploads hidden without owner');
select pg_temp.expect(not has_function_privilege('anon','welmity_admin.whatsapp_outbound_pull(uuid,text,text)','EXECUTE'),'public role cannot use provider RPC');
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select welmity_admin.whatsapp_live_save_budget(date_trunc('month',now() at time zone 'Asia/Kolkata')::date,0,1,1,1);
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by,message_type,service_window_verified_at,callback_correlation_digest)
values(:'upload_id',:'rid','customer_service',null,null,:'owner_id','freeform',:'inbound',repeat('e',64));
select welmity_admin.whatsapp_live_store_outbound(:'upload_id','v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('c',64)) as out_mid \gset
select set_config('qa.upload',:'upload_id',true),set_config('qa.other_message',:'unknown_mid',true),set_config('qa.out_mid',:'out_mid',true);
do $$ begin
 begin perform welmity_admin.whatsapp_outbound_bind(current_setting('qa.upload')::uuid,current_setting('qa.other_message')::uuid,repeat('f',64));
 raise exception 'Cross-conversation bind succeeded'; exception when invalid_parameter_value then raise notice 'PASS: other conversation message cannot bind';end;
end $$;
select welmity_admin.whatsapp_outbound_bind(:'upload_id',:'out_mid',repeat('f',64));
select pg_temp.expect((select state='sent' and wrapped_key is null from welmity_admin.whatsapp_outbound_uploads where id=:'upload_id'),'only history retains the wrapped key');
do $$ begin
 begin perform welmity_admin.whatsapp_live_budget_check('freeform');raise exception 'Budget was not consumed';
 exception when sqlstate 'PWB05' then raise notice 'PASS: outbound uses shared monthly budget';end;
 begin perform welmity_admin.whatsapp_outbound_bind(current_setting('qa.upload')::uuid,current_setting('qa.out_mid')::uuid,repeat('f',64));raise exception 'Rebind succeeded';
 exception when invalid_parameter_value then raise notice 'PASS: send binding cannot be replayed';end;
end $$;
select pg_temp.expect(welmity_admin.whatsapp_attachment_audit(:'upload_id'),'outbound download uses existing owner audit');
reset role;
select set_config('welmity.whatsapp_actor','',true);
set local role welmity_admin_runtime;
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('0',64),'head')),'wrong proof denied');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_pull(gen_random_uuid(),repeat('f',64),'head')),'proof cannot retrieve another dispatch');
select pg_temp.expect((select mime='application/pdf' and size_bytes=100 and wrapped_key is null from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'head')),'HEAD gets only metadata without owner session');
select pg_temp.expect((select wrapped_key='syntheticWrappedKey' from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'check')),'valid provider GET can resolve private media');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'get')),'valid provider retrieval authorized');
reset role;
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_outbound_media_events where upload_id=:'upload_id' and event='provider_fetch'),'provider retrieval audited');
update welmity_admin.whatsapp_outbound_uploads set fetches=6 where id=:'upload_id';
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'head')),'retrieval quota enforced');
update welmity_admin.whatsapp_outbound_uploads set fetches=1,proof_until=clock_timestamp()-interval '1 second' where id=:'upload_id';
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'check')),'expired proof denied');
update welmity_admin.whatsapp_outbound_uploads set proof_until=clock_timestamp()+interval '5 minutes' where id=:'upload_id';
select welmity_admin.whatsapp_live_correlate_status(:'upload_id',repeat('e',64),repeat('1',64),'SM'||repeat('e',32),'read',repeat('9',64));
select pg_temp.expect((select provider_message_sid='SM'||repeat('e',32) from welmity_admin.whatsapp_live_messages where id=:'out_mid'),'correlated receipt links outbound media history');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'head')),'terminal receipts revoke provider access');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_live_dispatch),'one outbound dispatch reservation');

select set_config('welmity.whatsapp_actor',:'owner_id',true);
select gen_random_uuid() as orphan,gen_random_uuid() as active,gen_random_uuid() as missing,gen_random_uuid() as cleaner \gset
insert into welmity_admin.whatsapp_outbound_uploads(id,actor_id,conversation_id,mime,size_bytes,source_sha,state,created_at,drive_id,wrapped_key,lease_until)
values
 (:'orphan',:'owner_id',:'known_cid','application/pdf',100,repeat('a',64),'ready',clock_timestamp()-interval '1 hour','qaOrphanDrive','syntheticKey',null),
 (:'active',:'owner_id',:'known_cid','application/pdf',100,repeat('a',64),'cancelled',clock_timestamp()-interval '1 hour','qaActiveDrive',null,clock_timestamp()+interval '90 seconds'),
 (:'missing',:'owner_id',:'known_cid','application/pdf',100,repeat('a',64),'working',clock_timestamp()-interval '1 hour',null,null,clock_timestamp()-interval '6 minutes');
select pg_temp.expect(not has_function_privilege('authenticated','welmity_admin.whatsapp_outbound_cleanup_claim(uuid,boolean)','EXECUTE'),'cleanup RPC not available to public sessions');
update welmity_admin.whatsapp_outbound_uploads set created_at=clock_timestamp()-interval '2 hours' where id=:'upload_id';
set local role welmity_admin_runtime;
select pg_temp.expect((select id=:'orphan' from welmity_admin.whatsapp_outbound_cleanup_claim(:'cleaner',false)),'expired staged object claimed by owner');
select pg_temp.expect((select state='removed' and wrapped_key is null from welmity_admin.whatsapp_outbound_uploads where id=:'orphan'),'claim irreversibly removes staging key and send eligibility');
select pg_temp.expect(not welmity_admin.whatsapp_outbound_cleanup_finish(:'orphan',gen_random_uuid(),'cleanup_trashed'),'other cleanup lease cannot finish');
select pg_temp.expect(welmity_admin.whatsapp_outbound_cleanup_finish(:'orphan',:'cleaner','cleanup_deferred'),'drive-disabled cleanup records deferral');
select pg_temp.expect((select id=:'missing' from welmity_admin.whatsapp_outbound_cleanup_claim(:'cleaner',false)),'abandoned writer with elapsed grace is eligible');
select pg_temp.expect(welmity_admin.whatsapp_outbound_cleanup_finish(:'missing',:'cleaner','cleanup_no_file'),'no-file cleanup completes');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_cleanup_claim(:'cleaner',false)),'active writer, sent attachment and deferred object excluded');
select pg_temp.expect((select id=:'orphan' from welmity_admin.whatsapp_outbound_cleanup_claim(:'cleaner',true)),'trash-enabled worker can resume deferred object');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_cleanup_claim(gen_random_uuid(),true)),'concurrent claim cannot take a live cleanup lease');
select pg_temp.expect(welmity_admin.whatsapp_outbound_cleanup_finish(:'orphan',:'cleaner','cleanup_failed'),'cleanup failures durable and retry delayed');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_cleanup_claim(gen_random_uuid(),true)),'failed cleanup backoff enforced');
reset role;
select pg_temp.expect((select count(*)=3 from welmity_admin.whatsapp_live_attachments),'cleanup leaves inbound and outbound history intact');
update welmity_admin.whatsapp_live_dispatch set provider_status='sent' where request_id=:'upload_id';
update welmity_admin.whatsapp_outbound_uploads set fetches=4 where id=:'upload_id';
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'check')),'fifth GET may claim bytes');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'check')),'sixth GET may claim bytes');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'check')),'seventh GET cannot start Drive IO');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_outbound_pull(:'upload_id',repeat('f',64),'get')),'last claimed GET may finish within expiry');