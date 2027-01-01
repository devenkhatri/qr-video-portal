-- Staff management (DRNT-64): the email is kept on the profile for the staff list,
-- and the database refuses to lose its last active super admin.
alter table profiles add column if not exists email text;
update profiles p set email = lower(u.email) from auth.users u where u.id = p.id and p.email is null;
create unique index if not exists profiles_email_key on profiles (lower(email));

-- Supabase Auth deletes accounts with its own search_path, and the delete cascades to this table
create or replace function keep_one_super_admin() returns trigger language plpgsql
set search_path = public as $$
begin
  if old.role = 'super_admin' and old.disabled_at is null
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.disabled_at is not null) then
    -- One at a time, so two admins cannot disable each other in the same moment
    perform pg_advisory_xact_lock(hashtext('profiles.super_admin'));
    if not exists (select 1 from profiles where role = 'super_admin' and disabled_at is null and id <> old.id) then
      raise exception 'last_super_admin';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists profiles_keep_one_super_admin on profiles;
create trigger profiles_keep_one_super_admin before update or delete on profiles
  for each row execute function keep_one_super_admin();
