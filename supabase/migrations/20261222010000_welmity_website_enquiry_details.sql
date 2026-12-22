-- Additive extension of the owner-only enquiry row. Existing expiry, RLS,
-- public references, status transitions and permissions remain unchanged.
alter table welmity_admin.amity_live_enquiries
  add column website_details jsonb,
  drop constraint amity_live_enquiries_consent_version_check,
  add constraint amity_live_enquiries_consent_version_check check (
    (website_details is null and consent_version = 'welmity-callback-v1') or
    (website_details is not null and consent_version = 'website-service-v1')
  ),
  add constraint website_details_shape check (
    website_details is null or (
      source = 'contact' and jsonb_typeof(website_details) = 'object'
      and website_details ?& array['service','category','department','page','preferences','consentVersion']
      and (website_details->>'consentVersion') is not distinct from 'website-service-v1'
      and jsonb_typeof(website_details->'preferences') = 'object'
      and octet_length(website_details::text) <= 24576
    )
  );