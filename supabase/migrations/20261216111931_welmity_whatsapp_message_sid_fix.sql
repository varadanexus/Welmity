alter table welmity_admin.admin_mobile_challenges
drop constraint admin_mobile_challenges_provider_message_sid_check;

alter table welmity_admin.admin_mobile_challenges
add constraint admin_mobile_challenges_provider_message_sid_check
check (provider_message_sid ~ '^(SM|MM)[a-fA-F0-9]{32}$');
