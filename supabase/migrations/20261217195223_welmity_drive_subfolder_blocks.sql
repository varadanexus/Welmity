-- G9C.1: deny-only subfolder overrides. No new access grants to documents.
-- Existing custom-session server sets welmity.drive_policy_reader transaction-locally
-- after authenticating a non-owner. Existing owner-only and department guards remain required.
alter table welmity_admin.drive_policy_plan
 add column subfolder_blocks jsonb not null default '[]'::jsonb
 check (jsonb_typeof(subfolder_blocks)='array' and jsonb_array_length(subfolder_blocks)<=200 and octet_length(subfolder_blocks::text)<=64000);

-- Invoker rights: existing private plan, folder mapping and active user/role RLS remain in force.
-- No reader context means the existing trusted owner/server routes keep their current access.
-- A reader context never grants access; the original department authorization must also pass.
create function welmity_admin.drive_subfolder_allowed(target_department text,target_id text,target_name text)
returns boolean language sql stable security invoker set search_path=pg_catalog as $fn$
 select case
   when coalesce(current_setting('welmity.drive_policy_reader',true),'')='' then true
   when target_id is null then target_name is null
   else exists (
    select 1 from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    cross join welmity_admin.drive_policy_plan p
    where u.id::text=current_setting('welmity.drive_policy_reader',true)
      and u.active and not u.must_change_password and not r.is_owner and p.singleton
      and exists (select 1 from welmity_admin.drive_folder_registry f
        where f.department_id=target_department and f.drive_id=target_id and f.folder_name=target_name)
      and not exists (
        select 1 from jsonb_array_elements(p.subfolder_blocks) as block(value)
        where not coalesce(jsonb_typeof(block.value)='object'
            and block.value->>'kind' in ('role','user')
            and block.value->>'subject' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            and block.value->>'folderId' ~ '^[a-zA-Z0-9_-]{10,160}$',false)
          or (block.value->>'folderId'=target_id and
            ((block.value->>'kind'='role' and block.value->>'subject'=u.role_id::text)
             or (block.value->>'kind'='user' and block.value->>'subject'=u.id::text)))
      )
   ) end;
$fn$;
revoke all on function welmity_admin.drive_subfolder_allowed(text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.drive_subfolder_allowed(text,text,text) to welmity_admin_runtime;

-- Restrictive policies AND with existing permissive runtime policies.
-- Every current delegated registry query (including counts/search/quick lists and direct IDs)
-- runs after delegatedDocument*Scope sets the reader context. No policies relaxed.
create policy drive_registry_subfolder_blocks on welmity_admin.drive_document_registry
 as restrictive for all to welmity_admin_runtime
 using (welmity_admin.drive_subfolder_allowed(folder_id,subfolder_id,subfolder_name))
 with check (welmity_admin.drive_subfolder_allowed(folder_id,subfolder_id,subfolder_name));
