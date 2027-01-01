-- A camp creator no longer needs a district (DRNT-64). A district admin still does.
alter table profiles drop constraint if exists profiles_check;
alter table profiles drop constraint if exists profiles_district_admin_has_district;
alter table profiles add constraint profiles_district_admin_has_district
  check (role <> 'district_admin' or district is not null);
