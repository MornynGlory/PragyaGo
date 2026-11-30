-- =====================================================================
-- PragyaGo security phase A (2026-11-27)
--   1. Turn RLS ON for the 9 unprotected tables, with rules matching
--      exactly what the app does today.
--   2. Logged-out users (anon) lose all table access except public info.
--   3. Internal helper functions can no longer be called from the app.
--   4. Riders can't create rides directly (only via the fare quote).
--   5. Rides guard: riders/drivers may only change the fields and status
--      steps the app actually uses. Fares, payment, driver etc. are locked.
--   6. Breakdown reporting moves to the server (report_breakdown).
-- Safe to re-run. Service role (admin, Edge Functions, cron) is unaffected.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Helpers
-- ---------------------------------------------------------------------
-- My driver id (null if I'm not a driver)
create or replace function public.my_driver_id()
returns uuid language sql stable security definer set search_path to 'public' as $$
  select id from drivers where profile_id = auth.uid() limit 1
$$;

-- Do I share a ride with this person? (rider <-> assigned or offered driver)
create or replace function public.shares_ride_with(p_other uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1
    from rides r
    left join drivers dme  on dme.profile_id = auth.uid()
    left join drivers doth on doth.profile_id = p_other
    where
      -- I'm the rider, they're the driver
      (r.rider_id = auth.uid()
        and (r.driver_id = doth.id or r.driver_id = p_other))
      or
      -- I'm the driver (assigned or currently offered), they're the rider
      (r.rider_id = p_other
        and dme.id is not null
        and (r.driver_id = dme.id or r.dispatched_driver_id = dme.id or r.driver_id = auth.uid()))
  )
$$;

revoke all on function public.my_driver_id() from public, anon;
revoke all on function public.shares_ride_with(uuid) from public, anon;
grant execute on function public.my_driver_id() to authenticated, service_role;
grant execute on function public.shares_ride_with(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. RLS on + rules for the unprotected tables
-- ---------------------------------------------------------------------

-- profiles: my own row; plus the person I share a ride with (name/phone/photo/push)
alter table public.profiles enable row level security;
drop policy if exists "profiles read own" on public.profiles;
drop policy if exists "profiles read ride partner" on public.profiles;
drop policy if exists "profiles insert own" on public.profiles;
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles read own"          on public.profiles for select using (id = auth.uid());
create policy "profiles read ride partner" on public.profiles for select using (public.shares_ride_with(id));
create policy "profiles insert own"        on public.profiles for insert with check (id = auth.uid());
create policy "profiles update own"        on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- (profiles_guard still blocks money, role, verification and suspension changes)

-- ratings: insert checked by ratings_validate; read what I gave or received
alter table public.ratings enable row level security;
drop policy if exists "ratings insert own" on public.ratings;
drop policy if exists "ratings read own" on public.ratings;
create policy "ratings insert own" on public.ratings for insert with check (rated_by = auth.uid());
create policy "ratings read own"   on public.ratings for select using (rated_by = auth.uid() or rated_user = auth.uid());

-- support_tickets: create and read my own
alter table public.support_tickets enable row level security;
drop policy if exists "tickets insert own" on public.support_tickets;
drop policy if exists "tickets read own" on public.support_tickets;
create policy "tickets insert own" on public.support_tickets for insert with check (user_id = auth.uid());
create policy "tickets read own"   on public.support_tickets for select using (user_id = auth.uid());

-- user_notifications: read and mark-read my own
alter table public.user_notifications enable row level security;
drop policy if exists "notifications read own" on public.user_notifications;
drop policy if exists "notifications update own" on public.user_notifications;
create policy "notifications read own"   on public.user_notifications for select using (user_id = auth.uid());
create policy "notifications update own" on public.user_notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- broadcasts: logged-in users can read (shown inside notifications)
alter table public.broadcasts enable row level security;
drop policy if exists "broadcasts read" on public.broadcasts;
create policy "broadcasts read" on public.broadcasts for select to authenticated using (true);

-- driver_queue: drivers see the queue; join/leave only as themselves
alter table public.driver_queue enable row level security;
drop policy if exists "queue read drivers" on public.driver_queue;
drop policy if exists "queue insert own" on public.driver_queue;
drop policy if exists "queue delete own" on public.driver_queue;
create policy "queue read drivers" on public.driver_queue for select using (public.my_driver_id() is not null);
create policy "queue insert own"   on public.driver_queue for insert with check (driver_id = public.my_driver_id());
create policy "queue delete own"   on public.driver_queue for delete using (driver_id = public.my_driver_id());
-- (activating the NEXT driver moves to a server function in a later batch)

-- driver_breakdowns: read only; reporting goes through report_breakdown()
alter table public.driver_breakdowns enable row level security;
drop policy if exists "breakdowns read own" on public.driver_breakdowns;
create policy "breakdowns read own" on public.driver_breakdowns for select
  using (driver_id = public.my_driver_id() or rider_id = auth.uid());

-- account_deletions: request, read and cancel my own
alter table public.account_deletions enable row level security;
drop policy if exists "deletions insert own" on public.account_deletions;
drop policy if exists "deletions read own" on public.account_deletions;
drop policy if exists "deletions update own" on public.account_deletions;
create policy "deletions insert own" on public.account_deletions for insert with check (user_id = auth.uid());
create policy "deletions read own"   on public.account_deletions for select using (user_id = auth.uid());
create policy "deletions update own" on public.account_deletions for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- driver_zone_migrations: drivers record and read their own moves
alter table public.driver_zone_migrations enable row level security;
drop policy if exists "migrations insert own" on public.driver_zone_migrations;
drop policy if exists "migrations read own" on public.driver_zone_migrations;
create policy "migrations insert own" on public.driver_zone_migrations for insert with check (driver_id = public.my_driver_id());
create policy "migrations read own"   on public.driver_zone_migrations for select using (driver_id = public.my_driver_id());

-- ---------------------------------------------------------------------
-- 2. Table privileges
-- ---------------------------------------------------------------------
-- Logged-out users: nothing, except public info the website/app shows
revoke all on all tables in schema public from anon;
grant select on public.zones, public.zone_settings, public.zone_fares, public.regions,
                public.platform_settings, public.testimonials, public.job_openings,
                public.website_content
  to anon;
-- Nobody from the app may truncate, add triggers or references
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- ---------------------------------------------------------------------
-- 3. Internal functions: server only (cron, admin and Edge Functions use service role)
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('increment_commission','increment_wallet','auto_collect_commission',
                        'remind_commission_payment','settle_stuck_rides','get_monthly_stats',
                        'find_nearest_driver','find_next_driver')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;

  -- App functions: logged-in users only
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('accept_ride','complete_ride_and_deduct_commission','create_ride_from_quote',
                        'driver_cancel_ride','process_go_cash_payment','request_withdrawal',
                        'mark_ride_messages_read')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4. Rides can only be created from a server fare quote
-- ---------------------------------------------------------------------
drop policy if exists "riders_can_insert_own_rides" on public.rides;

-- ---------------------------------------------------------------------
-- 5. Rides guard
-- ---------------------------------------------------------------------
create or replace function public.rides_guard()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_is_rider  boolean;
  v_is_driver boolean;
  v_allowed   text[];
begin
  -- Server code (service role, definer functions, cron) is trusted
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  v_is_rider  := old.rider_id = auth.uid();
  v_is_driver := old.driver_id is not null and old.driver_id = public.my_driver_id();

  if v_is_rider then
    v_allowed := array['status','cancellation_reason','cancelled_by','rider_confirmed_boarding',
                       'fare_accepted','rider_confirmed_payment','payment_method',
                       'sos_triggered','sos_triggered_at','sos_location_lat','sos_location_lng','updated_at'];

    if new.status is distinct from old.status then
      if new.status::text <> 'cancelled'
         or old.status::text not in ('requested','accepted','arrived_pickup','rider_boarding') then
        raise exception 'rider_status_not_allowed';
      end if;
      new.cancelled_by := 'rider';
    end if;

    if new.payment_method is distinct from old.payment_method then
      -- Only switching Go Cash -> Cash, before the ride is paid
      if not (old.payment_method::text = 'go_cash' and new.payment_method::text = 'cash'
              and old.status::text not in ('completed','cancelled')
              and old.go_cash_paid_at is null) then
        raise exception 'payment_change_not_allowed';
      end if;
    end if;

  elsif v_is_driver then
    v_allowed := array['status','started_at','updated_at'];

    if new.status is distinct from old.status then
      if not (
           (old.status::text = 'accepted' and new.status::text in ('rider_boarding','arrived_pickup'))
        or (old.status::text in ('rider_boarding','arrived_pickup') and new.status::text = 'in_progress')
        or (old.status::text in ('in_progress','arrived_destination') and new.status::text in ('arrived_destination','payment_pending'))
      ) then
        raise exception 'driver_status_not_allowed';
      end if;
    end if;
    if new.started_at is distinct from old.started_at then
      new.started_at := now();   -- server clock, not the phone's
    end if;

  else
    raise exception 'not_your_ride';
  end if;

  -- Everything outside the allowed list must stay exactly the same
  if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
    raise exception 'ride_field_locked';
  end if;

  return new;
end;
$$;

drop trigger if exists rides_guard on public.rides;
create trigger rides_guard before update on public.rides
  for each row execute function public.rides_guard();

-- ---------------------------------------------------------------------
-- 6. Breakdown reporting on the server
-- ---------------------------------------------------------------------
create or replace function public.report_breakdown(p_ride_id uuid, p_reason text, p_exempt boolean)
returns json language plpgsql security definer set search_path to 'public' as $$
declare
  v_driver uuid := public.my_driver_id();
  v_ride   rides%rowtype;
  v_rate   numeric;
  v_comm   numeric := 0;
begin
  if v_driver is null then
    return json_build_object('success', false, 'error', 'not_a_driver');
  end if;

  select * into v_ride from rides where id = p_ride_id for update;
  if not found or v_ride.driver_id is distinct from v_driver then
    return json_build_object('success', false, 'error', 'not_your_ride');
  end if;
  if v_ride.status::text not in ('in_progress','arrived_destination') then
    return json_build_object('success', false, 'error', 'ride_not_in_progress');
  end if;
  if exists (select 1 from driver_breakdowns where ride_id = p_ride_id) then
    return json_build_object('success', true, 'already_reported', true);
  end if;

  if not coalesce(p_exempt, false) then
    select commission_rate into v_rate from platform_settings
    order by updated_at desc nulls last limit 1;
    v_comm := round(coalesce(v_ride.fare_ghs, 0) * coalesce(v_rate, 15) / 100, 2);

    update drivers set commission_owed = coalesce(commission_owed, 0) + v_comm
    where id = v_driver;

    insert into commission_payments (driver_id, amount, status, ride_id, notes)
    values (v_driver, v_comm, 'pending', p_ride_id, 'Breakdown commission');
  end if;

  insert into driver_breakdowns (ride_id, driver_id, rider_id, notes, status, commission_charged)
  values (p_ride_id, v_driver, v_ride.rider_id, left(coalesce(p_reason, ''), 500),
          case when coalesce(p_exempt, false) then 'pending_review' else 'confirmed' end,
          not coalesce(p_exempt, false));

  return json_build_object('success', true, 'commission', v_comm);
end;
$$;

revoke all on function public.report_breakdown(uuid, text, boolean) from public, anon;
grant execute on function public.report_breakdown(uuid, text, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 7. SOS trigger must keep working now that notifications are protected
-- ---------------------------------------------------------------------
alter function public.notify_sos_alert() security definer;
alter function public.notify_sos_alert() set search_path to 'public';

-- ---------------------------------------------------------------------
-- Check
-- ---------------------------------------------------------------------
select relname as table_name, relrowsecurity as rls_on
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('profiles','ratings','support_tickets','user_notifications','broadcasts',
                  'driver_queue','driver_breakdowns','account_deletions','driver_zone_migrations')
order by 1;