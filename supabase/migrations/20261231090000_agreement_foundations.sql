begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ declare original text:=pg_get_functiondef('welmity_admin.ems_limits_v1(uuid,jsonb)'::regprocedure); amended text;
begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>192
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261231060000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from 'f8d3b0c53648fba3396f2cacba53130d'
 then raise exception 'Agreement baseline mismatch'; end if;
 amended:=replace(original,'''hospital-partnerships'',''hospital-commercial''','''hospital-partnerships'',''hospital-agreements'',''hospital-documents'',''hospital-commercial''');
 if md5(original)<>'6e12478163020ee14d2fcd76703298d3' or amended=original then raise exception 'Unexpected EMS policy'; end if;
 execute amended;
end $$;

create table welmity_admin.agreements(
 id bigint generated always as identity primary key,
 reference text generated always as ('WLM-AGR-'||lpad(id::text,greatest(6,length(id::text)),'0')) stored unique,
 party_kind text not null check(party_kind in ('Hospital','Doctor','Referral partner','Travel vendor','Corporate')),
 party_key text not null, partnership bigint references welmity_admin.hospital_partnerships(id), commercial_revision integer,
 foreign key(partnership,commercial_revision) references welmity_admin.partnership_terms(partnership,revision),
 check((party_kind='Hospital')=(partnership is not null) and (commercial_revision is null or partnership is not null)),
 provenance text not null, agreement_type text not null, legal_entity text not null, counterparty_entity text not null, scope text not null,
 relationship text not null check(relationship in ('Original','Renewal','Amendment','Termination')),
 parent bigint references welmity_admin.agreements(id), check((relationship='Original')=(parent is null) and parent<id),
 effective date, expires date, renewal date, check(effective<=expires and renewal<=expires),
 preparation text not null check(preparation in ('Draft','Prepared')),
 review text not null default 'Pending' check(review in ('Pending','Reviewed','Returned')),
 signing text not null default 'Disabled' check(signing='Disabled'), execution text not null default 'Not executed' check(execution='Not executed'),
 signatories jsonb not null check(jsonb_typeof(signatories)='array' and jsonb_array_length(signatories) between 1 and 12),
 evidence_reference uuid check(evidence_reference is null),revision integer not null default 1,
 updated_by uuid not null default welmity_admin.site_actor(),updated_at timestamptz not null default now()
);
create index agreements_link on welmity_admin.agreements(partnership,commercial_revision);
create table welmity_admin.agreement_documents(
 id bigint generated always as identity primary key,
 reference text generated always as ('WLM-DOC-'||lpad(id::text,greatest(6,length(id::text)),'0')) stored unique,
 agreement bigint not null references welmity_admin.agreements(id),
 classification text not null check(classification in ('Public','Internal','Restricted','Confidential','Highly restricted')),
 retain_until date, legal_hold boolean not null default false,archived boolean not null default false,
 revision integer not null default 1,updated_by uuid not null default welmity_admin.site_actor(),updated_at timestamptz not null default now()
);
create index agreement_document_link on welmity_admin.agreement_documents(agreement);
-- Private integration seam only. No existing Drive file is a trusted confidential object.
create table welmity_network.agreement_custody(
 id uuid primary key default gen_random_uuid(), registry_id uuid unique not null references welmity_network.drive_document_registry(id),
 verified_sha256 text not null check(verified_sha256 ~ '^[0-9a-f]{64}$'),check(false)
);
alter table welmity_network.agreement_custody enable row level security;
revoke all on welmity_network.agreement_custody from public,anon,authenticated,service_role,welmity_admin_runtime;
create table welmity_admin.agreement_events(
 agreement bigint references welmity_admin.agreements(id), revision integer,actor uuid not null, happened timestamptz not null default clock_timestamp(),
 action text not null,snapshot jsonb not null,primary key(agreement,revision)
);
create table welmity_admin.agreement_document_versions(
 document bigint references welmity_admin.agreement_documents(id),version integer,document_revision integer not null,agreement bigint not null,agreement_revision integer not null,
 foreign key(agreement,agreement_revision) references welmity_admin.agreement_events(agreement,revision),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'), custody uuid references welmity_network.agreement_custody(id),
 executed boolean not null default false check(not executed),actor uuid not null,created_at timestamptz not null default clock_timestamp(),
 primary key(document,version),unique(document,sha256),unique(document,document_revision)
);
create table welmity_admin.agreement_document_events(
 document bigint references welmity_admin.agreement_documents(id),revision integer,actor uuid not null,happened timestamptz not null default clock_timestamp(),
 action text not null,snapshot jsonb not null,primary key(document,revision)
);
alter table welmity_admin.agreement_document_versions add foreign key(document,document_revision) references welmity_admin.agreement_document_events(document,revision);
create table welmity_admin.agreement_access(
 actor uuid not null default welmity_admin.site_actor(),happened timestamptz not null default clock_timestamp(),
 resource text not null,operation text not null,targets text[] not null check(cardinality(targets)<=26)
);
create function welmity_admin.agreement_guard() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 new.updated_by:=welmity_admin.site_actor();new.updated_at:=clock_timestamp();
 if tg_op='INSERT' then new.revision:=1;else
  if new.id<>old.id then raise exception 'Immutable reference'; end if;
  new.revision:=old.revision+1;
 end if;
 if tg_table_name='agreements' then
  if tg_op='UPDATE' and (new.party_kind,new.party_key,new.provenance,new.partnership,new.commercial_revision,new.relationship,new.parent)
    is distinct from (old.party_kind,old.party_key,old.provenance,old.partnership,old.commercial_revision,old.relationship,old.parent) then raise exception 'Immutable linkage';end if;
  if new.party_kind<>'Hospital' or not exists(select 1 from welmity_admin.hospital_partnerships p join welmity_admin.site_index i on i.hospital=p.hospital_slug where p.id=new.partnership and p.hospital_slug=new.party_key and i.provenance=new.provenance) then raise exception 'Unavailable party';end if;
  if new.parent is not null and not exists(select 1 from welmity_admin.agreements a where a.id=new.parent and a.partnership=new.partnership and a.provenance=new.provenance) then raise exception 'Invalid relationship';end if;
 else
  if tg_op='UPDATE' and (old.archived or new.agreement<>old.agreement or new.classification<>old.classification or old.legal_hold and not new.legal_hold or old.retain_until is not null and (new.retain_until is null or new.retain_until<old.retain_until)) then raise exception 'Protected document';end if;
  if new.archived and (new.legal_hold or new.retain_until>=current_date) then raise exception 'Protected document';end if;
 end if;
 return new;
