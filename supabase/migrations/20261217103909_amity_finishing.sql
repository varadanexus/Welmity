-- Add a display reference for new enquiries without changing canonical UUIDs or older references.
create sequence welmity_admin.amity_enquiry_reference_seq as bigint start with 100001 no cycle;
revoke all on sequence welmity_admin.amity_enquiry_reference_seq from public,anon,authenticated,service_role;
grant usage on sequence welmity_admin.amity_enquiry_reference_seq to welmity_admin_runtime;
alter table welmity_admin.amity_live_enquiries add column public_reference text unique;
alter table welmity_admin.amity_live_enquiries alter column public_reference set default ('WEL-ENQ-' || extract(year from now() at time zone 'Asia/Kolkata')::integer::text || '-' || nextval('welmity_admin.amity_enquiry_reference_seq'::regclass)::text);
-- No changes to existing UUIDs, retention, RLS, or table privileges.
