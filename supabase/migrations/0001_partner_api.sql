-- Partner Content API: call logs, rate-limit counters, admin audit log, alert de-duplication.
-- Partners and tokens themselves live in Google Sheets (tabs `api_partners`, `api_tokens`).
-- Only the server talks to these tables, using the service-role key. RLS is on with no policies,
-- so the public anon key can read and write nothing.

create table if not exists api_calls (
  id          bigserial primary key,
  ts          timestamptz not null default now(),
  request_id  text not null,
  partner_id  text,            -- null when the token could not be resolved
  token_id    text,
  method      text not null,
  path        text not null,
  endpoint    text not null,   -- route template, e.g. /v1/chapters/:id
  lang        text,
  status      int  not null,
  latency_ms  int  not null,
  ip          inet,
  user_agent  text,
  error_code  text,
  bytes       int
);
create index if not exists api_calls_ts_idx         on api_calls (ts desc);
create index if not exists api_calls_partner_ts_idx on api_calls (partner_id, ts desc);
alter table api_calls enable row level security;

create table if not exists api_rate_counters (
  partner_id   text        not null,
  bucket       text        not null check (bucket in ('min', 'day')),
  window_start timestamptz not null,
  count        int         not null default 0,
  primary key (partner_id, bucket, window_start)
);
alter table api_rate_counters enable row level security;

-- Counts one call against both windows atomically and returns the new totals.
-- The caller decides whether the call is over the limit, so limits can change without a migration.
create or replace function hit_rate_limit(p_partner text)
returns table (min_count int, min_reset timestamptz, day_count int, day_reset timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min timestamptz := date_trunc('minute', now());
  v_day timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
begin
  insert into api_rate_counters (partner_id, bucket, window_start, count)
  values (p_partner, 'min', v_min, 1)
  on conflict (partner_id, bucket, window_start) do update set count = api_rate_counters.count + 1
  returning count into min_count;

  insert into api_rate_counters (partner_id, bucket, window_start, count)
  values (p_partner, 'day', v_day, 1)
  on conflict (partner_id, bucket, window_start) do update set count = api_rate_counters.count + 1
  returning count into day_count;

  min_reset := v_min + interval '1 minute';
  day_reset := v_day + interval '1 day';
  return next;
end;
$$;
revoke all on function hit_rate_limit(text) from public, anon, authenticated;

create table if not exists admin_audit (
  id          bigserial primary key,
  ts          timestamptz not null default now(),
  action      text not null,   -- e.g. partner.create, token.rotate
  target_type text not null,   -- partner | token
  target_id   text not null,
  details     jsonb not null default '{}'::jsonb,
  ip          inet
);
create index if not exists admin_audit_ts_idx on admin_audit (ts desc);
alter table admin_audit enable row level security;

create table if not exists alert_state (
  key          text primary key,
  last_sent_at timestamptz not null
);
alter table alert_state enable row level security;

-- Housekeeping, called by the alert cron: keep 90 days of call logs and 2 days of rate counters.
create or replace function prune_api_data(p_keep_days int default 90)
returns void
language sql
security definer
set search_path = public
as $$
  delete from api_calls where ts < now() - make_interval(days => p_keep_days);
  delete from api_rate_counters where window_start < now() - interval '2 days';
$$;
revoke all on function prune_api_data(int) from public, anon, authenticated;
