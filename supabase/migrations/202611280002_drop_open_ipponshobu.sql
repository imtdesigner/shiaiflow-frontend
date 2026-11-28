-- After a correction (Edit result / a reopened fight scored again) a pool may no
-- longer need the ipponshobu made for an earlier tie (test 2026-11-28: Dan
-- pool 4, 1–1 corrected to a win, F-P4.D still waited on the shiaijo). Drops the
-- pool's ipponshobu fights that have not started; fought or running ones stay.
-- Tables call it too (afterFight runs at the table), scorers may not delete
-- matches, hence security definer.

create or replace function public.drop_open_ipponshobu(p_id uuid, keep_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t_id uuid;
  n integer;
begin
  select private.category_tournament(p.category_id) into t_id from public.pools p where p.id = p_id;
  if t_id is null then raise exception 'Unknown pool.'; end if;
  if not private.has_tournament_role(t_id, array['owner', 'organizer', 'scorer']) then
    raise exception 'Only the tournament manager or a scoretable can change the ipponshobu.';
  end if;
  delete from public.matches
   where pool_id = p_id and phase = 'ipponshobu' and status = 'scheduled'
     and (keep_id is null or id <> keep_id);
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.drop_open_ipponshobu(uuid, uuid) from public, anon;
grant execute on function public.drop_open_ipponshobu(uuid, uuid) to authenticated;
