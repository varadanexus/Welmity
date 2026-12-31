begin;
set local statement_timeout='8s';
do $$ begin
 if exists(select from welmity_network.agreement_custody) or
  (select system_identifier::text from pg_control_system())<>'7709920285411005668' or
  (select count(*) from supabase_migrations.schema_migrations)<>193 or
    (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'280909246761b9374a1c26625c8ca2d2'
 then raise exception 'Unexpected custody baseline';end if;
end $$;

alter table welmity_admin.agreement_documents alter agreement drop not null,
 add column file_hospital text references welmity_admin.hospital_master(slug),
 add column file_partnership bigint references welmity_admin.hospital_partnerships(id),
 add column title text,add column category text,add column description text,
 add constraint document_origin check(
 (file_hospital is null and agreement is not null and file_partnership is null and title is null and category is null and description is null) or
 (file_hospital is not null and title is not null and length(btrim(title)) between 1 and 160 and category is not null and
 category in ('Agreement','MoU','NDA','Commercial agreement','Accreditation evidence','Hospital licence','Legal document','Other') and coalesce(length(description),0)<=1200));
alter table welmity_admin.agreement_document_versions alter agreement drop not null,alter agreement_revision drop not null,
 add constraint file_version_origin check((agreement is null)=(agreement_revision is null) and (agreement is not null or custody is not null));

-- Append-only reservations survive ambiguous network outcomes. No general Drive registry access.
create table welmity_admin.confidential_objects(
 id uuid primary key default gen_random_uuid(),actor uuid not null default welmity_admin.site_actor(),created_at timestamptz not null default clock_timestamp(),
 document bigint not null check(document>0),version int not null check(version>0),prior_revision int not null check(prior_revision>=0),
 hospital text not null,partnership bigint,agreement bigint,agreement_revision int,
 classification text not null,category text not null,sha256 text not null check(sha256~'^[0-9a-f]{64}$'),
 request_hash text not null check(request_hash~'^[0-9a-f]{64}$'),drive_object text unique not null check(drive_object~'^[a-zA-Z0-9_-]{10,200}$'),
 folder_object text not null check(folder_object~'^[a-zA-Z0-9_-]{10,200}$'),hospital_number bigint not null check(hospital_number>0),
 filename text not null check(length(filename) between 1 and 160),mime text not null check(mime in ('application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
 bytes int not null check(bytes between 1 and 2097152),unique(actor,request_hash),unique(id,sha256),
  check((agreement is null)=(agreement_revision is null)),unique(hospital,sha256)
);
alter table welmity_admin.confidential_objects enable row level security;
revoke all on welmity_admin.confidential_objects from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert(document,version,prior_revision,hospital,partnership,agreement,agreement_revision,classification,category,sha256,request_hash,drive_object,folder_object,hospital_number,filename,mime,bytes) on welmity_admin.confidential_objects to welmity_admin_runtime;
create policy file_lookup on welmity_admin.confidential_objects for select to welmity_admin_runtime using
 (welmity_admin.site_actor() is not null and current_setting('welmity.agreement_access',true)='allowed' and
 (actor=welmity_admin.site_actor() or exists(select from welmity_admin.agreement_document_versions v where v.custody=confidential_objects.id)));
create policy file_reserve on welmity_admin.confidential_objects for insert to welmity_admin_runtime with check
 (actor=welmity_admin.site_actor() and current_setting('welmity.agreement_access',true)='allowed' and current_setting('welmity.agreement_action',true) in ('register','fingerprint'));
create function welmity_admin.reserve_document_number() returns bigint language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if welmity_admin.site_actor() is null or current_setting('welmity.agreement_action',true) is distinct from 'register' then raise exception 'Not authorized';end if;
 return nextval(pg_get_serial_sequence('welmity_admin.agreement_documents','id'));
end $$;
revoke all on function welmity_admin.reserve_document_number() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.reserve_document_number() to welmity_admin_runtime;

-- Replace the empty, disabled legacy binding with a dedicated, non-public registry.
alter table welmity_network.agreement_custody drop constraint agreement_custody_registry_id_fkey,
 add constraint custody_object foreign key(registry_id,verified_sha256) references welmity_admin.confidential_objects(id,sha256),
 add constraint custody_identity check(id=registry_id),
 add column verified_by uuid not null,add column verified_at timestamptz not null default clock_timestamp(),
 add column parent_id text not null check(parent_id~'^[a-zA-Z0-9_-]{10,200}$'),
 drop constraint agreement_custody_check;
create unique index one_file_version on welmity_admin.agreement_document_versions(custody) where custody is not null;

create or replace function welmity_admin.agreement_record() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare op text:=current_setting('welmity.agreement_action',true); fingerprint text:=current_setting('welmity.agreement_digest',true);
 obj welmity_admin.confidential_objects%rowtype; n int; ar int; binding uuid;
begin
 if tg_table_name='agreements' then
  insert into welmity_admin.agreement_events(agreement,revision,actor,action,snapshot) values(new.id,new.revision,new.updated_by,op,to_jsonb(new));
 else
  if tg_op='UPDATE' and (new.agreement,new.file_hospital,new.file_partnership,new.title,new.category,new.description) is distinct from (old.agreement,old.file_hospital,old.file_partnership,old.title,old.category,old.description) then raise exception 'Immutable document linkage';end if;
  if tg_op='INSERT' or op='fingerprint' then
   if new.archived or (tg_op='UPDATE' and new.legal_hold) then raise exception 'Protected document';end if;
   select coalesce(max(version),0)+1 into n from welmity_admin.agreement_document_versions where document=new.id;
   if new.agreement is not null then select revision into strict ar from welmity_admin.agreements where id=new.agreement;end if;
   if new.file_hospital is not null then
    binding:=nullif(current_setting('welmity.file_verified',true),'')::uuid;
    select * into strict obj from welmity_admin.confidential_objects where id=binding and actor=welmity_admin.site_actor() and document=new.id and version=n and prior_revision=new.revision-1 and sha256=fingerprint and hospital=new.file_hospital and classification=new.classification and category=new.category and partnership is not distinct from new.file_partnership and agreement is not distinct from new.agreement and agreement_revision is not distinct from ar;
    if current_setting('welmity.agreement_access',true) is distinct from 'allowed' or obj.folder_object is distinct from current_setting('welmity.file_parent',true) or
       not exists(select from welmity_admin.hospital_master where slug=new.file_hospital and hospital_number=obj.hospital_number) or
       (new.file_partnership is not null and not exists(select from welmity_admin.hospital_partnerships where id=new.file_partnership and hospital_slug=new.file_hospital)) or
       (new.agreement is not null and not exists(select from welmity_admin.agreements where id=new.agreement and party_kind='Hospital' and party_key=new.file_hospital and partnership=new.file_partnership)) then raise exception 'Invalid confidential linkage';end if;
    insert into welmity_network.agreement_custody(id,registry_id,verified_sha256,verified_by,parent_id) values(binding,binding,fingerprint,new.updated_by,current_setting('welmity.file_parent',true));
    op:=case when tg_op='INSERT' then 'upload' else 'replace' end;
   end if;
  end if;
  insert into welmity_admin.agreement_document_events(document,revision,actor,action,snapshot) values(new.id,new.revision,new.updated_by,op,to_jsonb(new));
  if n is not null then
   insert into welmity_admin.agreement_document_versions(document,version,document_revision,agreement,agreement_revision,sha256,actor,custody)
    values(new.id,n,new.revision,new.agreement,ar,fingerprint,new.updated_by,binding);
  end if;
 end if;
 insert into welmity_admin.audit(actor_id,module,action,target) values(new.updated_by,case when tg_table_name='agreements' then 'hospital-agreements' else 'hospital-documents' end,op,new.reference);
 return new;
end $$;
create index document_access_history on welmity_admin.agreement_access((targets[1]),happened desc) where resource='hospital-documents' and operation in ('preview','download');
grant select on welmity_admin.agreement_access to welmity_admin_runtime;
create policy document_activity on welmity_admin.agreement_access for select to welmity_admin_runtime using
 (welmity_admin.site_actor() is not null and resource='hospital-documents' and operation in ('preview','download') and targets[1]=current_setting('welmity.file_history',true));
commit;