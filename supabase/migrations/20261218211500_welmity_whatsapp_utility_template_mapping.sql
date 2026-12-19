-- WELMITY WhatsApp live activation O2A (SID case corrected)
-- Maps five submitted operational Utility Content SIDs.
-- Does not enable live messaging and does not claim provider approval.

alter table welmity_admin.whatsapp_operational_templates
  drop constraint if exists whatsapp_operational_templates_provider_verified_check;

alter table welmity_admin.whatsapp_operational_templates
  disable trigger whatsapp_ops_template_revision;

update welmity_admin.whatsapp_operational_templates t
set content_sid=v.content_sid,
    provider_verified=false,
    revision=t.revision+1,
    updated_at=now()
from (values
 ('enquiry_acknowledgement','HX5ca7047dbeed20cee71b92546db5b1e6'),
 ('callback_coordination','HX7d31afa437bcf09d3a5e452429e5098a'),
 ('appointment_coordination','HXa2dc9be78cdf3073e044676f52cadef0'),
 ('travel_coordination','HXe581d15baf9a0ac398d3783d20182460'),
 ('partner_coordination','HX8f8b058f81b4618fe1c31c8e860cdfb8')
) as v(purpose,content_sid)
where t.purpose=v.purpose
  and (t.content_sid is distinct from v.content_sid or t.provider_verified is distinct from false);

alter table welmity_admin.whatsapp_operational_templates
  enable trigger whatsapp_ops_template_revision;

do $$
begin
 if (select count(*) from welmity_admin.whatsapp_operational_templates where content_sid is not null) <> 5 then
  raise exception 'Expected five mapped operational templates';
 end if;

 if exists(
  select 1
  from welmity_admin.whatsapp_operational_templates
  where content_sid !~ '^HX[0-9a-f]{32}$'
 ) then
  raise exception 'Invalid mapped Content SID format';
 end if;

 if exists(
  select 1
  from welmity_admin.whatsapp_operational_templates
  where provider_verified
 ) then
  raise exception 'Provider verification must remain false until Twilio approval is confirmed';
 end if;

 if exists(
  select 1
  from welmity_admin.whatsapp_operations_control
  where singleton
    and (
      live_enabled
      or incoming_enabled
      or real_contacts_enabled
      or mode <> 'locked'
      or planned_daily_limit <> 0
    )
 ) then
  raise exception 'WhatsApp production interlock must remain locked before template mapping';
 end if;
end $$;
