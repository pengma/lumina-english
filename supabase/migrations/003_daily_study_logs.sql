-- 003: 每日五维学习记录与打卡热力图数据表

create table if not exists public.daily_study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  study_date date not null default current_date,
  vocab_done boolean not null default false,
  grammar_done boolean not null default false,
  reading_done boolean not null default false,
  listening_done boolean not null default false,
  speaking_done boolean not null default false,
  completed_count int not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, study_date)
);

alter table public.daily_study_logs enable row level security;

drop policy if exists "Users manage own daily study logs" on public.daily_study_logs;
create policy "Users manage own daily study logs" on public.daily_study_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
