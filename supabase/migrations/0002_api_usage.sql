-- Aggregates for the admin "API usage" dashboard, computed in the database so the server
-- receives a few hundred numbers instead of every log row.

create index if not exists api_calls_token_ts_idx on api_calls (token_id, ts desc);

-- One JSON document with everything the dashboard's charts and KPI tiles need.
-- p_partner = null means all partners. Buckets are hourly for ranges up to 2 days, else daily (IST).
create or replace function api_usage_summary(p_from timestamptz, p_to timestamptz, p_partner text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with c as (
    select * from api_calls
    where ts >= p_from and ts < p_to and (p_partner is null or partner_id = p_partner)
  ),
  unit as (
    select case when p_to - p_from <= interval '2 days' then 'hour' else 'day' end as u
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'calls', count(*),
        'ok', count(*) filter (where status < 400),
        'clientErrors', count(*) filter (where status >= 400 and status < 500),
        'serverErrors', count(*) filter (where status >= 500),
        'rateLimited', count(*) filter (where status = 429),
        'authFailures', count(*) filter (where status in (401, 403)),
        'p50', coalesce(percentile_cont(0.5) within group (order by latency_ms), 0),
        'p95', coalesce(percentile_cont(0.95) within group (order by latency_ms), 0),
        'activePartners', count(distinct partner_id) filter (where status < 400),
        'bytes', coalesce(sum(bytes), 0)
      ) from c
    ),
    'bucket', (select u from unit),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object('t', t, 'ok', ok, 'clientErrors', ce, 'serverErrors', se) order by t)
      from (
        select date_trunc((select u from unit), ts at time zone 'Asia/Kolkata') as t,
               count(*) filter (where status < 400) as ok,
               count(*) filter (where status >= 400 and status < 500) as ce,
               count(*) filter (where status >= 500) as se
        from c group by 1
      ) s
    ), '[]'::jsonb),
    'byPartner', coalesce((
      select jsonb_agg(jsonb_build_object('partnerId', partner_id, 'calls', n, 'errors', e, 'p95', p95) order by n desc)
      from (
        select partner_id, count(*) as n, count(*) filter (where status >= 400) as e,
               percentile_cont(0.95) within group (order by latency_ms) as p95
        from c where partner_id is not null group by 1
      ) s
    ), '[]'::jsonb),
    'byEndpoint', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'calls', n, 'errors', e, 'p95', p95) order by n desc)
      from (
        select endpoint, count(*) as n, count(*) filter (where status >= 400) as e,
               percentile_cont(0.95) within group (order by latency_ms) as p95
        from c group by 1
      ) s
    ), '[]'::jsonb),
    'byStatus', coalesce((
      select jsonb_agg(jsonb_build_object('status', status, 'errorCode', error_code, 'calls', n) order by n desc)
      from (select status, error_code, count(*) as n from c group by 1, 2) s
    ), '[]'::jsonb),
    'byLang', coalesce((
      select jsonb_agg(jsonb_build_object('lang', lang, 'calls', n) order by n desc)
      from (select lang, count(*) as n from c where lang is not null group by 1) s
    ), '[]'::jsonb)
  );
$$;
revoke all on function api_usage_summary(timestamptz, timestamptz, text) from public, anon, authenticated;

-- Last successful call per token, for the "last used" column in the Partners tab.
create or replace function api_token_last_used()
returns table (token_id text, last_used timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select token_id, max(ts) from api_calls
  where token_id is not null and status < 400
  group by token_id;
$$;
revoke all on function api_token_last_used() from public, anon, authenticated;
