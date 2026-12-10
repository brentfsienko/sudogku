-- Patch only solo.streak, solo.bestStreak, and solo.lastPlayedDate.
-- Does not delete rows, history, bones, profiles, or daily results.
-- Never lowers streak numbers. Copies changing rows to a backup first.
--
-- Restore later if needed:
--   update public.user_data ud
--   set data = b.data, updated_at = b.updated_at
--   from public.user_data_before_streak_repair b
--   where ud.user_id = b.user_id;

begin;

create temporary table _streak_play_days on commit drop as
select distinct
  ud.user_id,
  (timezone(
    'America/Los_Angeles',
    to_timestamp((h->>'t')::double precision / 1000.0)
  ))::date as d
from public.user_data ud
cross join lateral jsonb_array_elements(coalesce(ud.data->'history', '[]'::jsonb)) h
where (h->>'t') ~ '^[0-9]+(\.[0-9]+)?$'
  and (h->>'t')::double precision > 1000000000000
  and not (
    coalesce(h->>'mode', 'solo') = 'solo'
    and coalesce(h->>'daily', 'false') in ('false', '')
    and coalesce(nullif(h->>'squares', ''), '0') = '0'
    and coalesce(nullif(h->>'mistakes', ''), '0') = '0'
    and coalesce(h->>'opponentName', '') = ''
  )
union
select dr.user_id, dr.puzzle_date
from public.daily_results dr;

create temporary table _streak_runs on commit drop as
with ordered_days as (
  select
    user_id,
    d,
    lag(d) over (partition by user_id order by d) as prev
  from _streak_play_days
),
grouped as (
  select
    user_id,
    d,
    sum(case when prev is null or d - prev > 1 then 1 else 0 end)
      over (partition by user_id order by d) as grp
  from ordered_days
)
select
  user_id,
  grp,
  min(d) as start_d,
  max(d) as end_d,
  count(*)::int as len
from grouped
group by user_id, grp;

create temporary table _streak_repair on commit drop as
with best_run as (
  select
    user_id,
    max(len) as best_streak,
    max(end_d) as last_day
  from _streak_runs
  group by user_id
),
current_run as (
  select r.user_id, r.len as streak, r.end_d as last_day
  from _streak_runs r
  join best_run b on b.user_id = r.user_id and r.end_d = b.last_day
)
select
  ud.user_id,
  coalesce((ud.data->'solo'->>'streak')::int, 0) as old_streak,
  coalesce((ud.data->'solo'->>'bestStreak')::int, 0) as old_best,
  nullif(ud.data->'solo'->>'lastPlayedDate', '') as old_last,
  greatest(
    coalesce((ud.data->'solo'->>'streak')::int, 0),
    coalesce(t.streak, 0)
  ) as new_streak,
  greatest(
    coalesce((ud.data->'solo'->>'bestStreak')::int, 0),
    coalesce(b.best_streak, 0),
    greatest(
      coalesce((ud.data->'solo'->>'streak')::int, 0),
      coalesce(t.streak, 0)
    )
  ) as new_best,
  case
    when t.last_day is null then nullif(ud.data->'solo'->>'lastPlayedDate', '')
    when nullif(ud.data->'solo'->>'lastPlayedDate', '') is null
      then to_char(t.last_day, 'YYYY-MM-DD')
    when nullif(ud.data->'solo'->>'lastPlayedDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
      and (ud.data->'solo'->>'lastPlayedDate')::date = t.last_day + 1
      then to_char(t.last_day, 'YYYY-MM-DD')
    when nullif(ud.data->'solo'->>'lastPlayedDate', '') ~ '^\d{4}-\d{2}-\d{2}$'
      and (ud.data->'solo'->>'lastPlayedDate')::date < t.last_day
      then to_char(t.last_day, 'YYYY-MM-DD')
    else ud.data->'solo'->>'lastPlayedDate'
  end as new_last
from public.user_data ud
left join current_run t on t.user_id = ud.user_id
left join best_run b on b.user_id = ud.user_id;

create table if not exists public.user_data_before_streak_repair (
  user_id uuid primary key,
  data jsonb not null,
  updated_at timestamptz not null,
  backed_up_at timestamptz not null default now()
);

insert into public.user_data_before_streak_repair (user_id, data, updated_at)
select ud.user_id, ud.data, ud.updated_at
from public.user_data ud
join _streak_repair r on r.user_id = ud.user_id
where jsonb_typeof(ud.data) = 'object'
  and jsonb_typeof(ud.data->'solo') = 'object'
  and r.new_streak >= r.old_streak
  and r.new_best >= r.old_best
  and (
    r.new_streak is distinct from r.old_streak
    or r.new_best is distinct from r.old_best
    or r.new_last is distinct from r.old_last
  )
on conflict (user_id) do nothing;

update public.user_data ud
set
  data = jsonb_set(
    jsonb_set(
      jsonb_set(
        ud.data,
        '{solo,streak}',
        to_jsonb(r.new_streak)
      ),
      '{solo,bestStreak}',
      to_jsonb(r.new_best)
    ),
    '{solo,lastPlayedDate}',
    case
      when r.new_last is null then 'null'::jsonb
      else to_jsonb(r.new_last)
    end,
    true
  ),
  updated_at = now()
from _streak_repair r
where ud.user_id = r.user_id
  and jsonb_typeof(ud.data) = 'object'
  and jsonb_typeof(ud.data->'solo') = 'object'
  and r.new_streak >= r.old_streak
  and r.new_best >= r.old_best
  and (
    r.new_streak is distinct from r.old_streak
    or r.new_best is distinct from r.old_best
    or r.new_last is distinct from r.old_last
  );

commit;
