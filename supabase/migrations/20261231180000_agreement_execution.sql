-- Additive evidence ledger; never backfill or mutate historical snapshots.
set local statement_timeout='8s';
set local lock_timeout='3s';
alter table welmity_admin.agreements drop constraint agreements_signing_check,drop constraint agreements_execution_check,
 add constraint agreement_method check(signing in ('Disabled','Manual','Electronic','External digital')),
 add constraint agreement_result check(execution in ('Not executed','Executed') and (execution='Not executed' or signing<>'Disabled'));
create table welmity_admin.agreement_steps(
 agreement bigint references welmity_admin.agreements, revision int, phase text not null check(phase in ('Draft','Under preparation','Ready for signing','Awaiting signatures','Executed','Active','Suspended','Terminated','Superseded','Cancelled')),
 frozen int, digest text check(digest ~ '^[a-f0-9]{64}$'), packet jsonb not null, reason text not null,
 actor uuid not null default welmity_admin.site_actor(), happened timestamptz not null default clock_timestamp(),
 primary key(agreement,revision), foreign key(agreement,revision) references welmity_admin.agreement_events(agreement,revision) deferrable initially deferred,
 check((digest is null)=(frozen is null)));
create table welmity_admin.agreement_templates(
 series uuid,version int check(version>0),title text not null,body text not null,
 actor uuid not null default welmity_admin.site_actor(), happened timestamptz not null default clock_timestamp(),primary key(series,version));
create table welmity_admin.agreement_invites(
 token text primary key check(token ~ '^[a-f0-9]{64}$'),agreement bigint not null, frozen int not null,slot int not null check(slot between 0 and 11),
 digest text not null,body text not null,person jsonb not null, actor uuid not null default welmity_admin.site_actor(),
 issued timestamptz not null default clock_timestamp(),expires timestamptz not null default now()+interval '72 hours',
 state text not null default 'Pending' check(state in ('Pending','Signed','Declined','Revoked','Expired')),
 code text,sent timestamptz, sends int not null default 0, attempts int not null default 0, verified timestamptz, ticket text,
 decided timestamptz,evidence jsonb,foreign key(agreement,frozen) references welmity_admin.agreement_steps(agreement,revision));
create unique index agreement_slot on welmity_admin.agreement_invites(agreement,frozen,slot) where state in ('Pending','Signed');
create index agreement_invite_history on welmity_admin.agreement_invites(agreement,issued desc);
do $$ declare t text;begin
 foreach t in array array['agreement_steps','agreement_templates','agreement_invites'] loop
  execute format('alter table welmity_admin.%I enable row level security',t);
  execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
  execute format('grant select,insert on welmity_admin.%I to welmity_admin_runtime',t);
  execute format('create policy employee on welmity_admin.%I to welmity_admin_runtime using (welmity_admin.site_actor() is not null and current_setting(''welmity.agreement_access'',true)=''allowed'') with check(actor=welmity_admin.site_actor() and current_setting(''welmity.agreement_access'',true)=''allowed'')',t);
 end loop;
end $$;
grant update(state,code,sent,sends,attempts,verified,ticket,decided,evidence) on welmity_admin.agreement_invites to welmity_admin_runtime;
create policy withdraw on welmity_admin.agreement_invites for update to welmity_admin_runtime using(welmity_admin.site_actor() is not null and current_setting('welmity.agreement_access',true)='allowed') with check(welmity_admin.site_actor() is not null and state in ('Revoked','Expired'));
create policy recipient_read on welmity_admin.agreement_invites for select to welmity_admin_runtime using(token=current_setting('welmity.invitation',true));
create policy recipient_reply on welmity_admin.agreement_invites for update to welmity_admin_runtime using(token=current_setting('welmity.invitation',true) and state='Pending' and expires>clock_timestamp()) with check(token=current_setting('welmity.invitation',true) and state in ('Pending','Signed','Declined'));
create function welmity_admin.invite_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='UPDATE' and old.state<>'Pending' then raise exception 'Decision already recorded'; end if;
 if new.state not in ('Revoked','Expired') and not exists(
  select from welmity_admin.agreements a join welmity_admin.agreement_steps s on (s.agreement,s.revision)=(a.id,a.revision)
  join welmity_admin.directory_business_contacts d on d.id::text=new.person->>'contact'
  join welmity_admin.hospital_partnerships p on p.id=a.partnership and d.id=any(p.representatives)
  where a.id=new.agreement and a.provenance='genuine' and a.signing='Electronic' and s.phase='Awaiting signatures'
  and s.frozen=new.frozen and s.digest=new.digest and s.packet->>'body'=new.body and a.signatories->new.slot=new.person
  and new.expires>clock_timestamp() and (a.expires is null or a.expires>=current_date) and p.stage not in ('Terminated','Expired')
  and d.status='active' and d.category='business' and d.expires_at>now() and d.permission='coordination' and d.method='email'
  and lower(d.email)=new.person->>'email' and d.name=new.person->>'identity'
  and (s.packet->>'order'='Parallel' or new.slot=(select count(*) from welmity_admin.agreement_invites i where i.agreement=a.id and i.frozen=s.frozen and i.state='Signed' and i.slot<new.slot))
 ) then raise exception 'Invalid assignment'; end if;
 if new.state in ('Signed','Declined') and (new.verified is null or new.verified<clock_timestamp()-interval '20 minutes' or new.decided is null or new.evidence is null) then raise exception 'Verification required';end if;
 return new;
