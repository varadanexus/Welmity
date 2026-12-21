create table welmity_admin.wa_campaign_values (
 owner_id uuid not null, campaign_id uuid not null, template_id uuid not null, revision integer not null,
 recipient_id uuid, variable smallint not null check(variable between 1 and 99), ciphertext text not null,
 updated_at timestamptz not null default clock_timestamp(),
 foreign key(owner_id,campaign_id) references welmity_admin.whatsapp_campaigns(owner_id,id) on delete cascade,
 foreign key(template_id,revision) references welmity_admin.whatsapp_live_template_versions(template_id,revision),
 unique nulls not distinct(campaign_id,template_id,revision,recipient_id,variable)
);
create table welmity_admin.wa_campaign_reviews (
 id uuid primary key, owner_id uuid not null, campaign_id uuid not null, revision integer not null,
 template_id uuid not null, template_revision integer not null, grant_version integer not null,
 evidence jsonb not null, ticket text not null, recorded_at timestamptz not null default clock_timestamp(),
 foreign key(owner_id,campaign_id) references welmity_admin.whatsapp_campaigns(owner_id,id),
 foreign key(owner_id,template_id,grant_version) references welmity_admin.wa_campaign_grants(owner_id,template_id,version),
 unique(owner_id,id)
);
create table welmity_admin.wa_campaign_review_rows (
 owner_id uuid not null, review_id uuid not null, recipient_id uuid not null references welmity_admin.whatsapp_live_recipients,
 reasons text[] not null, payload text, identity_token text not null,
 primary key(review_id,recipient_id), foreign key(owner_id,review_id) references welmity_admin.wa_campaign_reviews(owner_id,id),
 check((cardinality(reasons)=0)=(payload is not null))
);
do $$ declare t text;
begin
 foreach t in array array['wa_campaign_values','wa_campaign_reviews','wa_campaign_review_rows'] loop
  execute format('alter table welmity_admin.%I enable row level security',t);
  execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
  execute format('create policy campaign_owner on welmity_admin.%I to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting(''welmity.whatsapp_actor'',true))',t);
  execute format('grant select,insert on welmity_admin.%I to welmity_admin_runtime',t);
 end loop;
end $$;
grant delete on welmity_admin.wa_campaign_values to welmity_admin_runtime;