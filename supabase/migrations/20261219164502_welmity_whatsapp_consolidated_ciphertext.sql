-- L9A: restore exact application E.164 ciphertext envelope (8-15 digits plus '+').
-- This is a new migration; do not modify previously applied history.
-- Single ALTER statement is atomic. An invalid legacy row fails closed.
alter table welmity_admin.whatsapp_live_recipients
 drop constraint whatsapp_live_recipients_phone_ciphertext_check,
 add constraint whatsapp_live_recipients_phone_ciphertext_check
 check(phone_ciphertext ~ '^v2[.][0-9a-f]{24}[.]([0-9a-f]{2}){9,16}[.][0-9a-f]{32}$');
