-- "District admin" becomes "Manager", who works across all districts (DRNT-64).
alter table profiles drop constraint if exists profiles_check;
alter table profiles drop constraint if exists profiles_district_admin_has_district;
alter table profiles drop constraint if exists profiles_role_check;
update profiles set role = 'manager', district = null where role = 'district_admin';
alter table profiles add constraint profiles_role_check
  check (role in ('super_admin','manager','camp_creator'));
