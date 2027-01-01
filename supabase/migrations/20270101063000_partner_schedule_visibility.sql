begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='10s';
do $migration$
declare
 projection text;
 anchor constant text:='join site_index i on i.hospital=location_key';
begin
 perform pg_advisory_xact_lock(784392613);
 select prosrc into strict projection from pg_proc where oid='partner_private.request_windows(text,jsonb,boolean)'::regprocedure;
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>213 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101053000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'e4417e3d239f5678fecc3101320f60d4'
 or md5(projection)<>'6727c576fc615d3b16f9dfa4d7920802' or strpos(projection,anchor)=0
 then raise exception 'Unexpected partner schedule baseline';end if;

 -- site_index requires an EMS actor. Use the branch identity behind that view,
 -- retaining the authorized card set, provenance and all version predicates.
 projection:=replace(projection,anchor,'join welmity_network.identity_state i on i.hospital=a.hospital_slug');
 execute format($ddl$
  create or replace function partner_private.request_windows(location_key text,cards jsonb,practice boolean) returns jsonb
  language plpgsql stable security invoker set search_path=pg_catalog,partner_private,welmity_admin,welmity_network,pg_temp as $body$
  declare enriched jsonb;
  begin
   enriched := (%s);
   if jsonb_array_length(enriched) is distinct from jsonb_array_length(cards) then
    raise exception 'Incomplete schedule projection';
   end if;
   return enriched;
  end $body$
 $ddl$,projection);
end $migration$;
commit;