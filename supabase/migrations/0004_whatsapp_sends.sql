-- WhatsApp content sends (DRNT-37): one row per point sent to a reader. Consents and the content plan
-- stay in Google Sheets. Only the server reads or writes this table, with the service-role key; RLS is on
-- with no policies, so the public anon key can do nothing.

create table if not exists whatsapp_sends (
  id         bigserial primary key,
  mobile     text not null,
  user_id    text not null,
  user_type  text not null,
  point_id   text not null,
  kind       text not null check (kind in ('scheduled', 'selected', 'default', 'broadcast')),
  send_date  date not null,   -- India date
  status     text not null check (status in ('claimed', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_sends_mobile_idx  on whatsapp_sends (mobile);
create index if not exists whatsapp_sends_created_idx on whatsapp_sends (created_at desc);
-- A second run cannot claim the same send. Failed rows count too, so a failure is never retried
create unique index if not exists whatsapp_sends_scheduled_once on whatsapp_sends (mobile, send_date) where kind = 'scheduled';
create unique index if not exists whatsapp_sends_broadcast_once on whatsapp_sends (mobile, point_id, send_date) where kind = 'broadcast';
alter table whatsapp_sends enable row level security;

-- Numbers that sent STOP, checked just before each send so a STOP during a run is honoured. The Sheet's
-- `whatsapp_optout` tab stays the record; this copy can be read once per reader without a quota.
create table if not exists whatsapp_stops (
  mobile     text primary key,
  stopped_at timestamptz not null default now()
);
alter table whatsapp_stops enable row level security;
