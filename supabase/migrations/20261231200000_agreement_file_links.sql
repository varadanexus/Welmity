-- Content equality is a lookup, not a hospital-wide identity. Keep actor/request,
-- document/hash, version and Drive custody uniqueness intact.
create index confidential_content on welmity_admin.confidential_objects(hospital,sha256);
alter table welmity_admin.confidential_objects drop constraint confidential_objects_hospital_sha256_key;
create table welmity_admin.agreement_file_links(
 agreement bigint not null, revision integer not null, frozen integer,
 document bigint not null, version integer not null,
 purpose text not null check(purpose in ('Draft agreement','Supporting document','Signed agreement','Execution evidence')),
 actor uuid not null default welmity_admin.site_actor(), created_at timestamptz not null default clock_timestamp(),
 primary key(agreement,document,version,revision,purpose),
 foreign key(agreement,revision) references welmity_admin.agreement_events(agreement,revision),
 foreign key(agreement,frozen) references welmity_admin.agreement_steps(agreement,revision),
 foreign key(document,version) references welmity_admin.agreement_document_versions(document,version),
 check(frozen is not null or purpose not in ('Signed agreement','Execution evidence'))
);
alter table welmity_admin.agreement_file_links enable row level security;
revoke all on welmity_admin.agreement_file_links from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert(agreement,revision,frozen,document,version,purpose) on welmity_admin.agreement_file_links to welmity_admin_runtime;
create policy link_read on welmity_admin.agreement_file_links for select to welmity_admin_runtime using(welmity_admin.site_actor() is not null and current_setting('welmity.agreement_access',true)='allowed');
create policy link_write on welmity_admin.agreement_file_links for insert to welmity_admin_runtime with check(
 actor=welmity_admin.site_actor() and current_setting('welmity.agreement_access',true)='allowed' and exists(
 select from welmity_admin.agreements a join welmity_admin.agreement_documents d on d.file_hospital=a.party_key
 join welmity_admin.agreement_document_versions v on v.document=d.id
 left join welmity_admin.agreement_steps s on s.agreement=a.id and s.revision=a.revision
 where a.id=agreement_file_links.agreement and a.revision=agreement_file_links.revision and a.party_kind='Hospital'
 and s.frozen is not distinct from agreement_file_links.frozen and d.id=agreement_file_links.document and not d.archived
 and v.version=agreement_file_links.version and v.custody is not null
 and (agreement_file_links.purpose not in ('Signed agreement','Execution evidence') or s.phase in ('Ready for signing','Awaiting signatures'))));

-- Project only the signature labels for the verified, transaction-scoped invitation.
create function welmity_admin.signing_labels(ticket_hash text) returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select jsonb_agg(jsonb_build_object('identity',p->>'identity','authority',p->>'authority') order by n)
 from welmity_admin.agreement_invites i join welmity_admin.agreements a on a.id=i.agreement
 join welmity_admin.agreement_steps s on s.agreement=a.id and s.revision=a.revision
 cross join lateral jsonb_array_elements(a.signatories) with ordinality labels(p,n)
 where i.token=current_setting('welmity.invitation',true) and i.ticket=ticket_hash and i.verified>now()-interval '20 minutes'
 and i.state='Pending' and i.expires>now() and s.phase='Awaiting signatures' and s.frozen=i.frozen and s.digest=i.digest
$$;
revoke all on function welmity_admin.signing_labels(text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.signing_labels(text) to welmity_admin_runtime;

-- Replace only the evidence predicate. Preserve the transition, immutable packet and signature guards.
do $$ declare original text:=pg_get_functiondef('welmity_admin.execution_guard()'::regprocedure); amended text;
begin
 amended:=replace(original,$old$v.agreement=new.id and v.custody is not null and not d.archived and v.agreement_revision=old.revision$old$,$new$
 v.custody is not null and not d.archived and d.file_hospital=new.party_key and v.version::text=curr.packet#>>'{proof,version}'
 and curr.frozen::text=curr.packet#>>'{proof,frozen}' and curr.digest=curr.packet#>>'{proof,digest}'
 and exists(select from welmity_admin.confidential_objects o where o.id=v.custody and o.mime='application/pdf')
 and (exists(select from welmity_admin.agreement_file_links l where l.agreement=new.id and l.document=v.document and l.version=v.version and l.frozen=curr.frozen and l.purpose in ('Signed agreement','Execution evidence'))
 or (v.agreement=new.id and not exists(select from welmity_admin.agreement_file_links l where l.agreement=new.id and l.document=v.document and l.version=v.version)
 and exists(select from welmity_admin.agreement_steps r where r.agreement=new.id and r.revision=v.agreement_revision and r.frozen=curr.frozen and r.phase in ('Ready for signing','Awaiting signatures'))))$new$);
 if amended=original then raise exception 'Unexpected execution guard';end if;
 execute amended;
end $$;