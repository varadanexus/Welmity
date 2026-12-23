-- No anonymous SELECT policy. Return only a decision or a matching receipt.
create function welmity_admin.intake_decision(
 p_id uuid,p_name text,p_country text,p_method text,p_contact text,p_language text,
 p_relationship text,p_source text,p_consent text,p_details jsonb
) returns text language plpgsql security definer set search_path=pg_catalog as $$
declare receipt text;
begin
 if nullif(current_setting('welmity.lead_owner',true),'') is not null then
  raise exception 'Intake context required' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(784392621);
 select case when not e.qa_record and e.expires_at>now() and e.name=p_name and e.country=p_country
   and e.method=p_method and e.contact=p_contact and e.language=p_language
   and e.relationship=p_relationship and e.source=p_source and e.consent_version=p_consent
   and e.website_details is not distinct from p_details
  then coalesce(e.public_reference,e.reference::text) else 'conflict' end
 into receipt from welmity_admin.amity_live_enquiries e where e.request_id=p_id;
 if found then return receipt; end if;
 if exists(select from welmity_admin.amity_live_enquiries e where not e.qa_record
  and e.contact=p_contact and e.created_at>now()-interval '24 hours' offset 2) then
  return 'limit';
 end if;
 return 'new';
end $$;
revoke all on function welmity_admin.intake_decision(uuid,text,text,text,text,text,text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.intake_decision(uuid,text,text,text,text,text,text,text,text,jsonb) to welmity_admin_runtime;