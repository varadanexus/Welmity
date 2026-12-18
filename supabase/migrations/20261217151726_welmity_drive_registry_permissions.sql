grant select, insert, update
on welmity_admin.drive_document_registry
to welmity_admin_runtime;

create policy drive_registry_runtime_select
on welmity_admin.drive_document_registry
for select
to welmity_admin_runtime
using (true);

create policy drive_registry_runtime_insert
on welmity_admin.drive_document_registry
for insert
to welmity_admin_runtime
with check (true);

create policy drive_registry_runtime_update
on welmity_admin.drive_document_registry
for update
to welmity_admin_runtime
using (true)
with check (true);
