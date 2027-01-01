begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$
declare card text:=pg_get_functiondef('partner_private.doctor_card(text,uuid,boolean,boolean)'::regprocedure);
 directory text:=pg_get_functiondef('partner_private.practice_doctors(text,boolean,text,integer,text)'::regprocedure);
 dates text:=$a$daterange(a.starts_on,a.expires_on,'[]') @> current_date$a$;
 marker text:=$a$a.appointment->>'state'='TEST' and $a$;
 decision text:=$a$f.state='pending' and $a$;
 future text:=$a$a.starts_on>current_date and (a.expires_on is null or a.expires_on>=a.starts_on)$a$;
begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>211 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101040000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'0232b58575be646a194df2dc2bcd9484'
 or strpos(card,marker||decision||dates)=0 or strpos(directory,marker||dates)=0 or strpos(directory,$a$'environment','TEST'$a$)=0
 then raise exception 'Unexpected TEST schedule baseline';end if;
 -- Only the schedule view and schedule proposals request hours. Never change live readiness.
 execute replace(card,marker||decision||dates,marker||decision||'('||dates||' or (with_hours and '||future||'))');
 directory:=replace(directory,marker||dates,marker||'('||dates||' or (hours and '||future||'))');
 execute replace(directory,$a$'environment','TEST'$a$,$a$'environment','TEST','upcoming',(body->>'starts_on')::date>current_date$a$);
end $$;
commit;