-- Owner-only email preparation workspace. No provider secrets or delivery state.
create table welmity_admin.email_mailboxes (
 id uuid primary key, address text not null unique check(char_length(address)<=254 and address=lower(address) and address ~ '^[^[:space:]@]+@(welmity[.]com|varadanexus[.]com)$'),
 label text not null check(char_length(label) between 1 and 100), signature text not null default '' check(char_length(signature)<=1000),
 active boolean not null default true, revision integer not null default 0 check(revision>=0), updated_at timestamptz not null default now()
);
create table welmity_admin.email_preparations (
 id uuid primary key, kind text not null check(kind in ('draft','template')),
 mailbox_id uuid references welmity_admin.email_mailboxes(id), recipient text not null default '' check(char_length(recipient)<=254),
 subject text not null check(char_length(subject) between 1 and 200), body text not null default '' check(char_length(body)<=6000),
 state text not null default 'draft' check(state in ('draft','planned','archived')), planned_at timestamptz, starred boolean not null default false,
 revision integer not null default 0 check(revision>=0), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), expires_at timestamptz not null,
 check((kind='template' and mailbox_id is null and recipient='' and state<>'planned' and not starred) or (kind='draft' and mailbox_id is not null)),
 check((state='planned' and planned_at is not null and recipient<>'' and body<>'' and planned_at<expires_at) or (state<>'planned' and planned_at is null)),
 check(expires_at<=created_at+case when kind='template' then interval '365 days' else interval '30 days' end)
);
create index email_preparations_expiry on welmity_admin.email_preparations(expires_at);
create index email_preparations_updated on welmity_admin.email_preparations(updated_at desc);
alter table welmity_admin.email_mailboxes enable row level security;
alter table welmity_admin.email_preparations enable row level security;
revoke all on welmity_admin.email_mailboxes,welmity_admin.email_preparations from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.email_mailboxes to welmity_admin_runtime;
grant select,insert,delete on welmity_admin.email_preparations to welmity_admin_runtime;
grant update(label,signature,active,revision,updated_at) on welmity_admin.email_mailboxes to welmity_admin_runtime;
grant update(mailbox_id,recipient,subject,body,state,planned_at,starred,revision,updated_at,expires_at) on welmity_admin.email_preparations to welmity_admin_runtime;
create policy email_mailboxes_runtime on welmity_admin.email_mailboxes for all to welmity_admin_runtime using(true) with check(true);
create policy email_preparations_runtime on welmity_admin.email_preparations for all to welmity_admin_runtime using(true) with check(true);