end $$;
revoke all on function welmity_admin.invite_guard() from public,anon,authenticated,service_role;
create trigger invite_guard before insert or update on welmity_admin.agreement_invites for each row execute function welmity_admin.invite_guard();

create function welmity_admin.execution_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare prev welmity_admin.agreement_steps; curr welmity_admin.agreement_steps;
begin
 if tg_op='UPDATE' then
  select * into prev from welmity_admin.agreement_steps where agreement=new.id and revision=old.revision;
  if prev.phase='Cancelled' or (prev.frozen is not null and
    (to_jsonb(new)-array['revision','updated_at','updated_by','execution']) is distinct from (to_jsonb(old)-array['revision','updated_at','updated_by','execution'])) then raise exception 'Frozen revision';end if;
 end if;
 select * into curr from welmity_admin.agreement_steps where agreement=new.id and revision=new.revision;
 if curr.agreement is null then
  if prev.agreement is not null or new.signing<>'Disabled' or new.execution<>'Not executed' then raise exception 'Missing agreement evidence';end if;
  return null;
 end if;
 if prev.frozen is not null and ((prev.frozen,prev.digest,prev.packet-'proof') is distinct from (curr.frozen,curr.digest,curr.packet-'proof') or (prev.packet?'proof' and prev.packet is distinct from curr.packet)) then raise exception 'Signing packet changed';end if;
 if not (case coalesce(prev.phase,'Draft')
  when 'Draft' then curr.phase in ('Draft','Under preparation','Ready for signing','Cancelled')
  when 'Under preparation' then curr.phase in ('Draft','Under preparation','Ready for signing','Cancelled')
  when 'Ready for signing' then curr.phase in ('Awaiting signatures','Cancelled')
  when 'Awaiting signatures' then curr.phase in ('Executed','Cancelled')
  when 'Executed' then curr.phase in ('Active','Terminated','Superseded')
  when 'Active' then curr.phase in ('Suspended','Terminated','Superseded')
  when 'Suspended' then curr.phase in ('Active','Terminated','Superseded') else false end) then raise exception 'Invalid lifecycle';end if;
 if (new.execution='Executed')<>(curr.phase in ('Executed','Active','Suspended','Terminated','Superseded')) then raise exception 'Invalid execution';end if;
 if curr.phase='Executed' then
  if curr.frozen is null or not exists(select from welmity_admin.agreement_document_versions v join welmity_admin.agreement_documents d on d.id=v.document where v.agreement=new.id and v.custody is not null and not d.archived and v.agreement_revision=old.revision and v.sha256=curr.packet#>>'{proof,sha256}' and v.document::text=curr.packet#>>'{proof,id}') then raise exception 'Missing file evidence';end if;
  if new.signing='Electronic' and (select count(*) from welmity_admin.agreement_invites i where i.agreement=new.id and i.frozen=curr.frozen and i.digest=curr.digest and i.state='Signed')<>jsonb_array_length(new.signatories) then raise exception 'Signatures outstanding';end if;
 end if;
 return null;
end $$;
revoke all on function welmity_admin.execution_guard() from public,anon,authenticated,service_role;
create constraint trigger execution_guard after insert or update on welmity_admin.agreements deferrable initially deferred for each row execute function welmity_admin.execution_guard();

-- Retain all existing partnership guards and event recording; narrow the activation exception.
do $$ declare original text:=pg_get_functiondef('welmity_admin.partnership_record()'::regprocedure); amended text;
begin
 amended:=replace(original,$old$new.stage='Active' and old.stage<>'Active'$old$,$new$(new.stage='Active' and old.stage<>'Active' and not (
 operation='activate' and old.stage='Agreement execution pending' and cardinality(new.managers)>0 and cardinality(new.representatives)>0
 and (new.starts is null or new.starts<=current_date) and (new.expires is null or new.expires>=current_date)
 and exists(select from welmity_admin.agreements a join welmity_admin.agreement_steps s on (s.agreement,s.revision)=(a.id,a.revision)
 join welmity_admin.partnership_terms t on (t.partnership,t.revision)=(a.partnership,a.commercial_revision)
 join welmity_admin.hospital_master h on h.slug=a.party_key join welmity_admin.site_index i on i.hospital=h.slug
 where a.partnership=new.id and a.reference=current_setting('welmity.partnership_event')::jsonb->>'agreement'
 and s.phase='Active' and a.execution='Executed' and a.provenance='genuine' and i.provenance='genuine' and i.registration='registered'
 and not i.verification_hold and h.verified_at is not null and h.verified_version=h.version and cardinality(i.missing)=0
 and a.effective<=current_date and (a.expires is null or a.expires>=current_date) and t.state='Awaiting execution'
 and t.terms->>'starts'<=current_date::text and coalesce(nullif(t.terms->>'expires',''),'9999-12-31')>=current_date::text
 and not exists(select from welmity_admin.partnership_terms n where n.partnership=new.id and n.arrangement=t.arrangement and n.version>t.version))
 ))$new$);
 if amended=original then raise exception 'Partnership guard mismatch';end if;
 execute amended;
end $$;