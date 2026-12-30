-- Stable display numbers, independent of network UUIDs and existing listing keys.
alter table welmity_admin.hospital_master
  add column hospital_number bigint generated always as identity unique;

create function welmity_network.keep_hospital_number() returns trigger
language plpgsql set search_path = pg_catalog as $$
begin
  if new.hospital_number is distinct from old.hospital_number then
    raise exception 'Hospital number cannot change';
  end if;
  return new;
end $$;
revoke all on function welmity_network.keep_hospital_number() from public;
create trigger hospital_number_fixed before update of hospital_number on welmity_admin.hospital_master
  for each row execute function welmity_network.keep_hospital_number();