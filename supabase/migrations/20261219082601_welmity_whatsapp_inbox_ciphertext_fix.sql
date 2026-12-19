alter table welmity_admin.whatsapp_live_messages
drop constraint whatsapp_live_messages_body_ciphertext_check;

alter table welmity_admin.whatsapp_live_messages
add constraint whatsapp_live_messages_body_ciphertext_check
check (
    length(body_ciphertext) between 63 and 32829
    and body_ciphertext ~ '^v1[.][0-9a-f]{24}[.]([0-9a-f]{2})+[.][0-9a-f]{32}$'
);
