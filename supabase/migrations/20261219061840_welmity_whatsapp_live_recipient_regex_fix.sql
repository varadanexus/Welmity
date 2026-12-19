alter table welmity_admin.whatsapp_live_recipients
  drop constraint if exists whatsapp_live_recipients_phone_ciphertext_check;

alter table welmity_admin.whatsapp_live_recipients
  add constraint whatsapp_live_recipients_phone_ciphertext_check
  check (phone_ciphertext ~ '^v2[.][0-9a-f]{24}[.][0-9a-f]{16,30}[.][0-9a-f]{32}$');

do $verify$
declare sample text := 'v2.' || repeat('a',24) || '.' || repeat('b',26) || '.' || repeat('c',32);
begin
  if not (sample ~ '^v2[.][0-9a-f]{24}[.][0-9a-f]{16,30}[.][0-9a-f]{32}$') then
    raise exception 'Ciphertext regex verification failed';
  end if;
end
$verify$;
