-- L11B supplement. All identity, consent, dispatch and receipt anchors survive.
create table welmity_admin.wa_recovery (
 id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('contact','conversation','messages')),
 recipient uuid references welmity_admin.whatsapp_live_recipients, thread uuid references welmity_admin.whatsapp_live_conversations,
 actor uuid not null references welmity_admin.users, created timestamptz not null default clock_timestamp(), expires timestamptz not null,
 state text not null default 'recoverable' check(state in ('recoverable','restored','restricted','profile removed','content removed')),
 amount int not null default 1, check(recipient is not null or thread is not null));
create table welmity_admin.wa_lifecycle_settings(singleton boolean primary key check(singleton),days integer not null check(days between 1 and 365));
insert into welmity_admin.wa_lifecycle_settings values(true,30);
-- Independent, positive compliance clearance. No runtime writes. Absence means retained.
create table welmity_admin.wa_clearance(item uuid primary key references welmity_admin.wa_recovery, approved_until timestamptz,legal_hold boolean not null default true,dispute boolean not null default true,retain_until timestamptz not null default 'infinity');
create table welmity_admin.wa_storage_queue(attachment uuid primary key references welmity_admin.whatsapp_live_attachments, item uuid references welmity_admin.wa_recovery,state text not null check(state in ('shared','pending approval','failed','completed')),attempts integer not null default 0,changed timestamptz not null default now());
create table welmity_admin.wa_lifecycle_audit(id uuid primary key default gen_random_uuid(),actor uuid not null references welmity_admin.users,operation text not null,scope text not null,amount int not null,format text,outcome text not null,reason text,created timestamptz not null default clock_timestamp());
create table welmity_admin.wa_owner_denials(actor uuid references welmity_admin.users,permission text,primary key(actor,permission));
do $$ declare t text; begin
 foreach t in array array['wa_recovery','wa_clearance','wa_lifecycle_settings','wa_storage_queue','wa_lifecycle_audit','wa_owner_denials'] loop
 execute format('alter table welmity_admin.%I enable row level security',t);
 execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
 execute format('grant select on welmity_admin.%I to welmity_admin_runtime',t);
 execute format('create policy owner_only on welmity_admin.%I for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner())',t);
 end loop;
