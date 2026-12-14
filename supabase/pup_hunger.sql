-- Pup hunger: spend bones to feed your pup (run in the Supabase SQL editor,
-- after bone_ledger.sql).
--
-- user_data.data.pup = { level, notches, fedDay, updatedAt }
--   level   0..3 — needle notch right after the last feed (3 = full)
--   notches 4 — the meter's notch count. Pups saved by the old 12-notch
--           meter have no notches field; their level is read as
--           floor(level / 3), the 4-notch segment it fell in.
--   fedDay  YYYY-MM-DD — player's local day of the last feed (or adoption)
-- The needle drops one notch at every local midnight since the last feed
-- (see src/lib/pup/hunger.ts, which this mirrors).
--
-- feed_pup is the only writer once a pup exists: it debits the bone wallet
-- (ledger kind 'feed') and moves the meter in one transaction.
-- upsert_user_stats keeps the stored pup so a stale device can't undo a feed.

-- 1. Allow 'feed' ledger rows.
alter table public.bone_ledger drop constraint if exists bone_ledger_kind_check;
alter table public.bone_ledger
  add constraint bone_ledger_kind_check
  check (kind in ('game', 'purchase', 'adjust', 'feed'));

-- 2. Feed the pup once (5 bones, one notch toward Full).
create or replace function public.feed_pup(p_today text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  cost constant int := 5;
  full_level constant int := 3;
  today date;
  utc_today date := (now() at time zone 'utc')::date;
  bal int;
  d jsonb;
  owned jsonb;
  pup jsonb;
  level int;
  fed_day date;
  missed int;
  level_now int;
  new_pup jsonb;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  -- The client sends its local calendar day; it must be within a day of UTC.
  if p_today is null or p_today !~ '^\d{4}-\d{2}-\d{2}$' then
    return jsonb_build_object('ok', false, 'reason', 'date');
  end if;
  begin
    today := p_today::date;
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'date');
  end;
  if today < utc_today - 1 or today > utc_today + 1 then
    return jsonb_build_object('ok', false, 'reason', 'date');
  end if;

  bal := public.ensure_bone_wallet(uid);

  select data into d from public.user_data where user_id = uid for update;
  if d is null then
    d := jsonb_build_object('bones', bal, 'ownedExclusiveDogs', '[]'::jsonb);
    insert into public.user_data (user_id, data, updated_at)
    values (uid, d, now());
    select data into d from public.user_data where user_id = uid for update;
  end if;

  owned := coalesce(d->'ownedExclusiveDogs', '[]'::jsonb);
  pup := d->'pup';

  -- No pup yet: adopt a full one, counted as fed today.
  level := full_level;
  fed_day := today;
  if pup is not null and jsonb_typeof(pup) = 'object' then
    begin
      level := coalesce((pup->>'level')::int, full_level);
      -- Old 12-notch pup: the 4-notch segment its level fell in.
      if coalesce(pup->>'notches', '') <> '4' then
        level := level / 3;
      end if;
      level := least(full_level, greatest(0, level));
      fed_day := coalesce((pup->>'fedDay')::date, today);
    exception when others then
      level := full_level;
      fed_day := today;
    end;
  end if;

  -- One notch per local midnight since the last feed.
  missed := greatest(0, today - fed_day);
  level_now := least(full_level, greatest(0, level - missed));

  if level_now >= full_level then
    return jsonb_build_object(
      'ok', false,
      'reason', 'full',
      'bones', bal,
      'ownedExclusiveDogs', owned,
      'pup', jsonb_build_object(
        'level', level, 'notches', 4,
        'fedDay', to_char(fed_day, 'YYYY-MM-DD'), 'updatedAt', now_ms
      )
    );
  end if;

  if bal < cost then
    return jsonb_build_object(
      'ok', false,
      'reason', 'bones',
      'bones', bal,
      'ownedExclusiveDogs', owned,
      'pup', pup
    );
  end if;

  bal := bal - cost;
  update public.bone_wallets
  set balance = bal, updated_at = now()
  where user_id = uid;

  insert into public.bone_ledger (user_id, amount, kind, meta)
  values (uid, -cost, 'feed', jsonb_build_object('level', level_now + 1, 'notches', 4));

  new_pup := jsonb_build_object(
    'level', level_now + 1,
    'notches', 4,
    -- Never move the anchor back (another device may be a timezone ahead).
    'fedDay', to_char(greatest(fed_day, today), 'YYYY-MM-DD'),
    'updatedAt', now_ms
  );

  d := jsonb_set(d, '{pup}', new_pup);
  d := jsonb_set(d, '{bones}', to_jsonb(bal));
  d := jsonb_set(d, '{bonesUpdatedAt}', to_jsonb(now_ms));
  update public.user_data
  set data = d, updated_at = now()
  where user_id = uid;

  return jsonb_build_object(
    'ok', true,
    'bones', bal,
    'ownedExclusiveDogs', owned,
    'bonesUpdatedAt', now_ms,
    'pup', new_pup
  );
end;
$$;

revoke all on function public.feed_pup(text) from public;
grant execute on function public.feed_pup(text) to authenticated;

-- 3. Stats upsert (same as bone_ledger.sql) + keep the stored pup.
--    The client's pup is only accepted when the account has none yet
--    (the first upsert adopts the pup the app seeded).
create or replace function public.upsert_user_stats(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  existing jsonb;
  merged jsonb;
  safe jsonb;
  owned_val jsonb;
  bones_at_val jsonb;
  wallet_bal int;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  safe := coalesce(p_data, '{}'::jsonb)
    - 'bones'
    - 'ownedExclusiveDogs'
    - 'bonesUpdatedAt';

  wallet_bal := public.ensure_bone_wallet(uid);

  select data into existing from public.user_data where user_id = uid for update;

  if existing is null then
    safe := jsonb_set(safe, '{bones}', to_jsonb(wallet_bal));
    safe := jsonb_set(safe, '{ownedExclusiveDogs}', '[]'::jsonb);
    insert into public.user_data (user_id, data, updated_at)
    values (uid, safe, now())
    returning data into merged;
    return merged;
  end if;

  merged := safe;
  owned_val := existing -> 'ownedExclusiveDogs';
  bones_at_val := existing -> 'bonesUpdatedAt';

  merged := jsonb_set(merged, '{bones}', to_jsonb(wallet_bal));
  if owned_val is not null then
    merged := jsonb_set(merged, '{ownedExclusiveDogs}', owned_val);
  else
    merged := jsonb_set(merged, '{ownedExclusiveDogs}', '[]'::jsonb);
  end if;
  if bones_at_val is not null then
    merged := jsonb_set(merged, '{bonesUpdatedAt}', bones_at_val);
  end if;
  if existing ? 'finishedSoloIds' then
    merged := jsonb_set(merged, '{finishedSoloIds}', existing -> 'finishedSoloIds');
  elsif merged ? 'finishedSoloIds' then
    merged := merged - 'finishedSoloIds';
  end if;
  if existing ? 'pup' then
    merged := jsonb_set(merged, '{pup}', existing -> 'pup');
  end if;

  update public.user_data
  set data = merged, updated_at = now()
  where user_id = uid
  returning data into merged;

  return merged;
end;
$$;

revoke all on function public.upsert_user_stats(jsonb) from public;
grant execute on function public.upsert_user_stats(jsonb) to authenticated;
