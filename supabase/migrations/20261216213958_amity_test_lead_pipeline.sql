alter table welmity_admin.amity_test_leads
  add column if not exists stage text not null default 'new' check(stage in ('new','attempted','contacted','qualified','options_shared','closed')),
  add column if not exists followup_on date,
  add column if not exists revision integer not null default 0 check(revision >= 0),
  add column if not exists stage_updated_at timestamptz not null default now(),
  add constraint amity_test_leads_closed_followup check(stage <> 'closed' or followup_on is null);
grant update(stage,followup_on,revision,stage_updated_at) on welmity_admin.amity_test_leads to welmity_admin_runtime;
create policy amity_test_leads_workflow_update on welmity_admin.amity_test_leads for update to welmity_admin_runtime using (true) with check (true);