end $$;
grant insert on welmity_admin.wa_lifecycle_audit to welmity_admin_runtime;
create policy audit_owner on welmity_admin.wa_lifecycle_audit for insert to welmity_admin_runtime with check(welmity_admin.whatsapp_live_owner() and actor=current_setting('welmity.whatsapp_actor')::uuid);
create function welmity_admin.wa_can(p text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(welmity_admin.whatsapp_live_owner(),false) and p in ('export','bulk_export','notes','chat_export','attachments','delete_contact','delete_chat','delete_messages','restore','permanent','bin') and not exists(select from welmity_admin.wa_owner_denials where actor=nullif(current_setting('welmity.whatsapp_actor',true),'')::uuid and permission=p)
$$;
revoke all on function welmity_admin.wa_can(text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_can(text) to welmity_admin_runtime;
alter table welmity_admin.whatsapp_live_messages add column recycled uuid references welmity_admin.wa_recovery;
alter table welmity_admin.whatsapp_live_conversations add column recycled uuid references welmity_admin.wa_recovery;
alter table welmity_admin.whatsapp_live_recipients add column recycled uuid references welmity_admin.wa_recovery;
create index wa_message_recycled on welmity_admin.whatsapp_live_messages(recycled) where recycled is not null;
create policy active_message on welmity_admin.whatsapp_live_messages as restrictive for select to welmity_admin_runtime using(recycled is null);
create policy active_conversation on welmity_admin.whatsapp_live_conversations as restrictive for select to welmity_admin_runtime using(recycled is null);
create policy active_recipient on welmity_admin.whatsapp_live_recipients as restrictive for select to welmity_admin_runtime using(recycled is null);
create policy active_profile on welmity_admin.whatsapp_live_customer_profiles as restrictive for select to welmity_admin_runtime using(exists(select from welmity_admin.whatsapp_live_recipients r where r.id=recipient_id));
create policy active_attachment on welmity_admin.whatsapp_live_attachments as restrictive for select to welmity_admin_runtime using(exists(select from welmity_admin.whatsapp_live_messages m where m.id=message_id));
-- Return only the number envelope, never the saved profile of a removed recipient.
create function welmity_admin.wa_removed_phone(p uuid) returns table(phone_digest text,phone_ciphertext text,phone_suffix text,key_fingerprint text) language sql stable security definer set search_path='' as $$
 select phone_digest,phone_ciphertext,phone_suffix,key_fingerprint from welmity_admin.whatsapp_live_recipients where id=p and recycled is not null and welmity_admin.whatsapp_live_owner()
$$;
revoke all on function welmity_admin.wa_removed_phone(uuid) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_removed_phone(uuid) to welmity_admin_runtime;
create function welmity_admin.wa_lifecycle_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='whatsapp_live_dispatch' then
  if exists(select from welmity_admin.whatsapp_live_recipients r left join welmity_admin.whatsapp_live_conversations c on c.recipient_id=r.id where r.id=new.recipient_id and (r.recycled is not null or c.recycled is not null)) then raise insufficient_privilege;end if;
 elsif tg_table_name='whatsapp_live_customer_profiles' then
  if exists(select from welmity_admin.whatsapp_live_recipients r where r.id=new.recipient_id and r.recycled is not null) then raise insufficient_privilege;end if;
 elsif tg_op='INSERT' then
  if new.direction='inbound' then update welmity_admin.whatsapp_live_conversations set recycled=null where id=new.conversation_id and recycled is not null;end if;
 elsif old.recycled is not null and new.content_removed_at is not null and old.content_removed_at is null then
  if not exists(select from welmity_admin.wa_recovery b join welmity_admin.wa_clearance h on h.item=b.id where b.id=old.recycled and b.state in ('restricted','content removed') and b.expires<=now() and not h.legal_hold and not h.dispute and h.retain_until<=now() and h.approved_until>clock_timestamp() for update of h) then raise insufficient_privilege;end if;
  insert into welmity_admin.wa_storage_queue(attachment,item,state)
  select a.id,old.recycled,case when exists(select from welmity_admin.whatsapp_live_attachments x where x.drive_id=a.drive_id and x.id<>a.id) or exists(select from welmity_admin.whatsapp_outbound_uploads u where u.drive_id=a.drive_id and u.id<>a.id) then 'shared' else 'pending approval' end from welmity_admin.whatsapp_live_attachments a where a.message_id=old.id and a.drive_id is not null on conflict do nothing;
  if not exists(select from welmity_admin.whatsapp_live_messages m where m.recycled=old.recycled and m.content_removed_at is null) then
   update welmity_admin.wa_recovery set state='content removed' where id=old.recycled;
  end if;
 end if;return new;
end $$;
revoke all on function welmity_admin.wa_lifecycle_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger wa_dispatch_guard before insert on welmity_admin.whatsapp_live_dispatch for each row execute function welmity_admin.wa_lifecycle_guard();
create trigger wa_profile_guard before insert or update on welmity_admin.whatsapp_live_customer_profiles for each row execute function welmity_admin.wa_lifecycle_guard();
create trigger wa_message_guard after insert or update of content_removed_at on welmity_admin.whatsapp_live_messages for each row execute function welmity_admin.wa_lifecycle_guard();
-- Preserve original security-definer functions, adding explicit guards where RLS is bypassed.
do $$ declare f record; body text;old text;replacement text;begin
 for f in select oid,proname from pg_proc where pronamespace='welmity_admin'::regnamespace and proname in ('whatsapp_live_staff_threads','whatsapp_live_staff_thread','whatsapp_attachment_claim','whatsapp_attachment_audit','whatsapp_outbound_pull','whatsapp_attachment_enqueue') loop
  body:=pg_get_functiondef(f.oid);
  if f.proname like 'whatsapp_live_staff_thread%' then
   old:='not r.archived';replacement:='not r.archived and r.recycled is null and c.recycled is null';
   if f.proname='whatsapp_live_staff_thread' then
    if position('where conversation_id=c.id' in body)=0 then raise exception 'Unexpected staff projection';end if;
    body:=replace(body,'where conversation_id=c.id','where recycled is null and conversation_id=c.id');end if;
  else old:='m.content_removed_at is null';replacement:='m.content_removed_at is null and m.recycled is null';end if;
  if position(old in body)=0 then raise exception 'Unexpected function %',f.proname;end if;
  execute replace(body,old,replacement);
 end loop;
end $$;
create function welmity_admin.wa_change(op text,ids uuid[],chat uuid,days_in integer,session_hash text,confirmation text,why text) returns int language plpgsql security definer set search_path='' as $$
declare a uuid; deadline timestamptz; target uuid; rid uuid; cid uuid; bucket uuid; n int; total int:=0; row_bin welmity_admin.wa_recovery; rec welmity_admin.whatsapp_live_recipients; perm text;
begin
 if not coalesce(welmity_admin.whatsapp_live_owner(),false) then raise insufficient_privilege;end if;
 a:=current_setting('welmity.whatsapp_actor')::uuid;
 perm:=case when op in ('remove','remove_chat','archive','unarchive') then 'delete_contact' when op in ('clear','messages') then 'delete_messages' when op in ('chat','archive_chat','open_chat') then 'delete_chat' when op='restore' then 'restore' when op='period' then 'bin' when op='purge' then 'permanent' end;
 if perm is null or not coalesce(welmity_admin.wa_can(perm),false) or (op='remove_chat' and not welmity_admin.wa_can('delete_chat')) or (op in ('clear','messages','chat','remove_chat') and not welmity_admin.wa_can('delete_messages')) then raise insufficient_privilege;end if;
 if why is null or why not in ('privacy','duplicate','requested','housekeeping','mistake') or cardinality(ids) is null or cardinality(ids)>100 or (op<>'period' and cardinality(ids)<1) or (select count(distinct v) from unnest(ids) v)<>cardinality(ids) then raise sqlstate '22023';end if;
 if op='purge' then
  if confirmation is distinct from 'DELETE '||cardinality(ids) or not welmity_admin.wa_can('bin') or not exists(select from welmity_admin.sessions where token_hash=session_hash and user_id=a and created_at>clock_timestamp()-interval '5 minutes' and expires_at>clock_timestamp()) then raise insufficient_privilege;end if;
 elsif op in ('remove','remove_chat','messages','clear','chat') and confirmation is distinct from 'DELETE '||cardinality(ids) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(28412,0);perform pg_advisory_xact_lock(28410,77);
 select now()+make_interval(days=>days) into strict deadline from welmity_admin.wa_lifecycle_settings for update;
 if op='period' then update welmity_admin.wa_lifecycle_settings set days=days_in;total:=1;end if;
 if op='messages' then
  if chat is null or not exists(select from welmity_admin.whatsapp_live_conversations where id=chat and recycled is null for update) then raise sqlstate '22023';end if;
  insert into welmity_admin.wa_recovery(kind,thread,actor,expires,amount) values('messages',chat,a,deadline,cardinality(ids)) returning id into bucket;
  update welmity_admin.whatsapp_live_messages set recycled=bucket where id=any(ids) and conversation_id=chat and recycled is null and content_removed_at is null;
  get diagnostics total=row_count;if total<>cardinality(ids) then raise sqlstate '22023';end if;
 else
 foreach target in array ids loop
  rid:=null;cid:=null;
  if op in ('restore','purge') then
   select * into row_bin from welmity_admin.wa_recovery where id=target and state='recoverable' for update;
   if not found then raise sqlstate '22023';end if;
   if op='restore' then
    if row_bin.expires<=clock_timestamp() then raise sqlstate '22023';end if;
    update welmity_admin.whatsapp_live_recipients set recycled=null,revision=revision+1,updated_by=a,updated_at=now() where recycled=target;
    update welmity_admin.whatsapp_live_conversations set recycled=null where recycled=target;
    update welmity_admin.whatsapp_live_messages set recycled=null where recycled=target and content_removed_at is null;
    update welmity_admin.wa_recovery set state='restored' where id=target;
   else
    if row_bin.expires>now() or not exists(select from welmity_admin.wa_clearance where item=target and not legal_hold and not dispute and retain_until<=now() and approved_until>now() for update) then raise sqlstate 'PWL01';end if;
    if exists(select from welmity_admin.whatsapp_live_dispatch d where d.recipient_id=coalesce(row_bin.recipient,(select recipient_id from welmity_admin.whatsapp_live_conversations where id=row_bin.thread)) and (d.outcome not in ('accepted','failed') or (d.outcome='accepted' and coalesce(d.provider_status,'') not in ('delivered','read','failed','undelivered')))) then raise sqlstate 'PWL01'; end if;
    if row_bin.kind='contact' then
     perform 1 from welmity_admin.whatsapp_live_recipients where recycled=target and directory_key is null and consent_state<>'granted' for update;
     if not found then raise sqlstate 'PWL01';end if;
     delete from welmity_admin.whatsapp_live_customer_profiles where recipient_id=row_bin.recipient;
     update welmity_admin.whatsapp_live_recipients set details_ciphertext=null,updated_by=a,revision=revision+1,updated_at=now() where recycled=target;
    end if;
    update welmity_admin.wa_recovery set state=case when kind='contact' then 'profile removed' else 'restricted' end where id=target;
   end if;
   total:=total+1;continue;
  end if;
  if perm='delete_contact' then
   select * into rec from welmity_admin.whatsapp_live_recipients where id=target and recycled is null for update;
   if not found or rec.consent_state='granted' then raise sqlstate 'PWL02';end if;
   rid:=rec.id;
   if op in ('archive','unarchive') then
    update welmity_admin.whatsapp_live_recipients set archived=(op='archive'),updated_at=now(),updated_by=a,revision=revision+1 where id=rid;total:=total+1;continue;
   end if;
   insert into welmity_admin.wa_recovery(kind,recipient,actor,expires) values('contact',rid,a,deadline) returning id into bucket;
   update welmity_admin.whatsapp_live_recipients set recycled=bucket,updated_at=now(),updated_by=a,revision=revision+1 where id=rid;
   if op='remove_chat' then select id into cid from welmity_admin.whatsapp_live_conversations where recipient_id=rid and recycled is null for update;end if;
  else
   select id,recipient_id into cid,rid from welmity_admin.whatsapp_live_conversations where id=target and recycled is null for update;
   if not found then raise sqlstate '22023';end if;
   if op in ('archive_chat','open_chat') then
    perform welmity_admin.whatsapp_live_manage_conversation(cid,(select revision from welmity_admin.whatsapp_live_conversations where id=cid),'status',case when op='archive_chat' then 'archived' else 'open' end,null,null);total:=total+1;continue;
   end if;
  end if;
  if exists(select from welmity_admin.whatsapp_live_dispatch where recipient_id=rid and outcome in ('reserved','uncertain')) then raise sqlstate 'PWL01';end if;
  if cid is not null then
   insert into welmity_admin.wa_recovery(kind,thread,actor,expires) values(case when op='clear' then 'messages' else 'conversation' end,cid,a,deadline) returning id into bucket;
   update welmity_admin.whatsapp_live_messages set recycled=bucket where conversation_id=cid and recycled is null and content_removed_at is null;
   get diagnostics n=row_count;
   if op='clear' and n=0 then raise sqlstate '22023';end if;
   update welmity_admin.wa_recovery set amount=n where id=bucket;
   if op<>'clear' then update welmity_admin.whatsapp_live_conversations set recycled=bucket where id=cid;end if;
  end if;
  total:=total+1;
 end loop;
 end if;
 insert into welmity_admin.wa_lifecycle_audit(actor,operation,scope,amount,outcome,reason) values(a,op,perm,total,'applied',why);
 return total;
end $$;
revoke all on function welmity_admin.wa_change(text,uuid[],uuid,integer,text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_change(text,uuid[],uuid,integer,text,text,text) to welmity_admin_runtime;

-- Match the maintenance preview without exposing recycled rows or their keys.
create function welmity_admin.wa_released(item_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from welmity_admin.wa_recovery b join welmity_admin.wa_clearance h on h.item=b.id
 where b.id=item_id and b.state='restricted' and b.expires<=now() and not h.legal_hold and not h.dispute and h.retain_until<=now() and h.approved_until>now())
$$;
revoke all on function welmity_admin.wa_released(uuid) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.wa_retention_inventory() returns table(created_at timestamptz,content_removed_at timestamptz,direction text,dispatch_request_id uuid) language sql stable security definer set search_path='' as $$
 select m.created_at,m.content_removed_at,m.direction,m.dispatch_request_id from welmity_admin.whatsapp_live_messages m
 where welmity_admin.whatsapp_live_owner() and (m.recycled is null or welmity_admin.wa_released(m.recycled))
$$;
revoke all on function welmity_admin.wa_retention_inventory() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_retention_inventory() to welmity_admin_runtime;
do $$ declare f record; body text; old text:='where m.content_removed_at is null and m.created_at<p_cutoff';begin
 for f in select oid from pg_proc where pronamespace='welmity_admin'::regnamespace and proname in ('whatsapp_live_execute_retention','whatsapp_live_remove_content') loop
  body:=pg_get_functiondef(f.oid);
  if position(old in body)=0 then raise exception 'Unexpected retention function';end if;
  execute replace(body,old,old||' and (m.recycled is null or welmity_admin.wa_released(m.recycled))');
 end loop;
end $$;
