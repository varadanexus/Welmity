-- REVIEW ONLY. Not a migration. Owner approval and target/extension checks required.
-- HOLD: verify effective queue/Vault privileges, job ownership, retention, project isolation,
-- worker deadlines and no-cost headroom first. See WELMITY_SEARCH_RELEASE.md section 3.
-- Run as database owner only. Requires cron, net, extensions.hmac, vault. No secrets in SQL.
begin;
create table welmity_admin.search_delivery (
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 generation bigint not null default 0, dirty boolean not null default false,
 sent jsonb not null default '{}' check(jsonb_typeof(sent)='object'),
 due timestamptz not null default now(), failures int not null default 0,
 attempts int not null default 0, outcome int, lease uuid, wake_id uuid, deployment text
);
insert into welmity_admin.search_delivery default values;
revoke all on welmity_admin.search_delivery from public,anon,authenticated,welmity_admin_runtime;
alter table welmity_admin.search_delivery enable row level security;
grant select,update(dirty,sent,due,failures,attempts,outcome,lease,wake_id) on welmity_admin.search_delivery to welmity_admin_runtime;
create policy search_read on welmity_admin.search_delivery for select to welmity_admin_runtime using(true);
create policy search_worker on welmity_admin.search_delivery for update to welmity_admin_runtime using(enabled) with check(enabled);

-- Only the owner can enable. Coalesce statements, including bulk updates and deletes.
create function welmity_admin.search_queue(build text default null) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 update welmity_admin.search_delivery set dirty=true,generation=generation+1,
   deployment=coalesce(build,deployment) where enabled and (build is null or deployment is distinct from build);
  if found and exists(select from welmity_admin.search_delivery where failures<5 and attempts<5) then
   -- Catch scheduler failure separately so committed publication work remains dirty.
   begin
    if not exists(select from cron.job where jobname='welmity-search-wake' and username=current_user and active) then
     perform cron.schedule('welmity-search-wake','* * * * *','select welmity_admin.search_wake()');
    end if;
   exception when others then
    if build is not null then raise; end if;
    raise warning 'Search pending; owner must check scheduler and reconcile';
   end;
 end if;
end $$;
revoke all on function welmity_admin.search_queue(text) from public,anon,authenticated;
grant execute on function welmity_admin.search_queue(text) to welmity_admin_runtime;

create function welmity_admin.search_changed() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 begin perform welmity_admin.search_queue(null);
 exception when others then raise warning 'Search wake unavailable; reconcile after recovery'; end;
 return null;
end $$;
revoke all on function welmity_admin.search_changed() from public,anon,authenticated,welmity_admin_runtime;
create trigger search_guides after insert or update or delete or truncate on public.welmity_care_guides
 for each statement execute function welmity_admin.search_changed();
create trigger search_cms after insert or update or delete or truncate on public.welmity_cms_public
 for each statement execute function welmity_admin.search_changed();

create function welmity_admin.search_wake() returns void language plpgsql security definer set search_path=pg_catalog as $$
declare s welmity_admin.search_delivery; secret text; stamp text; nonce uuid:=gen_random_uuid(); sig text;
begin
 select * into strict s from welmity_admin.search_delivery for update;
  -- Let the final worker settle before deciding whether there is more work.
  if s.enabled and s.dirty and s.due>clock_timestamp() and s.failures<5 then return; end if;
  if not s.enabled or not s.dirty or s.attempts>=5 or s.failures>=5 then
  perform cron.unschedule('welmity-search-wake'); return;
 end if;
 update welmity_admin.search_delivery set attempts=attempts+1,wake_id=nonce,lease=null,due=now()+interval '2 minutes';
 begin
  select decrypted_secret into strict secret from vault.decrypted_secrets where name='welmity_search_signal';
  if secret !~ '^[a-f0-9]{64}$' then raise exception 'Missing signing key'; end if;
  stamp:=floor(extract(epoch from clock_timestamp())*1000)::bigint::text;
  sig:=encode(extensions.hmac('wake:'||nonce::text||':'||stamp,secret,'sha256'),'hex');
  perform net.http_post(url:='https://www.welmity.com/api/search-publication',body:='{}'::jsonb,
   headers:=jsonb_build_object('x-search-wake',nonce,'x-search-time',stamp,'x-search-signature',sig),timeout_milliseconds:=25000);
 exception when others then raise warning 'Search wake failed'; end;
end $$;
revoke all on function welmity_admin.search_wake() from public,anon,authenticated,welmity_admin_runtime;
commit;