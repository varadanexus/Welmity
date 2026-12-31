begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>204 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101004000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'10564d13744ab236ea49e57f0999c718'
 or to_regclass('partner_private.credential') is null or to_regprocedure('welmity_admin.partner_portal(text,text,jsonb)') is null then raise exception 'Unexpected Partner Connect baseline';end if;
end $$;

-- Keep the existing portal, including its synthetic allowlist, as the sole permission gate.
alter function welmity_admin.partner_portal(text,text,jsonb) rename to partner_portal_204;
revoke all on function welmity_admin.partner_portal_204(text,text,jsonb) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.partner_portal(op text,token_hash text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare
 result jsonb; who uuid; branch text; area_key text; allowed text[]; metrics jsonb; history_rows jsonb;
 needle text:=lower(left(trim(coalesce(b->>'filter','')),100)); wanted text:=nullif(b->>'status','');
 skip_rows int:=greatest(0,least(10000,coalesce((b->>'offset')::int,0)));
 request_skip int:=greatest(0,least(10000,coalesce((b->>'requestsOffset')::int,0)));
begin
 result:=welmity_admin.partner_portal_204(op,token_hash,b);
 if result is null or result->>'mode' is distinct from 'representative' or op not in ('resume','read','save','submit','settings') then return result;end if;
 area_key:=result->>'page';branch:=result#>>'{scope,site}';
 select s.person into strict who from browser s where s.token=token_hash and s.expires>clock_timestamp() and s.idle>clock_timestamp()
 and s.person=(result#>>'{scope,principal}')::uuid;
 if area_key='account' then
  return result||jsonb_build_object('security',(select jsonb_build_object('activated',c.activated,'changed',c.changed,
   'mobile',case when c.verified is not null then '•••• '||right(c.mobile,4) end,'verified',c.verified,'expires',s.expires,'idle',s.idle)
   from browser s join credential c on c.person=s.person where s.token=token_hash and s.person=who));
 end if;
 if branch is null then return result;end if;
 allowed:=array(select jsonb_array_elements_text(result#>'{scope,rights}'))||array['contact'];
 if area_key='dashboard' then
  -- One bounded sample, explicitly flagged when the totals would be incomplete.
  select jsonb_build_object('more',count(*)>500,'pending',count(*) filter(where state='Submitted'),
   'corrections',count(*) filter(where state='Correction'),'drafts',count(*) filter(where state='Draft'),
   'approved',count(*) filter(where state='Approved'),'declined',count(*) filter(where state='Declined')) into metrics
   from (select state from latest where author=who and site=branch and area=any(allowed) order by happened desc limit 501)x;
  result:=result||jsonb_build_object('metrics',metrics);
  if 'profile'=any(allowed) and exists(select from profile where slug=branch) then
   if not coalesce((result->>'test')::boolean,false) then
    result:=result||jsonb_build_object('specialties',(select array_agg(distinct nullif(trim(v->>'specialty'),'')) filter(where nullif(trim(v->>'specialty'),'') is not null)
     from identity_state i join site_detail d using(id) cross join lateral jsonb_array_elements(d.clinical) v where i.hospital=branch and i.provenance='genuine'));
   end if;
   result:=result||jsonb_build_object('completed',(select count(*) from profile p cross join lateral jsonb_each_text(to_jsonb(p)) f
    where p.slug=branch and f.key in ('name','branch_name','hospital_type','address','city','state','country','website','description') and nullif(trim(f.value),'') is not null));
  end if;
 end if;
 if area_key='credentials' and 'profile'=any(allowed) and skip_rows>0 then
  result:=result||jsonb_build_object('credentials',(select jsonb_agg(x) from (select kind,category,issuer,status,expires_on,case when expires_on<current_date then 'Expired' when expires_on<=current_date+reminder_days then 'Renew soon' end alert from hospital_credentials where hospital_slug=branch and status<>'archived' order by expires_on limit 40 offset skip_rows)x));
 elsif area_key='contracts' and 'contracts'=any(allowed) and skip_rows>0 then
  result:=result||jsonb_build_object('agreements',(select jsonb_agg(x) from (select a.reference,a.agreement_type,a.execution,a.revision,s.phase,a.effective,a.expires,a.renewal,case when a.expires<current_date then 'Expired' when least(a.expires,a.renewal)<=current_date+60 then 'Renewal due' end alert from agreements a join agreement_steps s on s.agreement=a.id and s.revision=a.revision where a.party_key=branch and a.party_kind='Hospital' and a.provenance='genuine' and a.execution='Executed' order by a.expires limit 30 offset skip_rows)x));
 end if;
 if area_key in ('contact','profile','doctors','users','files','dashboard','reports') then
  if needle<>'' or wanted is not null or request_skip<>skip_rows then
   result:=result||jsonb_build_object('requests',(select jsonb_agg(x) from (
    select r.id,r.rev,r.area,r.state,r.happened,r.feedback,case when area_key=r.area then r.payload end payload,
     case when area_key=r.area then r.baseline end baseline,(select max(f.rev) from attachment f where f.id=r.id) file_revision
    from latest r where r.author=who and r.site=branch and r.area=any(allowed)
    and (r.area=area_key or area_key in ('dashboard','reports')) and (wanted is null or r.state=wanted)
    and strpos(lower(concat_ws(' ',r.area,r.state,r.feedback,r.payload->>'subject',r.payload->>'message',r.payload->>'document_title',r.payload->>'new_doctor_name',r.payload->>'work_email',r.payload->>'name')),needle)>0
    order by r.happened desc,r.id limit 25 offset request_skip)x));
  end if;
  if op='read' and nullif(b->>'history','') is not null then
   select jsonb_agg(x) into history_rows from (select r.state,r.feedback,r.happened from request_log r
    where r.author=who and r.site=branch and r.id=(b->>'history')::uuid and r.area=area_key and r.area=any(allowed)
    order by r.rev desc limit 20)x;
   result:=result||jsonb_build_object('timeline',history_rows);
  end if;
 end if;
 return result;
end $$;
revoke all on function welmity_admin.partner_portal(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.partner_portal(text,text,jsonb) to welmity_admin_runtime;
commit;