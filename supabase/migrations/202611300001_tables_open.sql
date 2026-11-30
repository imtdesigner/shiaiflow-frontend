-- Tables before the start (owner's test 2026-11-29, note 1): the Table door
-- opens on the tournament day from midnight (start date, Croatian time), or
-- earlier when the manager presses "Open tables now" (tables_open_at). Until
-- the start the table only waits; nothing else changes. Closed again once the
-- tournament is finished.

alter table public.tournaments add column tables_open_at timestamptz;

create or replace function public.claim_tournament(t_id uuid, p text, as_role text default 'organizer')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first.'; end if;
  if as_role not in ('organizer', 'scorer') then raise exception 'Unknown role.'; end if;
  if not exists (select 1 from public.tournament_pins where tournament_id = t_id and pin = p) then
    raise exception 'Wrong PIN for this tournament.';
  end if;
  if as_role = 'organizer' and not exists (select 1 from public.tournaments where id = t_id and is_public) then
    raise exception 'Editors can join once the owner publishes the tournament.';
  end if;
  if as_role = 'scorer' and not exists (
    select 1 from public.tournaments where id = t_id and (
      status = 'running'
      or (status <> 'finished' and (tables_open_at is not null
          or start_date <= (now() at time zone 'Europe/Zagreb')::date))
    )
  ) then
    raise exception 'Scoretables open on the tournament day (or when the manager opens them).';
  end if;
  insert into public.tournament_members (tournament_id, user_id, role)
  values (t_id, (select auth.uid()), as_role)
  on conflict (tournament_id, user_id) do update
    set role = excluded.role
    where public.tournament_members.role <> 'owner';
  select role into r from public.tournament_members where tournament_id = t_id and user_id = (select auth.uid());
  return r;
end;
$$;