end $$;
create function welmity_admin.agreement_record() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare op text:=current_setting('welmity.agreement_action',true); fingerprint text:=current_setting('welmity.agreement_digest',true);
begin
 if tg_table_name='agreements' then
  insert into welmity_admin.agreement_events(agreement,revision,actor,action,snapshot) values(new.id,new.revision,new.updated_by,op,to_jsonb(new));
 else
  insert into welmity_admin.agreement_document_events(document,revision,actor,action,snapshot) values(new.id,new.revision,new.updated_by,op,to_jsonb(new));
  if tg_op='INSERT' or op='fingerprint' then
   if new.archived or (tg_op='UPDATE' and new.legal_hold) then raise exception 'Protected document';end if;
   insert into welmity_admin.agreement_document_versions(document,version,document_revision,agreement,agreement_revision,sha256,actor)
    select new.id,coalesce((select max(version) from welmity_admin.agreement_document_versions where document=new.id),0)+1,new.revision,a.id,a.revision,fingerprint,new.updated_by from welmity_admin.agreements a where a.id=new.agreement;
  end if;
 end if;
 insert into welmity_admin.audit(actor_id,module,action,target) values(new.updated_by,case when tg_table_name='agreements' then 'hospital-agreements' else 'hospital-documents' end,op,new.reference);
 return new;
end $$;
revoke all on function welmity_admin.agreement_guard(),welmity_admin.agreement_record() from public,anon,authenticated,service_role,welmity_admin_runtime;
do $$ declare t text;begin
 foreach t in array array['agreements','agreement_documents','agreement_events','agreement_document_events','agreement_document_versions','agreement_access'] loop
  execute format('alter table welmity_admin.%I enable row level security',t);
  execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
  if t='agreement_access' then
   execute 'grant insert(resource,operation,targets) on welmity_admin.agreement_access to welmity_admin_runtime';
   execute 'create policy access_log on welmity_admin.agreement_access for insert to welmity_admin_runtime with check(actor=welmity_admin.site_actor())';
  else
   execute format('grant select on welmity_admin.%I to welmity_admin_runtime',t);
   execute format('create policy agreement_session on welmity_admin.%I for select to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null and current_setting(''welmity.agreement_access'',true)=''allowed'')',t);
  end if;
  if t in ('agreements','agreement_documents') then
   execute format('grant insert,update on welmity_admin.%I to welmity_admin_runtime',t);
   execute format('create policy agreement_write on welmity_admin.%I to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null and current_setting(''welmity.agreement_action'',true) in (''create'',''edit'',''review'',''register'',''fingerprint'',''protect'',''archive''))',t);
   execute format('create trigger agreement_guard before insert or update on welmity_admin.%I for each row execute function welmity_admin.agreement_guard()',t);
   execute format('create trigger agreement_record after insert or update on welmity_admin.%I for each row execute function welmity_admin.agreement_record()',t);
  end if;
 end loop;
end $$;
commit;