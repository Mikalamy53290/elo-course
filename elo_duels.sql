-- ELO COURSE — Participations aux courses à venir
-- Version adaptée au schéma actuel du site.
-- Les défis continuent d'utiliser runner_duel_challenges et ses RPC existantes :
-- elo_respond_duel_challenge / elo_cancel_duel_challenge.
-- Ce script crée uniquement elo_course_entries ; il ne crée pas une seconde
-- table de défis et ne modifie aucune table métier existante.

create or replace function public.elo_my_runner_id()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $
  select runner_id::text
  from public.runner_accounts
  where user_id = auth.uid()
    and status = 'approved'
  limit 1
$;

revoke all on function public.elo_my_runner_id() from public;
grant execute on function public.elo_my_runner_id() to anon, authenticated;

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
    user_id = auth.uid()
    and exists (
      select 1 from public.runner_accounts ra
      where ra.user_id = (select auth.uid())
        and ra.status = 'approved'
        and ra.runner_id = elo_course_entries.runner_id
    )
  );

drop policy if exists "entries_delete_auteur" on public.elo_course_entries;
create policy "entries_delete_auteur" on public.elo_course_entries
  for delete to authenticated
  using (user_id = auth.uid());

-- Révoquer les droits par défaut, puis exposer seulement les colonnes utiles.
-- En particulier, user_id reste inaccessible aux visiteurs.
revoke all on public.elo_course_entries from anon, authenticated;
grant select (id, created_at, course_id, runner_id)
  on public.elo_course_entries to anon, authenticated;
grant insert (course_id, runner_id, user_id)
  on public.elo_course_entries to authenticated;
grant delete on public.elo_course_entries to authenticated;

-- L'application affiche les participations et s'appuie sur runner_duel_challenges
-- pour envoyer/accepter/refuser/annuler les défis. Aucun ELO officiel n'est modifié.
