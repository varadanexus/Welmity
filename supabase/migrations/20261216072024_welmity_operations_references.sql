-- Synthetic operations only. Preserve existing references; all new references are generated in PostgreSQL.
-- One concurrency-safe sequence across the three modules. Gaps are normal (including rollback).
create sequence welmity_admin.ops_reference_seq as bigint minvalue 1 maxvalue 99999999 start with 1 no cycle;
revoke all on sequence welmity_admin.ops_reference_seq from public, anon, authenticated;
grant usage on sequence welmity_admin.ops_reference_seq to welmity_admin_runtime;

alter table welmity_admin.ops_enquiries drop constraint ops_enquiries_test_code_check,
 add constraint ops_enquiries_test_code_check check (test_code ~ '^TEST-([0-9]{4,12}|ENQ-[0-9]{6,8})$');
alter table welmity_admin.ops_cases drop constraint ops_cases_test_code_check,
 add constraint ops_cases_test_code_check check (test_code ~ '^TEST-([0-9]{4,12}|CASE-[0-9]{6,8})$');
alter table welmity_admin.ops_referrals drop constraint ops_referrals_test_code_check,
 add constraint ops_referrals_test_code_check check (test_code ~ '^TEST-([0-9]{4,12}|REF-[0-9]{6,8})$');

create function welmity_admin.assign_ops_reference() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
declare prefix text; serial_text text;
begin
 if TG_TABLE_SCHEMA <> 'welmity_admin' then raise exception 'Unexpected reference schema'; end if;
 if TG_OP = 'UPDATE' then
  if new.test_code is distinct from old.test_code then raise exception 'Test reference is immutable'; end if;
  return new;
 end if;
 case TG_TABLE_NAME
  when 'ops_enquiries' then prefix := 'TEST-ENQ-';
  when 'ops_cases' then prefix := 'TEST-CASE-';
  when 'ops_referrals' then prefix := 'TEST-REF-';
  else raise exception 'Unexpected reference table';
 end case;
 serial_text := nextval('welmity_admin.ops_reference_seq'::regclass)::text;
 new.test_code := prefix || lpad(serial_text, greatest(6, length(serial_text)), '0');
 return new;
end;
$$;
revoke all on function welmity_admin.assign_ops_reference() from public, anon, authenticated;
grant execute on function welmity_admin.assign_ops_reference() to welmity_admin_runtime;
create trigger ops_enquiries_reference before insert or update of test_code on welmity_admin.ops_enquiries for each row execute function welmity_admin.assign_ops_reference();
create trigger ops_cases_reference before insert or update of test_code on welmity_admin.ops_cases for each row execute function welmity_admin.assign_ops_reference();
create trigger ops_referrals_reference before insert or update of test_code on welmity_admin.ops_referrals for each row execute function welmity_admin.assign_ops_reference();
