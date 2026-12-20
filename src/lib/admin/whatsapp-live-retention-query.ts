// Use ingestion/storage timestamp rather than provider-supplied occurrence time.
// An outbound row is a preview candidate only if dispatch has a terminal outcome.
export const retentionSql=`with policy as (
 select retention_days as days,retention_revision as revision,retention_manual_allowed as manual_allowed,
 (not enabled and not freeform_enabled and not retention_removal_enabled) as inbox_ready,
 date_trunc('milliseconds',statement_timestamp()) as as_of,
 date_trunc('milliseconds',statement_timestamp())-make_interval(hours=>retention_days*24) as cutoff
 from welmity_admin.whatsapp_live_inbox_control where singleton
), inventory as (
 select count(*) filter(where m.content_removed_at is null)::int as total,
 count(*) filter(where m.content_removed_at is not null)::int as removed,
 count(*) filter(where m.content_removed_at is null and m.created_at<p.cutoff)::int as expired,
 count(*) filter(where m.content_removed_at is null and m.created_at<p.cutoff and m.direction='inbound')::int as inbound_candidates,
 count(*) filter(where m.content_removed_at is null and m.created_at<p.cutoff and m.direction='outbound'
  and (d.outcome='failed' or (d.outcome='accepted' and d.provider_status in ('delivered','read','failed','undelivered'))))::int as outbound_candidates
 from policy p cross join welmity_admin.wa_retention_inventory() m
 left join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id
)
select p.days,p.revision,p.as_of,p.cutoff,p.manual_allowed,
 (p.inbox_ready
 and exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and not outbound_enabled and not inbound_enabled and not real_contacts_enabled)
 and exists(select 1 from welmity_admin.whatsapp_live_callback_control where singleton and not inbound_enabled and not status_enabled)) as maintenance_ready,i.total,i.removed,i.expired,i.inbound_candidates,i.outbound_candidates,
 i.expired-i.inbound_candidates-i.outbound_candidates as held,
 (select max(recorded_at) from welmity_admin.whatsapp_live_retention_events) as last_changed
from policy p cross join inventory i
where welmity_admin.whatsapp_live_owner()`;
