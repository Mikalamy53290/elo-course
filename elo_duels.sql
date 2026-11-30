-- ELO COURSE — Participations aux courses à venir + expiration des défis
-- À relire avant exécution sur le projet ELO COURSE.
-- Ce script crée elo_course_entries et ajoute le statut expired au système
-- runner_duel_challenges déjà utilisé par le site. Il ne crée pas une seconde
-- table de défis et ne modifie pas les données ELO, les coureurs ou les courses.

-- 1) Participations déclarées aux courses publiées dans l'agenda organisateur.
create table if not exists public.elo_course_entries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  course_id text not null,
  runner_id text not null,
  user_id uuid not null default auth.uid(),
  unique (course_id, runner_id)
);

alter table public.elo_course_entries enable row level security;

drop policy if exists "entries_select_tous" on public.elo_course_entries;
create policy "entries_select_tous" on public.elo_course_entries
  for select to anon, authenticated using (true);

drop policy if exists "entries_insert_coureur_lie" on public.elo_course_entries;
create policy "entries_insert_coureur_lie" on public.elo_course_entries
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.runner_accounts ra
      where ra.user_id = (select auth.uid())
        and ra.status = 'approved'
        and ra.runner_id = elo_course_entries.runner_id
    )
  );

drop policy if exists "entries_delete_auteur" on public.elo_course_entries;
create policy "entries_delete_auteur" on public.elo_course_entries
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Droits limités : user_id n'est jamais lisible via l'API.
revoke all on public.elo_course_entries from anon, authenticated;
grant select (id, created_at, course_id, runner_id)
  on public.elo_course_entries to anon, authenticated;
grant insert (course_id, runner_id, user_id)
  on public.elo_course_entries to authenticated;
grant delete on public.elo_course_entries to authenticated;

-- 2) Expiration des défis sans réponse.
-- Le statut expired libère l'index unique existant, qui ne couvre que pending
-- et accepted. Les défis expirent après 7 jours ou à partir de la veille de course.
alter table public.runner_duel_challenges
  drop constraint if exists runner_duel_challenges_status_check;
alter table public.runner_duel_challenges
  add constraint runner_duel_challenges_status_check
  check (status in ('pending','accepted','refused','cancelled','expired'));

drop policy if exists "participants_expire_own_pending_challenges" on public.runner_duel_challenges;
create policy "participants_expire_own_pending_challenges"
  on public.runner_duel_challenges
  for update to authenticated
  using (
    status = 'pending'
    and (
      created_at <= now() - interval '7 days'
      or race_date <= current_date + 1
    )
    and exists (
      select 1 from public.runner_accounts ra
      where ra.user_id = (select auth.uid())
        and ra.status = 'approved'
        and ra.runner_id in (
          runner_duel_challenges.challenger_runner_id,
          runner_duel_challenges.opponent_runner_id
        )
    )
  )
  with check (
    status = 'expired'
    and (
      created_at <= now() - interval '7 days'
      or race_date <= current_date + 1
    )
    and exists (
      select 1 from public.runner_accounts ra
      where ra.user_id = (select auth.uid())
        and ra.status = 'approved'
        and ra.runner_id in (
          runner_duel_challenges.challenger_runner_id,
          runner_duel_challenges.opponent_runner_id
        )
    )
  );

grant update (status, responded_at) on public.runner_duel_challenges to authenticated;

create or replace function public.elo_expire_my_duel_challenges()
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $elo_expire$
declare
  affected integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentification requise';
  end if;

  update public.runner_duel_challenges d
     set status = 'expired',
         responded_at = now()
   where d.status = 'pending'
     and (
       d.created_at <= now() - interval '7 days'
       or d.race_date <= current_date + 1
     )
     and exists (
       select 1
       from public.runner_accounts ra
       where ra.user_id = (select auth.uid())
         and ra.status = 'approved'
         and ra.runner_id in (d.challenger_runner_id, d.opponent_runner_id)
     );

  get diagnostics affected = row_count;
  return affected;
end
$elo_expire$;

revoke all on function public.elo_expire_my_duel_challenges() from public, anon;
grant execute on function public.elo_expire_my_duel_challenges() to authenticated;

-- Les fonctions existantes elo_respond_duel_challenge et elo_cancel_duel_challenge
-- restent inchangées. Aucun calcul ELO officiel n'est modifié.
