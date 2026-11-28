-- Court screen phases (owner, 2026-11-28): the manager switches what every
-- court screen of the tournament shows over the fights — Registration / warmup,
-- End warmup (2 min countdown), Opening ceremony, Break, Finished, Awarding
-- ceremony, Closing ceremony. null = the normal court screen (before the start
-- the screens show Registration / warmup by default). Nothing else depends on
-- it; Start tournament clears it. A change (and the start) sends a live
-- broadcast so the screens switch at once.

alter table public.tournaments
  add column screen_phase text
    check (screen_phase in ('registration', 'warmup_end', 'opening', 'break', 'finished', 'awarding', 'closing')),
  add column screen_phase_at timestamptz;

create or replace function public.set_screen_phase(t_id uuid, phase text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  ts timestamptz := now();
begin
  if not private.has_tournament_role(t_id, array['owner', 'organizer']) then
    raise exception 'Only the tournament manager can switch the court screens.';
  end if;
  update public.tournaments set screen_phase = phase, screen_phase_at = ts where id = t_id;
  return ts;
end;
$$;
revoke execute on function public.set_screen_phase(uuid, text) from public, anon;
grant execute on function public.set_screen_phase(uuid, text) to authenticated;

create or replace function private.broadcast_tournament_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('table', 'tournaments'), 'change', 'run:' || new.id, false);
  return null;
end;
$$;

create trigger tournaments_broadcast after update of status, screen_phase, screen_phase_at on public.tournaments
  for each row
  when (old.status is distinct from new.status or old.screen_phase is distinct from new.screen_phase
        or old.screen_phase_at is distinct from new.screen_phase_at)
  execute function private.broadcast_tournament_change();

-- Start category (owner, 2026-11-28) ends any court screen phase — usually the
-- break between categories. Same function as 202611270005 plus that update.
create or replace function public.start_category(c_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  t_id uuid := private.category_tournament(c_id);
  ts timestamptz;
begin
  if t_id is null then raise exception 'Unknown category.'; end if;
  if not private.has_tournament_role(t_id, array['owner', 'organizer', 'scorer']) then
    raise exception 'Only the tournament manager or a scoretable can start a category.';
  end if;
  if (select status from public.tournaments where id = t_id) <> 'running' then
    raise exception 'Start the tournament first.';
  end if;
  update public.categories set started_at = coalesce(started_at, now()) where id = c_id returning started_at into ts;
  update public.tournaments set screen_phase = null, screen_phase_at = now() where id = t_id and screen_phase is not null;
  perform realtime.send(jsonb_build_object('table', 'categories', 'category_id', c_id), 'change', 'run:' || t_id, false);
  return ts;
end;
$$;
