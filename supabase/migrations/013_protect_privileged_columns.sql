-- Row-level security lets people edit their own profile and the stations they
-- submitted, but it does not limit WHICH columns. Anyone signed in could call
-- the API directly to give themselves contributor points or mark their own
-- station premium. These triggers keep those columns under server control.
--
-- They run as the caller (security invoker) so current_user tells requests from
-- the browser (anon, authenticated) apart from the service role and from the
-- security definer functions that award points.

create or replace function public.protect_station_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_premium := false;
    new.is_sponsored := false;
    new.source := null;
    new.source_url := null;
    new.external_id := null;
  else
    new.is_premium := old.is_premium;
    new.is_sponsored := old.is_sponsored;
    new.source := old.source;
    new.source_url := old.source_url;
    new.external_id := old.external_id;
  end if;
  return new;
end;
$$;

drop trigger if exists stations_protect_columns on public.stations;

create trigger stations_protect_columns
  before insert or update on public.stations
  for each row
  execute function public.protect_station_columns();

create or replace function public.protect_profile_points()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.contributor_points := 0;
  else
    new.contributor_points := old.contributor_points;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_points on public.profiles;

create trigger profiles_protect_points
  before insert or update on public.profiles
  for each row
  execute function public.protect_profile_points();
