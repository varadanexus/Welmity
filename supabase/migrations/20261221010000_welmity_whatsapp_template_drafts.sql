-- Local business content only. No mapping, messaging or catalogue write grants.
create table welmity_admin.whatsapp_template_drafts (
 id uuid primary key default gen_random_uuid(),
 binding text not null check(binding ~ '^[a-f0-9]{64}$'),
 owner_id uuid not null references welmity_admin.users(id),
 form jsonb not null check(jsonb_typeof(form)='object' and octet_length(form::text)<=32768 and
  form ?& array['name','language','category','body','kind','fields','buttons','header','footer'] and
  (form->>'category' in ('UTILITY','MARKETING') and form->>'kind' in ('twilio/text','whatsapp/card')) is true),
 revision integer not null default 1 check(revision>0),
 state text not null default 'draft' check(state in ('draft','deleted','creating','create_failed','create_unknown','created','approving','approval_failed','approval_unknown','submitted')),
 content_sid text check(content_sid ~ '^HX[a-f0-9]{32}$'),
 outcome text not null default 'saved' check(outcome in ('saved','deleted','reserved','created','accepted','refused','rate_limited','uncertain','reconciled','retryable')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(binding,content_sid),
 check((state in ('created','approving','approval_failed','approval_unknown','submitted'))=(content_sid is not null))
);
create index wa_draft_list on welmity_admin.whatsapp_template_drafts(binding,owner_id,updated_at desc) where state<>'deleted';
create unique index wa_draft_reserved_name on welmity_admin.whatsapp_template_drafts(binding,(form->>'name'))
 where state not in ('draft','deleted','create_failed');
create table welmity_admin.whatsapp_template_submission_events (
 draft_id uuid not null references welmity_admin.whatsapp_template_drafts(id),
 revision integer not null, actor_id uuid not null references welmity_admin.users(id),
 state text not null, outcome text not null, content_sid text,
 recorded_at timestamptz not null default clock_timestamp(), primary key(draft_id,revision)
);
alter table welmity_admin.whatsapp_template_drafts enable row level security;
alter table welmity_admin.whatsapp_template_submission_events enable row level security;
revoke all on welmity_admin.whatsapp_template_drafts,welmity_admin.whatsapp_template_submission_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_template_drafts,welmity_admin.whatsapp_template_submission_events to welmity_admin_runtime;
grant insert(binding,owner_id,form),update(form,state,outcome,content_sid) on welmity_admin.whatsapp_template_drafts to welmity_admin_runtime;
create policy draft_owner on welmity_admin.whatsapp_template_drafts for all to welmity_admin_runtime
 using(welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting('welmity.whatsapp_actor',true))
 with check(welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting('welmity.whatsapp_actor',true));
create policy submission_owner on welmity_admin.whatsapp_template_submission_events for select to welmity_admin_runtime
 using(welmity_admin.whatsapp_live_owner() and actor_id::text=current_setting('welmity.whatsapp_actor',true));

create function welmity_admin.wa_template_transition() returns trigger language plpgsql set search_path='' as $$
begin
 if (old.content_sid is not null and new.content_sid is distinct from old.content_sid)
 or (new.form<>old.form and not(old.state in ('draft','create_failed') and new.state='draft'))
 or not (case
  when old.state in ('draft','create_failed') then new.state in ('draft','deleted','creating')
  when old.state='creating' then new.state in ('create_failed','create_unknown','created','submitted')
  when old.state='create_unknown' then new.state in ('created','submitted')
  when old.state in ('created','approval_failed') then new.state in ('approving','submitted')
  when old.state='approving' then new.state in ('approval_failed','approval_unknown','submitted')
  when old.state='approval_unknown' then new.state='submitted'
  else false end) then raise exception 'Invalid draft transition'; end if;
 new.revision:=old.revision+1; new.updated_at:=clock_timestamp(); return new;
end $$;
create trigger wa_template_transition before update on welmity_admin.whatsapp_template_drafts for each row execute function welmity_admin.wa_template_transition();
create function welmity_admin.wa_template_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into welmity_admin.whatsapp_template_submission_events(draft_id,revision,actor_id,state,outcome,content_sid)
 values(new.id,new.revision,new.owner_id,new.state,new.outcome,new.content_sid);
 return new;
end $$;
create trigger wa_template_audit after insert or update on welmity_admin.whatsapp_template_drafts for each row execute function welmity_admin.wa_template_audit();
revoke all on function welmity_admin.wa_template_transition(),welmity_admin.wa_template_audit() from public,anon,authenticated,service_role,welmity_admin_runtime;