-- Fix stale constraint left by the partially-applied final WhatsApp migration.
-- AES-GCM ciphertext length varies with E.164 phone length.
alter table welmity_admin.whatsapp_live_recipients
  drop constraint if exists whatsapp_live_recipients_phone_ciphertext_check;

alter table welmity_admin.whatsapp_live_recipients
  add constraint whatsapp_live_recipients_phone_ciphertext_check
  check (phone_ciphertext ~ '^v2\\.[0-9a-f]{24}\\.[0-9a-f]{16,30}\\.[0-9a-f]{32}$');

do $check$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid=c.conrelid
    join pg_namespace n on n.oid=t.relnamespace
    where n.nspname='welmity_admin'
      and t.relname='whatsapp_live_recipients'
      and c.conname='whatsapp_live_recipients_phone_ciphertext_check'
      and pg_get_constraintdef(c.oid) like '%{16,30}%'
  ) then
    raise exception 'WhatsApp live ciphertext constraint verification failed';
  end if;
end
$check$;
