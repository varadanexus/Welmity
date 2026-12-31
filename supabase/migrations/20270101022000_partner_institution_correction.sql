begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>207 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101021000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'4b58272b5c8d12b7f31c70a3541eda5d'
 or to_regprocedure('welmity_admin.institution(text,text,jsonb)') is null then raise exception 'Unexpected M03.10.8.1 baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;

-- Partner Connect has its own browser session. Do not use EMS-only site_* views here:
-- those views intentionally require welmity.register_session and therefore hide every
-- external hospital scope. The existing institution membership gate remains authoritative.
create or replace function partner_private.institution_data(branch text,section text,practice boolean) returns jsonb language plpgsql stable security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare core jsonb; items jsonb; approved jsonb; provider_id uuid;
begin
 select i.id,jsonb_build_object('name',h.name,'branch_name',h.branch_name,'city',h.city,'state',h.state,'website',h.website,'description',h.description,'group_name',h.group_name,'address',h.address,'postal_code',i.postal_code,'country',i.country,'hospital_type',d.hospital_type,'zone',i.zone,'currency',i.currency,'jurisdiction',i.jurisdiction,'hospital_id','WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0'),'registration',i.registration,'partnership',i.partnership,'listing',i.listing,'verified',not practice and site_ready(branch),'published',not practice and released('hospital',branch),'version',h.version,'revision',i.revision,'detail',d.revision,'capacity',coalesce(d.capacity,'{}')||jsonb_build_object('beds',h.beds,'icu_beds',h.icu_beds,'facilities',h.facilities),'international',d.international,'clinical',d.clinical,'specialties',h.specialty_slugs)
 into strict provider_id,core from welmity_network.identity_state i join welmity_admin.hospital_master h on h.slug=i.hospital left join welmity_network.site_detail d on d.id=i.id
 where h.slug=branch and ((practice and i.provenance='synthetic' and i.portal='disabled' and i.id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab') or (not practice and i.provenance='genuine'));
 if not practice and section in ('legal','groups') then
  select jsonb_agg(x) into items from (select r.id as ref,o.name,o.kind,o.country,o.jurisdiction,o.registration_type,o.registry_key,lower(r.period) starts,upper(r.period) ends,r.period @> current_date current_link from welmity_network.relationship r join welmity_network.organization o on o.id=r.organization where r.site=branch and r.kind=case section when 'legal' then 'legal_entity' else 'group' end order by lower(r.period) desc,r.id limit 100)x;
 elsif section='representatives' and not practice then
  select jsonb_agg(x) into items from (select t.contact ref,d.name,d.email,d.phone,t.designation,t.category,t.department,t.responsibilities,d.revision from welmity_network.site_contact t join welmity_admin.directory_business_contacts d on d.id=t.contact where t.provider=provider_id and t.active and d.category='business' and d.status='active' and d.expires_at>now() order by d.name,d.id limit 100)x;
 elsif section in ('credentials','preview') and not practice then
  select jsonb_agg(x) into items from (select id ref,kind,category,issuer,case when section='credentials' then reference end reference,issued_on,valid_from,expires_on,status,version,case when expires_on<current_date then 'Expired' when expires_on<=current_date+reminder_days then 'Renewal due' end renewal from welmity_admin.hospital_credentials where hospital_slug=branch and (section='credentials' or (status='confirmed' and daterange(valid_from,expires_on,'[]') @> current_date)) order by expires_on desc nulls last,id limit 100)x;
 elsif section='clinical' then items:=core->'clinical';
 elsif section='profile' and not practice then
  select jsonb_agg(x) into items from (select u.display_name as manager,m.is_primary from welmity_network.manager_assignment m join welmity_admin.users u on u.id=m.employee where m.provider=provider_id and m.period @> current_date and u.active and not u.qa_account order by m.is_primary desc,m.id limit 12)x;
 end if;
 select jsonb_agg(x) into approved from (select distinct on (coalesce(nullif(q.payload->>'ref',''),q.id::text)) q.id,q.rev,q.payload,q.happened from partner_private.latest q where q.site=branch and q.area='Hospital:'||section and q.state='Approved' order by coalesce(nullif(q.payload->>'ref',''),q.id::text),q.happened desc limit 100)x;
 return jsonb_build_object('core',core,'items',coalesce(nullif(items,'null'),'[]'),'approved',coalesce(approved,'[]'));
end $$;
revoke all on function partner_private.institution_data(text,text,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;
commit;
