-- G9C.2: deny-only operation overrides, added to the existing private policy singleton.
-- No new public access, grants to browser roles, or provider sharing changes.
alter table welmity_admin.drive_policy_plan add column subfolder_operation_denials jsonb not null default '[]'::jsonb
 check (jsonb_typeof(subfolder_operation_denials)='array' and jsonb_array_length(subfolder_operation_denials)<=200 and octet_length(subfolder_operation_denials::text)<=64000);

-- Invoker rights. A trusted authenticated server sets the reader GUC, never the browser.
-- Existing G9C.1 block function and department checks remain authoritative.
-- '*' is a compatibility fallback for older application deployments: any matching denial hides the entire folder.
create function welmity_admin.drive_subfolder_operation_allowed(target_department text,target_id text,target_name text,operation text)
returns boolean language sql stable security invoker set search_path=pg_catalog as $fn$
 select case
  when operation is null or operation not in ('*','view','download','upload','rename','move','copy','version','archive','restore','email') then false
  when coalesce(current_setting('welmity.drive_policy_reader',true),'')='' then true
  when not welmity_admin.drive_subfolder_allowed(target_department,target_id,target_name) then false
  when target_id is null then target_name is null
  else exists (
   select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   cross join welmity_admin.drive_policy_plan p
   where u.id::text=current_setting('welmity.drive_policy_reader',true)
     and u.active and not u.must_change_password and not r.is_owner and p.singleton
     and not exists (
       select 1 from jsonb_array_elements(p.subfolder_operation_denials) as denial(value)
       where not coalesce(jsonb_typeof(denial.value)='object'
         and denial.value=jsonb_build_object('kind',denial.value->>'kind','subject',denial.value->>'subject','folderId',denial.value->>'folderId','operation',denial.value->>'operation')
         and denial.value->>'kind' in ('role','user')
         and denial.value->>'subject' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and denial.value->>'folderId' ~ '^[a-zA-Z0-9_-]{10,160}$'
         and denial.value->>'operation' in ('view','download','upload','rename','move','copy','version','archive','restore','email'),false)
       or (denial.value->>'folderId'=target_id
         and ((denial.value->>'kind'='role' and denial.value->>'subject'=u.role_id::text)
           or (denial.value->>'kind'='user' and denial.value->>'subject'=u.id::text))
         and (operation='*' or denial.value->>'operation' in ('view',operation)
           or (operation in ('copy','move','version','email') and denial.value->>'operation'='download')
           or (operation='copy' and denial.value->>'operation'='upload')))
     )
  ) end;
$fn$;
revoke all on function welmity_admin.drive_subfolder_operation_allowed(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.drive_subfolder_operation_allowed(text,text,text,text) to welmity_admin_runtime;

-- Old runtime routes lack the transaction-local v2 marker and fail closed for any restricted subfolder.
-- New routes set it only after existing actor verification and explicitly enforce action filters.
create policy drive_registry_subfolder_operations on welmity_admin.drive_document_registry
 as restrictive for all to welmity_admin_runtime
 using (welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,case when current_setting('welmity.drive_subfolder_context',true)='v2' then 'view' else '*' end))
 with check (welmity_admin.drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,case when current_setting('welmity.drive_subfolder_context',true)='v2' then 'view' else '*' end));
