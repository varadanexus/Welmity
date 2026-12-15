-- PROPOSAL ONLY. Apply only after explicit approval. Synthetic workflow testing; no patient data.
create table public.welmity_test_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('Navigation test','Appointment workflow test','Travel workflow test','Partner workflow test')),
  created_at timestamptz not null default now()
);
alter table public.welmity_test_requests enable row level security;
revoke all on table public.welmity_test_requests from public, anon, authenticated;
grant select (id,kind,created_at) on public.welmity_test_requests to authenticated;
grant insert (kind) on public.welmity_test_requests to authenticated;
create policy "Approved testers read own requests" on public.welmity_test_requests for select to authenticated using (
  (select auth.uid()) = user_id and (select auth.jwt()->'app_metadata'->>'welmity_preview') = 'true'
);
create policy "Approved testers create own requests" on public.welmity_test_requests for insert to authenticated with check (
  (select auth.uid()) = user_id and (select auth.jwt()->'app_metadata'->>'welmity_preview') = 'true'
);
create index welmity_test_requests_owner_created on public.welmity_test_requests(user_id,created_at desc);
-- No public read/write, update or delete grants. Only approved test accounts can create records.
-- Administrators must provision accounts and set app_metadata via an authorized admin tool, never user_metadata.;
