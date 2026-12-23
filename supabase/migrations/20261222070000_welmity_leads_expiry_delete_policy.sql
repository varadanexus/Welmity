-- Preserve the existing server-side expiry purge without granting broad delete.
drop policy if exists amity_live_enquiries_retention_delete on welmity_admin.amity_live_enquiries;
drop policy if exists amity_live_enquiries_expiry_delete on welmity_admin.amity_live_enquiries;
create policy amity_live_enquiries_expiry_delete on welmity_admin.amity_live_enquiries
 for delete to welmity_admin_runtime using (expires_at<=now());