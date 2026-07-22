-- LexiRush · initial schema
-- Run with: supabase db push   (or paste into the SQL editor)

-- ── profiles ────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Learner',
  daily_goal int not null default 5 check (daily_goal between 1 and 50),
  last_active_lang text not null default 'fr' check (last_active_lang in ('fr', 'ja', 'zh')),
  xp int not null default 0 check (xp >= 0),
  streak_days int not null default 0,
  last_active_day date,
  sound_enabled boolean not null default true,
  effects_volume real not null default 0.8 check (effects_volume between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── per-word SRS state ──────────────────────────────────────
create table if not exists public.word_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  word_id text not null,            -- e.g. 'fr-27'
  lang text not null check (lang in ('fr', 'ja', 'zh')),
  stage text not null check (stage in ('new', 'learning', 'reviewing', 'mastered')),
  ease real not null default 2.3,
  interval_min int not null default 10,
  due_at timestamptz not null,
  reps int not null default 0,
  lapses int not null default 0,
  streak int not null default 0,
  difficult boolean not null default false,
  learned_at timestamptz not null default now(),
  last_reviewed_at timestamptz not null default now(),
  avg_response_ms int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, word_id)
);

create index if not exists word_progress_due_idx
  on public.word_progress (user_id, lang, due_at);

-- ── review log (analytics / relearning signals) ─────────────
create table if not exists public.reviews_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  word_id text not null,
  mode text not null,
  correct boolean not null,
  response_ms int not null,
  confidence smallint not null check (confidence between 0 and 2),
  at timestamptz not null default now()
);

create index if not exists reviews_log_user_idx on public.reviews_log (user_id, at desc);

-- ── game scores ─────────────────────────────────────────────
create table if not exists public.game_scores (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  game text not null check (game in ('tower', 'army')),
  lang text not null check (lang in ('fr', 'ja', 'zh')),
  score int not null,
  detail text not null default '',
  at timestamptz not null default now()
);

create index if not exists game_scores_user_idx on public.game_scores (user_id, game, score desc);

-- ── daily activity (streaks / goals) ────────────────────────
create table if not exists public.daily_stats (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  learned int not null default 0,
  reviews int not null default 0,
  xp int not null default 0,
  primary key (user_id, day)
);

-- ── row level security: owners only ────────────────────────
alter table public.profiles enable row level security;
alter table public.word_progress enable row level security;
alter table public.reviews_log enable row level security;
alter table public.game_scores enable row level security;
alter table public.daily_stats enable row level security;

create policy "own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "own word progress" on public.word_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own review log" on public.reviews_log
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own game scores" on public.game_scores
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own daily stats" on public.daily_stats
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── private sketch storage ──────────────────────────────────
-- Bucket is private; paths are `${user_id}/${word_id}.png`.
insert into storage.buckets (id, name, public)
values ('sketches', 'sketches', false)
on conflict (id) do nothing;

create policy "own sketches read" on storage.objects
  for select using (
    bucket_id = 'sketches'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "own sketches write" on storage.objects
  for insert with check (
    bucket_id = 'sketches'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "own sketches update" on storage.objects
  for update using (
    bucket_id = 'sketches'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "own sketches delete" on storage.objects
  for delete using (
    bucket_id = 'sketches'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ── auto-create profile on signup ───────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
