-- Numbers for the "Needs attention" box on the admin API usage tab, in one round-trip.
-- Uses the api_calls (ts desc) index from 0001; every query looks at the last hour at most.

-- Left over from the dropped email-alert design (was created by 0001 in earlier installs).
drop table if exists alert_state;

create or replace function api_alert_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    -- Overall health in the last 15 minutes
    'recent', (
      select jsonb_build_object(
        'calls', count(*),
        'serverErrors', count(*) filter (where status >= 500)
      )
      from api_calls where ts >= now() - interval '15 minutes'
    ),
    -- Partners being throttled in the last hour
    'rateLimited', coalesce((
      select jsonb_agg(jsonb_build_object('partnerId', partner_id, 'count', n) order by n desc)
      from (
        select partner_id, count(*) as n from api_calls
        where ts >= now() - interval '1 hour' and status = 429 and partner_id is not null
        group by 1
      ) s
    ), '[]'::jsonb),
    -- Bad or expired tokens per IP in the last 15 minutes (a leaked token, or someone guessing).
    -- Only IPs with 10+ failures are returned, to keep the payload small.
    'authFailures', coalesce((
      select jsonb_agg(jsonb_build_object('ip', ip, 'count', n) order by n desc)
      from (
        select host(ip) as ip, count(*) as n from api_calls
        where ts >= now() - interval '15 minutes'
          and error_code in ('unauthorized', 'token_expired') and ip is not null
        group by 1 having count(*) >= 10
      ) s
    ), '[]'::jsonb)
  );
$$;
revoke all on function api_alert_stats() from public, anon, authenticated;
