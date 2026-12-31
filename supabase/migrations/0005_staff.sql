-- Staff accounts (DRNT-62). Sign-in is Supabase Auth; this table says what each account may do.
-- Only the server reads or writes it, with the service-role key; RLS is on with no policies.

create table if not exists profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        text not null check (role in ('super_admin','district_admin','camp_creator')),
  full_name   text not null,
  mobile      text,
  district    text,
  created_by  uuid references auth.users (id) on delete set null,
  disabled_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (role = 'super_admin' or district is not null)
);
alter table profiles enable row level security;

-- Who made each admin change. No foreign key, so the history survives if an account is removed.
alter table admin_audit add column if not exists actor_id uuid;
alter table admin_audit add column if not exists actor_email text;
