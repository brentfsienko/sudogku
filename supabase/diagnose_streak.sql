-- Read-only. Explains one player's day streak around a given date.
-- Edit the two values in `params`, then run in the Supabase SQL editor.
-- Returns one row per day in the window, showing where each play day came from.

with params as (
  select
    'eden'::text as who,            -- username or email (partial match)
    date '2026-09-27' as focus_day
),
target as (
  select distinct u.id as user_id, u.email, p.username
  from auth.users u
  left join public.player_profiles p on p.user_id = u.id
  cross join params
  where p.username ilike '%' || params.who || '%'
     or u.email ilike '%' || params.who || '%'
),
history as (
  select
    t.user_id,
    (timezone('America/Los_Angeles', to_timestamp((h->>'t')::double precision / 1000.0)))::date as d,
    h,
    -- Same filter backfill_streaks.sql uses to drop placeholder rows.
    (
      coalesce(h->>'mode', 'solo') = 'solo'
      and coalesce(h->>'daily', 'false') in ('false', '')
      and coalesce(nullif(h->>'squares', ''), '0') = '0'
      and coalesce(nullif(h->>'mistakes', ''), '0') = '0'
      and coalesce(h->>'opponentName', '') = ''
    ) as dropped_by_backfill
  from target t
  join public.user_data ud on ud.user_id = t.user_id
  cross join lateral jsonb_array_elements(coalesce(ud.data->'history', '[]'::jsonb)) h
  where (h->>'t') ~ '^[0-9]+(\.[0-9]+)?$'
),
days as (
  select t.user_id, d::date as d
  from target t
  cross join params
  cross join generate_series(params.focus_day - 5, params.focus_day + 5, interval '1 day') d
)
select
  t.username,
  t.email,
  dy.d as pacific_day,
  (select count(*) from history h where h.user_id = dy.user_id and h.d = dy.d) as history_rows,
  (select count(*) from history h where h.user_id = dy.user_id and h.d = dy.d and h.dropped_by_backfill) as history_rows_dropped,
  (select json_agg(json_build_object(
      'utc', to_timestamp((h.h->>'t')::double precision / 1000.0),
      'mode', h.h->>'mode',
      'daily', h.h->>'daily',
      'won', h.h->>'won',
      'squares', h.h->>'squares',
      'mistakes', h.h->>'mistakes'))
    from history h where h.user_id = dy.user_id and h.d = dy.d) as history_detail,
  dr.puzzle_date is not null as has_daily_result,
  dr.solved as daily_solved,
  dr.completed_at as daily_completed_at,
  ud.data->'solo'->>'streak' as stored_streak,
  ud.data->'solo'->>'bestStreak' as stored_best,
  ud.data->'solo'->>'lastPlayedDate' as stored_last,
  jsonb_array_length(coalesce(ud.data->'history', '[]'::jsonb)) as history_len,
  ud.updated_at as user_data_updated_at
from days dy
join target t on t.user_id = dy.user_id
left join public.user_data ud on ud.user_id = dy.user_id
left join public.daily_results dr on dr.user_id = dy.user_id and dr.puzzle_date = dy.d
order by t.username, dy.d;
