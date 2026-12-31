begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
-- Extend both employee delta checks, not the authority of appointed administrators.
do $$
declare
 original text:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 anchor text:='welmity_admin.explicit_campaign_keys()';
 extra text[]:=array['hospitals.file-view','hospitals.file-upload','hospitals.file-replace','hospitals.file-download','hospitals.file-remove'];
 m text; ops text;
begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>197
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261231200000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '9cdb183b0e0e2e3d8dd78d8de4af4dd4'
 or md5(original) is distinct from '18a8dc0b63b3b679adc3e1a843d10d93' or cardinality(string_to_array(original,anchor))<>3
 then raise exception 'Unexpected employee access baseline'; end if;
 for m,ops in values
 ('hospital-outreach','create edit import export assign communicate convert archive'),
 ('hospital-partnerships','create edit negotiate assign commercial financial calculate review renew suspend terminate export history communicate'),
 ('hospital-agreements','create edit review history templates invite execute commercial documents activate renew terminate'),
 ('hospital-documents','upload preview download replace archive manage history highly-restricted')
 loop
  extra:=array_append(extra,'page:hospitals/'||m||'.open')||array(select m||'.'||op from unnest(string_to_array('read write selected '||ops,' ')) op);
 end loop;
 execute replace(original,anchor,anchor||format('||CASE WHEN root THEN %L::text[] ELSE ARRAY[]::text[] END',extra));
end $$;
commit;