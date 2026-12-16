-- Daily puzzle sizes: one daily_results row per (user, date, size).
-- Run this in the Supabase SQL editor BEFORE deploying the board-sizes app
-- update. Safe to re-run.
--
-- size is the board size: 4 (4×4), 6 (6×6) or 9 (9×9). Every existing row is a
-- 9×9 result, so the column defaults to 9 and old rows need no backfill.
-- Builds from before sizes never send a size, so they keep writing 9×9 rows.

alter table public.daily_results
  add column if not exists size smallint not null default 9;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'daily_results_size_check'
      and conrelid = 'public.daily_results'::regclass
  ) then
    alter table public.daily_results
      add constraint daily_results_size_check check (size in (4, 6, 9));
  end if;
end $$;

-- Primary key (user_id, puzzle_date) → (user_id, puzzle_date, size).
do $$
declare
  pk_name text;
  pk_cols text;
begin
  select c.conname,
         string_agg(a.attname, ',' order by array_position(c.conkey, a.attnum))
    into pk_name, pk_cols
  from pg_constraint c
  join pg_attribute a
    on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  where c.conrelid = 'public.daily_results'::regclass and c.contype = 'p'
  group by c.conname;

  if pk_cols is distinct from 'user_id,puzzle_date,size' then
    if pk_name is not null then
      execute format('alter table public.daily_results drop constraint %I', pk_name);
    end if;
    alter table public.daily_results
      add constraint daily_results_pkey primary key (user_id, puzzle_date, size);
  end if;
end $$;

-- Leaderboard and time-curve reads filter by date and size.
drop index if exists public.daily_results_date_idx;
create index if not exists daily_results_date_size_idx
  on public.daily_results (puzzle_date, size);

-- Submit RPC with a size. The app writes through /api/daily/submit (service
-- role), which mirrors this keep-the-better-time logic.
create or replace function public.submit_daily_result(
  p_date date,
  p_elapsed integer,
  p_mistakes integer,
  p_solved boolean,
  p_size smallint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  existing record;
  elapsed int;
  mistakes int;
  board_size smallint := coalesce(p_size, 9);
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if board_size not in (4, 6, 9) then
    raise exception 'invalid size';
  end if;

  mistakes := least(greatest(coalesce(p_mistakes, 0), 0), 99);
  elapsed := least(greatest(coalesce(p_elapsed, 0), 0), 86400);

  if not p_solved then
    elapsed := 0;
  end if;

  select * into existing
  from public.daily_results
  where user_id = uid and puzzle_date = p_date and size = board_size;

  if found then
    if existing.solved and not p_solved then
      return jsonb_build_object('ok', true, 'kept', true);
    end if;
    if existing.solved and p_solved and existing.elapsed_seconds <= elapsed then
      return jsonb_build_object('ok', true, 'kept', true);
    end if;
  end if;

  insert into public.daily_results as dr (
    user_id, puzzle_date, size, elapsed_seconds, mistakes, solved, completed_at
  ) values (
    uid, p_date, board_size, elapsed, mistakes, coalesce(p_solved, false), now()
  )
  on conflict (user_id, puzzle_date, size) do update set
    elapsed_seconds = excluded.elapsed_seconds,
    mistakes = excluded.mistakes,
    solved = excluded.solved,
    completed_at = excluded.completed_at;

  return jsonb_build_object('ok', true, 'kept', false);
end;
$$;

revoke all on function public.submit_daily_result(date, integer, integer, boolean, smallint) from public;
grant execute on function public.submit_daily_result(date, integer, integer, boolean, smallint) to authenticated;

-- The old 4-argument version targeted the old primary key; keep it working as
-- a 9×9 submit.
create or replace function public.submit_daily_result(
  p_date date,
  p_elapsed integer,
  p_mistakes integer,
  p_solved boolean
)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.submit_daily_result(p_date, p_elapsed, p_mistakes, p_solved, 9::smallint);
$$;

revoke all on function public.submit_daily_result(date, integer, integer, boolean) from public;
grant execute on function public.submit_daily_result(date, integer, integer, boolean) to authenticated;
