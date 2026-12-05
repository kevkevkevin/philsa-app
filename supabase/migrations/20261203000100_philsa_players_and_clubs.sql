begin;

create table public.philsa_clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 70),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  description text not null default '' check (char_length(description) <= 420),
  website text check (char_length(website) <= 500 and website ~ '^https://[^[:space:]]+$'),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index philsa_clubs_name_city_key on public.philsa_clubs (lower(btrim(name)), lower(btrim(city)));

create table public.philsa_profiles (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 40),
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_]{2,23}$'),
  skill_level smallint not null check (skill_level between 1 and 5),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  club_id uuid references public.philsa_clubs(id) on delete set null,
  avatar text not null check (avatar in ('🐼', '🦊', '🐯', '🦅', '🐙', '🐬', '🦝', '🐸', '🤖', '🌵', '⚡', '✨')),
  created_at timestamptz not null default now()
);
create index philsa_profiles_club_id_idx on public.philsa_profiles (club_id);

create table public.philsa_match_history (
  id uuid not null,
  player_id uuid not null default auth.uid() references public.philsa_profiles(id) on delete cascade,
  session_id uuid,
  venue text not null check (char_length(btrim(venue)) between 1 and 120),
  court text not null check (char_length(btrim(court)) between 1 and 40),
  team_a text[] not null check (cardinality(team_a) = 2 and array_position(team_a, null) is null),
  team_b text[] not null check (cardinality(team_b) = 2 and array_position(team_b, null) is null),
  score_a int not null check (score_a >= 0),
  score_b int not null check (score_b >= 0),
  target int not null check (target in (11, 15, 21)),
  first_server text not null check (char_length(first_server) between 1 and 40),
  first_receiver text not null check (char_length(first_receiver) between 1 and 40),
  played_at timestamptz not null default now(),
  primary key (player_id, id),
  check (greatest(score_a, score_b) >= target and abs(score_a - score_b) >= 2)
);
create index philsa_match_history_player_date_idx on public.philsa_match_history (player_id, played_at desc, id desc);

alter table public.philsa_clubs enable row level security;
alter table public.philsa_profiles enable row level security;
alter table public.philsa_match_history enable row level security;

revoke all on public.philsa_clubs, public.philsa_profiles, public.philsa_match_history from anon, authenticated;
grant select (id, name, city, description, website, created_at) on public.philsa_clubs to anon, authenticated;
grant insert (name, city, description, website) on public.philsa_clubs to authenticated;
grant select (id, display_name, username, skill_level, city, club_id, avatar) on public.philsa_profiles to authenticated;
grant insert (display_name, username, skill_level, city, club_id, avatar),
  update (display_name, username, skill_level, city, club_id, avatar) on public.philsa_profiles to authenticated;
grant select, insert on public.philsa_match_history to authenticated;

create policy "Read club directory" on public.philsa_clubs
  for select to anon, authenticated using (true);
create policy "Players register clubs under their own identity" on public.philsa_clubs
  for insert to authenticated with check
  (created_by = (select auth.uid()) and exists (select 1 from public.philsa_profiles where id = (select auth.uid())));

create policy "Read own player profile" on public.philsa_profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Create own player profile" on public.philsa_profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "Edit own player profile" on public.philsa_profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Read own match history" on public.philsa_match_history
  for select to authenticated using (player_id = (select auth.uid()));
create policy "Record own completed matches" on public.philsa_match_history
  for insert to authenticated with check (player_id = (select auth.uid()));

insert into public.philsa_clubs (name, city, description, created_by)
values ('Phil Saudi Racquet Club', 'Jeddah', 'A racquet club for the pickleball community in Jeddah.', null);

commit;
