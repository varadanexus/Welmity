begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='15s';
do $$
begin
 if current_database()<>'postgres' or inet_server_port()<>5432 or
    (select system_identifier::text from pg_control_system())<>'7709920285411005668' or
    (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from 'c991cfd46333f621b8d76289cc62d737' or
    not exists(select from welmity_network.identity_state i join welmity_admin.doctor_master d on d.slug=i.doctor
     join welmity_admin.doctor_affiliations a on a.doctor_slug=d.slug join welmity_network.identity_state h on h.hospital=a.hospital_slug
     where i.id='73dcf040-3ec6-472b-8374-d9c40c352cfd' and i.provenance='synthetic' and d.doctor_number=1
     and a.id='892c6f5a-d9a2-4ac7-8576-dcc4051f5e80' and h.id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' and h.provenance='synthetic')
 then raise exception 'Doctor Connect target mismatch';end if;
end $$;

-- A delegation, not a second login. Only synthetic delegations may cross realms.
create table partner_private.doctor_access(
 subject uuid primary key references welmity_network.principal(id),
 person uuid not null unique references partner_private.login(person),
 member uuid references welmity_network.membership(id),
 member_revision integer, until_at timestamptz not null check(isfinite(until_at)),
 revoked_at timestamptz, version integer not null default 1,
 check((member is null and member_revision is null and subject=person) or
  (member is not null and member_revision is not null and subject<>person))
);
alter table partner_private.doctor_access enable row level security;
revoke all on partner_private.doctor_access from public,anon,authenticated,service_role,welmity_admin_runtime;

create function welmity_admin.doctor_access(op text, expected integer) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 employee uuid; target text; who uuid; account text; deadline timestamptz; rev integer;
 mid constant uuid:='4d061e68-f8e8-4bd8-98c9-8ba0d78a1355';
 link partner_private.doctor_access; professional uuid; enabled boolean;
begin
 select u.id into employee from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp()
 and u.active and not u.qa_account and not u.must_change_password and r.is_owner for share of s,u,r;
 if employee is null or op is null or op not in ('connect-status','connect-grant','connect-revoke') then return null; end if;
 perform pg_advisory_xact_lock(216,11);
 select i.doctor into target from welmity_network.identity_state i join welmity_admin.doctor_master d on d.slug=i.doctor
 where i.id='73dcf040-3ec6-472b-8374-d9c40c352cfd' and i.provenance='synthetic' and d.doctor_number=1 and i.portal='disabled';
 select g.principal,l.email,g.expires_at,m.revision into who,account,deadline,rev
 from partner_private.grants_live g join partner_private.login l on l.person=g.principal
 join partner_private.credential c on c.person=l.person join welmity_network.membership m on m.id=g.id
 where g.id=mid and l.test_site='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' and c.activated is not null and target is not null;
 select * into link from partner_private.doctor_access where member=mid for update;
 if op<>'connect-status' then
  if expected is distinct from coalesce(link.version,0) then return null;end if;
  if op='connect-grant' then
   if who is null or (link.subject is not null and link.person<>who) then return null;end if;
   if link.subject is null then
    insert into welmity_network.principal(realm,kind,doctor,provisioned_by,status)
     values('doctor','professional',target,employee,'active') returning id into professional;
    insert into partner_private.doctor_access(subject,person,member,member_revision,until_at)
     values(professional,who,mid,rev,least(deadline,clock_timestamp()+interval '24 hours')) returning * into link;
   else
    update partner_private.doctor_access set member_revision=rev,revoked_at=null,version=version+1,
     until_at=least(deadline,clock_timestamp()+interval '24 hours') where subject=link.subject returning * into link;
   end if;
  else
   update partner_private.doctor_access set revoked_at=clock_timestamp(),version=version+1
    where subject=link.subject and revoked_at is null returning * into link;
   if not found then return null;end if;
  end if;
  insert into welmity_admin.audit(actor_id,module,action,target) values(employee,'doctors',op,link.subject::text);
 end if;
 enabled:=link.revoked_at is null and link.until_at>clock_timestamp() and link.person=who and link.member_revision=rev
  and exists(select from welmity_network.principal p where p.id=link.subject and p.status='active' and p.doctor=target);
 return jsonb_build_object('login',account,'version',coalesce(link.version,0),'active',enabled is true,
  'expires',link.until_at,'revocable',link.subject is not null and link.revoked_at is null);
end $$;

create function welmity_admin.doctor_portal(key_hash text, destination text, context_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 access_row record; scopes jsonb:='[]'; pages text[]:=array['dashboard','notifications','account'];
 doctor_mode text; selected_id text; expiry timestamptz;
begin
 select b.expires,b.idle,l.display,l.test_site,x.until_at,p.kind,p.doctor,d.name,d.designation,d.doctor_number,
  i.id,i.provenance,i.portal,g.expires_at, x.member
 into access_row from partner_private.browser b join partner_private.login l on l.person=b.person
 join partner_private.doctor_access x on x.person=b.person
 join welmity_network.principal p on p.id=x.subject and p.realm='doctor' and p.status='active'
 left join welmity_network.identity_state i on i.doctor=p.doctor
 left join welmity_admin.doctor_master d on d.slug=p.doctor
 left join welmity_network.membership m on m.id=x.member and m.revision=x.member_revision
 left join partner_private.grants_live g on g.id=m.id and g.principal=b.person
 where b.token=key_hash and least(b.idle,b.expires,x.until_at)>clock_timestamp() and x.revoked_at is null
 and ((x.member is null and l.test_site is null and x.subject=b.person) or
  (x.member='4d061e68-f8e8-4bd8-98c9-8ba0d78a1355' and g.id is not null and l.test_site='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab'
   and exists(select from partner_private.credential c where c.person=b.person and c.activated is not null)));
 if not found then return null;end if;
 if access_row.member is not null and access_row.id='73dcf040-3ec6-472b-8374-d9c40c352cfd'
  and access_row.provenance='synthetic' and access_row.doctor_number=1 and access_row.portal='disabled' then
  doctor_mode:='test';
 elsif access_row.member is null and access_row.kind='applicant' then doctor_mode:='applicant';
 elsif access_row.member is null and access_row.kind='professional' and access_row.portal='enabled'
  and access_row.provenance='genuine' and welmity_network.doctor_ready(access_row.doctor) then doctor_mode:='professional';
 else return null;end if;
 if destination is null then return 'true'::jsonb;end if;
 if doctor_mode<>'applicant' then
  pages:=pages||array['profile','affiliations'];
  select coalesce(jsonb_agg(to_jsonb(t)),'[]') into scopes from (
   select a.id,concat_ws(' · ',h.name,nullif(h.branch_name,'')) as name,a.status
   from welmity_admin.doctor_affiliations a join welmity_network.identity_state site on site.hospital=a.hospital_slug
   join welmity_admin.hospital_master h on h.slug=site.hospital
   left join welmity_network.affiliation_decision f on f.id=a.id and f.affiliation_version=a.version
   where a.doctor_slug=access_row.doctor and ((doctor_mode='test' and a.id='892c6f5a-d9a2-4ac7-8576-dcc4051f5e80'
    and site.id=access_row.test_site and site.provenance='synthetic' and a.status in ('pending','confirmed'))
    or (doctor_mode='professional' and site.provenance='genuine' and a.status='confirmed' and f.state='confirmed'
     and daterange(a.starts_on,a.expires_on,'[]') @> current_date and welmity_network.site_ready(site.hospital)))
   order by h.name,a.id limit 100
  ) t;
  if exists(select from jsonb_array_elements(scopes) e where e->>'id'=context_id) then selected_id:=context_id;end if;
 end if;
 expiry:=least(access_row.expires,access_row.until_at,access_row.expires_at,clock_timestamp()+interval '30 minutes');
 update partner_private.browser set idle=least(expires,clock_timestamp()+interval '30 minutes')
 where token=key_hash and idle>clock_timestamp() and expires>clock_timestamp();
 if not found then return null;end if;
 return jsonb_strip_nulls(jsonb_build_object('mode',doctor_mode,'pages',pages,'scopes',scopes,'workspace',selected_id,
  'page',case when destination=any(pages) then destination else 'dashboard' end,'expires',expiry,
  'name',coalesce(access_row.name,access_row.display,'Doctor applicant'),'designation',access_row.designation,
  'reference','WLM-DR-'||lpad(access_row.doctor_number::text,greatest(6,length(access_row.doctor_number::text)),'0')));
end $$;
revoke all on function welmity_admin.doctor_portal(text,text,text),welmity_admin.doctor_access(text,integer) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.doctor_portal(text,text,text),welmity_admin.doctor_access(text,integer) to welmity_admin_runtime;
commit;