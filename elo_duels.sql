-- ELO COURSE — Duels et participations (version sécurisée)
-- À exécuter une seule fois dans Supabase SQL Editor après relecture.
-- Crée uniquement les tables/fonctions propres aux duels. Ne modifie pas les tables
-- métier existantes (site_data, runner_accounts, résultats, classements).
--
-- Sécurité : user_id des participations et challenger_user_id des duels ne sont
-- jamais lisibles par les visiteurs. Les colonnes publiques sont explicitement limitées.

create or replace function public.elo_my_runner_id()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select runner_id::text
  from public.runner_accounts
  where user_id = auth.uid()
    and status = 'approved'
  limit 1
$$;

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
  with check (user_id = auth.uid() and runner_id = public.elo_my_runner_id());

drop policy if exists "entries_delete_auteur" on public.elo_course_entries;
create policy "entries_delete_auteur" on public.elo_course_entries
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.elo_course_entries from anon, authenticated;
grant select (id, created_at, course_id, runner_id)
  on public.elo_course_entries to anon, authenticated;
grant insert (course_id, runner_id, user_id)
  on public.elo_course_entries to authenticated;
grant delete on public.elo_course_entries to authenticated;

create table if not exists public.elo_duels (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  course_id text not null,
  course_name text not null,
  race_date date not null,
  challenger_runner_id text not null,
  challenger_user_id uuid not null default auth.uid(),
  opponent_runner_id text not null,
  status text not null default 'pending'
    check (status in ('pending','accepted','declined','cancelled','expired')),
  message text check (message is null or char_length(message) <= 140),
  responded_at timestamptz,
  check (challenger_runner_id <> opponent_runner_id)
);

-- Migration idempotente si la table a déjà été créée avec l'ancien CHECK.
alter table public.elo_duels drop constraint if exists elo_duels_status_check;
alter table public.elo_duels add constraint elo_duels_status_check
  check (status in ('pending','accepted','declined','cancelled','expired'));

drop index if exists public.elo_duels_un_defi_ouvert;
create unique index elo_duels_un_defi_ouvert
  on public.elo_duels
  (course_id, least(challenger_runner_id, opponent_runner_id),
   greatest(challenger_runner_id, opponent_runner_id))
  where status in ('pending','accepted');

alter table public.elo_duels enable row level security;

drop policy if exists "duels_select" on public.elo_duels;
create policy "duels_select" on public.elo_duels
  for select to anon, authenticated
  using (
    status = 'accepted'
    or (auth.uid() is not null and
       (challenger_user_id = auth.uid()
        or opponent_runner_id = public.elo_my_runner_id()))
  );

drop policy if exists "duels_insert" on public.elo_duels;
create policy "duels_insert" on public.elo_duels
  for insert to authenticated
  with check (
    challenger_user_id = auth.uid()
    and challenger_runner_id = public.elo_my_runner_id()
    and status = 'pending'
  );

drop policy if exists "duels_update_adversaire" on public.elo_duels;
create policy "duels_update_adversaire" on public.elo_duels
  for update to authenticated
  using (opponent_runner_id = public.elo_my_runner_id() and status = 'pending')
  with check (opponent_runner_id = public.elo_my_runner_id()
              and status in ('accepted','declined'));

drop policy if exists "duels_update_auteur" on public.elo_duels;
create policy "duels_update_auteur" on public.elo_duels
  for update to authenticated
  using (challenger_user_id = auth.uid() and status = 'pending')
  with check (challenger_user_id = auth.uid()
              and status in ('cancelled'));

create or replace function public.elo_duels_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.id is distinct from old.id
     or new.created_at is distinct from old.created_at
     or new.course_id is distinct from old.course_id
     or new.course_name is distinct from old.course_name
     or new.race_date is distinct from old.race_date
     or new.challenger_runner_id is distinct from old.challenger_runner_id
     or new.challenger_user_id is distinct from old.challenger_user_id
     or new.opponent_runner_id is distinct from old.opponent_runner_id
     or new.message is distinct from old.message then
    raise exception 'Seuls le statut et la date de réponse peuvent être modifiés';
  end if;
  return new;
end
$$;

drop trigger if exists elo_duels_guard on public.elo_duels;
create trigger elo_duels_guard
  before update on public.elo_duels
  for each row execute function public.elo_duels_guard();

-- Expiration matérialisée : libère l'index unique, évite qu'un défi expiré
-- bloque éternellement un nouveau défi sur la même course.
create or replace function public.elo_expire_duels()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare affected integer;
begin
  update public.elo_duels
     set status = 'expired', responded_at = now()
   where status = 'pending'
     and (
       created_at <= now() - interval '7 days'
       or race_date <= current_date + 1
     );
  get diagnostics affected = row_count;
  return affected;
end
$$;

revoke all on function public.elo_expire_duels() from public;
grant execute on function public.elo_expire_duels() to authenticated;

revoke all on public.elo_duels from anon, authenticated;
grant select (id, created_at, course_id, course_name, race_date,
              challenger_runner_id, opponent_runner_id, status, message, responded_at)
  on public.elo_duels to anon, authenticated;
grant insert (course_id, course_name, race_date, challenger_runner_id,
              challenger_user_id, opponent_runner_id, message)
  on public.elo_duels to authenticated;
grant update (status, responded_at) on public.elo_duels to authenticated;

-- Après déploiement du SQL, l'application devra appeler
-- supabase.rpc('elo_expire_duels') pour matérialiser les expirations.
