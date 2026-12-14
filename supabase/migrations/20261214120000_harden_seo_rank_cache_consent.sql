-- Ne jamais exposer les métriques d'un coureur sans consentement via l'API publique SEO.
-- La fonction publique du cache ne renvoie que les lignes dont le consentement est explicite.
create or replace function public.elo_seo_get_rank_cache()
returns table(
  scope_key text,
  rank smallint,
  runner_id text,
  runner_name text,
  elo numeric,
  race_count integer,
  generated_at timestamptz,
  source_updated_at timestamptz,
  is_current boolean
)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
  with scopes(scope_key) as (
    values
      ('general'),('route'),('nature'),
      ('route-sarthe'),('route-mayenne'),('route-maine-et-loire'),
      ('nature-sarthe'),('nature-mayenne'),('nature-maine-et-loire')
  )
  select
    s.scope_key,
    c.rank,
    c.runner_id,
    nullif(btrim(runner.name),''),
    c.elo,
    c.race_count,
    m.generated_at,
    m.source_updated_at,
    m.source_updated_at = sd.updated_at
  from private.elo_seo_rank_cache_meta m
  cross join scopes s
  cross join public.site_data sd
  left join private.elo_seo_rank_cache c on c.scope_key=s.scope_key
  left join lateral (
    select r->>'name' as name
    from jsonb_array_elements(sd.data->'runners') r
    where r->>'id' = c.runner_id
    limit 1
  ) runner on true
  where m.id = 1
    and sd.id = 1
    and exists (
      select 1
      from public.runner_accounts ra
      join public.runner_signup_private sp on sp.user_id = ra.user_id
      where ra.runner_id::text = c.runner_id
        and ra.status = 'approved'
        and sp.publication_consent is true
    )
  order by s.scope_key, c.rank;
$function$;

-- Le Worker public utilise cette fonction pour n'afficher que les identités consentantes.
-- Elle ne renvoie aucun nom, score ni résultat privé : uniquement les identifiants explicitement publiables.
create or replace function public.elo_seo_public_runner_ids()
returns table(runner_id text)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select distinct ra.runner_id::text
  from public.runner_accounts ra
  join public.runner_signup_private sp on sp.user_id = ra.user_id
  where ra.status = 'approved'
    and sp.publication_consent is true
    and ra.runner_id is not null;
$function$;

-- Fonction séparée, réservée à l'administrateur, pour le recalcul du cache SEO.
create or replace function public.elo_seo_admin_runner_ids()
returns table(runner_id text)
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if auth.uid() is distinct from '26789cc4-2ac3-4129-95c8-2234b1dc748d'::uuid then
    raise exception 'Accès administrateur refusé.' using errcode = '42501';
  end if;

  return query
  select distinct ra.runner_id::text
  from public.runner_accounts ra
  join public.runner_signup_private sp on sp.user_id = ra.user_id
  where ra.status = 'approved'
    and sp.publication_consent is true
    and ra.runner_id is not null;
end;
$function$;

revoke all on function public.elo_seo_admin_runner_ids() from public, anon;
grant execute on function public.elo_seo_admin_runner_ids() to authenticated;
