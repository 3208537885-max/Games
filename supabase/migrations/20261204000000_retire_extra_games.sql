-- Keep 2048 and Tetris open; preserve all historical data.
begin;

drop policy if exists "排行榜允许公开读取" on public.game_scores;
create policy "排行榜允许公开读取"
on public.game_scores
for select
to anon, authenticated
using (game_slug in ('tetris', '2048'));

create or replace function public.submit_score(
  p_game_slug text,
  p_difficulty text,
  p_score integer
)
returns public.game_scores
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_result public.game_scores;
begin
  if v_user_id is null then
    raise exception 'not authenticated';
  end if;

  if p_game_slug is null or p_game_slug !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'invalid game slug';
  end if;
  if p_game_slug not in ('tetris', '2048') then
    raise exception 'game retired';
  end if;

  if p_difficulty is null or p_difficulty not in ('low', 'normal', 'high') then
    raise exception 'invalid difficulty';
  end if;

  if p_score is null or p_score < 0 or p_score > 100000000 then
    raise exception 'invalid score';
  end if;

  insert into public.game_scores (user_id, game_slug, difficulty, high_score)
  values (v_user_id, p_game_slug, p_difficulty, p_score)
  on conflict (user_id, game_slug, difficulty)
  do update set
    high_score = greatest(game_scores.high_score, excluded.high_score),
    updated_at = case
      when excluded.high_score > game_scores.high_score then now()
      else game_scores.updated_at
    end
  returning * into v_result;

  return v_result;
end;
$$;

create or replace function public.get_overall_leaderboard()
returns table (
  user_id uuid,
  username text,
  nickname text,
  total_points integer,
  games_ranked integer,
  best_game_points integer
)
language sql
stable
security definer
set search_path = public
as $$
  with eligible_scores as (
    select user_id, game_slug, high_score
    from public.game_scores
    where high_score > 0
      and game_slug in ('tetris', '2048')
      and difficulty = 'normal'
  ),
  game_leaders as (
    select
      game_slug,
      max(high_score) as leading_score
    from eligible_scores
    group by game_slug
  ),
  proportional_points as (
    select
      score.user_id,
      score.game_slug,
      round(100.0 * score.high_score / leader.leading_score)::integer as game_points
    from eligible_scores score
    join game_leaders leader using (game_slug)
  ),
  totals as (
    select
      user_id,
      sum(game_points)::integer as total_points,
      count(*)::integer as games_ranked,
      max(game_points)::integer as best_game_points
    from proportional_points
    group by user_id
  )
  select
    totals.user_id,
    profile.username,
    profile.nickname,
    totals.total_points,
    totals.games_ranked,
    totals.best_game_points
  from totals
  join public.player_profiles profile on profile.user_id = totals.user_id
  order by totals.total_points desc, totals.games_ranked desc, totals.best_game_points desc, profile.username asc
  limit 50;
$$;

create or replace function public.record_game_completion(p_game_slug text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total bigint;
begin
  if p_game_slug is null or p_game_slug !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'invalid game slug';
  end if;
  if p_game_slug not in ('tetris', '2048') then
    raise exception 'game retired';
  end if;
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  insert into public.game_completions (user_id, game_slug) values (auth.uid(), p_game_slug);
  select count(*) into v_total from public.game_completions;
  return v_total;
end;
$$;

-- Keep completed match records visible while stopping play from old tabs.
drop policy if exists "联机房间允许读取" on public.multiplayer_rooms;
drop policy if exists "联机玩家允许读取" on public.multiplayer_players;
revoke select on public.multiplayer_rooms, public.multiplayer_players from anon, authenticated;

-- Revoke every installed overload, including older score-reporting signatures.
do $$
declare
  rpc regprocedure;
begin
  for rpc in
    select p.oid::regprocedure
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname in (
        'create_multiplayer_room',
        'join_multiplayer_room',
        'start_multiplayer_room',
        'report_multiplayer_score',
        'finish_multiplayer_room'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', rpc);
  end loop;
end;
$$;

revoke execute on function public.record_game_completion(text) from public, anon;
grant execute on function public.record_game_completion(text) to authenticated;

notify pgrst, 'reload schema';

commit;
