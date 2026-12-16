-- Daily puzzle traction by board size (signed-in players). Read-only: paste
-- any block into the Supabase SQL editor. Needs daily_sizes.sql first.
-- daily_results holds one row per player, date and size, written when a daily
-- is finished or given up, so it counts finishes, not starts. Starts (guests
-- included) are in Vercel Analytics → Pages:
--   9×9: /play/daily/started, /play/daily/finished (same paths as before sizes)
--   6×6: /play/daily/6x6/started, /play/daily/6x6/finished
--   4×4: /play/daily/4x4/started, /play/daily/4x4/finished
-- and in Vercel Logs: search `[metric] game_start` / `[metric] game_finish`
-- (each line carries "size").

-- 1. Per day and size: players, solves, give-ups, solve rate.
select
  puzzle_date,
  size,
  count(*)                                   as players,
  count(*) filter (where solved)             as solved,
  count(*) filter (where not solved)         as gave_up,
  round(100.0 * count(*) filter (where solved) / nullif(count(*), 0), 1) as solve_pct
from public.daily_results
group by 1, 2
order by 1 desc, 2
limit 90;

-- 2. Time distribution per day and size (solved only, seconds): the numbers
--    behind each size's time curve.
select
  puzzle_date,
  size,
  count(*)                                                          as solves,
  min(elapsed_seconds)                                              as fastest,
  percentile_cont(0.25) within group (order by elapsed_seconds)    as p25,
  percentile_cont(0.5)  within group (order by elapsed_seconds)    as median,
  percentile_cont(0.75) within group (order by elapsed_seconds)    as p75,
  max(elapsed_seconds)                                              as slowest,
  round(avg(elapsed_seconds))                                       as mean,
  round(stddev_pop(elapsed_seconds))                                as sd
from public.daily_results
where solved and elapsed_seconds > 0
group by 1, 2
order by 1 desc, 2
limit 90;

-- 3. Histogram of today's solve times per size, in 30-second buckets
--    (change the date to look at another day).
select
  size,
  (elapsed_seconds / 30) * 30 as bucket_start_s,
  count(*)                    as solves
from public.daily_results
where puzzle_date = (now() at time zone 'America/Los_Angeles')::date
  and solved and elapsed_seconds > 0
group by 1, 2
order by 1, 2;

-- 4. Size mix: of the players who did any daily on a day, how many did each
--    size, and how many did all three.
with per_user as (
  select puzzle_date, user_id, array_agg(size order by size) as sizes
  from public.daily_results
  group by 1, 2
)
select
  puzzle_date,
  count(*)                                       as daily_players,
  count(*) filter (where 4 = any (sizes))        as did_4x4,
  count(*) filter (where 6 = any (sizes))        as did_6x6,
  count(*) filter (where 9 = any (sizes))        as did_9x9,
  count(*) filter (where cardinality(sizes) = 3) as did_all_three
from per_user
group by 1
order by 1 desc
limit 60;
