-- Pup feeding traction (signed-in players). Read-only: paste any block into
-- the Supabase SQL editor. Every signed-in feed is one bone_ledger row with
-- kind 'feed', amount -5 and meta.level = the needle notch after the feed.
-- Full is 3 on the 4-notch meter (meta.notches = 4); feeds logged before it
-- have no notches and count Full as 11. Guests feed locally; they show up only in Vercel Analytics
-- (Pages → /pup/fed, /pup/fed-to-full, /pup/no-bones).

-- 1. Daily: feeds, distinct feeders, bones spent, feeds that hit Full (UTC days).
select
  (created_at at time zone 'utc')::date as day,
  count(*)                               as feeds,
  count(distinct user_id)                as feeders,
  -sum(amount)                           as bones_spent,
  count(*) filter (where (meta->>'level')::int >=
    case when meta->>'notches' = '4' then 3 else 11 end) as fed_to_full
from public.bone_ledger
where kind = 'feed'
group by 1
order by 1 desc
limit 60;

-- 2. Totals and reach: how many signed-in players have fed at least once,
--    out of everyone with an account, plus repeat feeders (fed on 2+ days).
with feeders as (
  select user_id,
         count(*) as feeds,
         count(distinct (created_at at time zone 'utc')::date) as feed_days,
         min(created_at) as first_feed,
         max(created_at) as last_feed
  from public.bone_ledger
  where kind = 'feed'
  group by user_id
)
select
  (select count(*) from public.user_data)                  as players,
  count(*)                                                 as ever_fed,
  round(100.0 * count(*) / nullif((select count(*) from public.user_data), 0), 1)
                                                           as pct_ever_fed,
  count(*) filter (where feed_days >= 2)                   as repeat_feeders,
  count(*) filter (where last_feed > now() - interval '7 days') as fed_last_7d,
  coalesce(sum(feeds), 0)                                  as total_feeds,
  round(avg(feeds), 1)                                     as avg_feeds_per_feeder
from feeders;

-- 3. Where the needle was when players fed (notch after the feed, 1..3;
--    feeds from the old 12-notch meter are mapped onto 4 notches).
select
  case when meta->>'notches' = '4' then (meta->>'level')::int
       else (meta->>'level')::int / 3 end as level_after_feed,
  count(*) as feeds
from public.bone_ledger
where kind = 'feed'
group by 1
order by 1;

-- 4. Pups right now: stored notch at last feed and days since (approximate,
--    UTC; the app drops one notch per local midnight).
select
  greatest(0,
    case when data->'pup'->>'notches' = '4' then (data->'pup'->>'level')::int
         else (data->'pup'->>'level')::int / 3 end
    - (current_date - (data->'pup'->>'fedDay')::date)) as level_now,
  count(*) as pups
from public.user_data
where data ? 'pup'
group by 1
order by 1;
