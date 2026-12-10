-- Editorial calendar entries are separate from organizer submissions.
-- Public users can read published entries; no client-side write access is granted.
create table if not exists public.elo_editorial_upcoming_courses (
  id uuid primary key default gen_random_uuid(),
  race_name text not null,
  race_date date not null,
  department text not null check (department in ('Maine-et-Loire','Mayenne','Sarthe')),
  discipline text not null check (discipline in ('route','nature')),
  distance text,
  location text,
  registration_url text,
  poster_url text,
  description text,
  source_url text not null,
  date_status text not null default 'estimated' check (date_status in ('confirmed','estimated')),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (race_name, race_date, department)
);

create index if not exists elo_editorial_upcoming_courses_date_idx
  on public.elo_editorial_upcoming_courses (race_date);
create index if not exists elo_editorial_upcoming_courses_dept_date_idx
  on public.elo_editorial_upcoming_courses (department, race_date);

alter table public.elo_editorial_upcoming_courses enable row level security;

drop policy if exists "Public can read published editorial upcoming courses"
  on public.elo_editorial_upcoming_courses;
create policy "Public can read published editorial upcoming courses"
  on public.elo_editorial_upcoming_courses
  for select to anon, authenticated
  using (is_published = true);

grant select on public.elo_editorial_upcoming_courses to anon, authenticated;
