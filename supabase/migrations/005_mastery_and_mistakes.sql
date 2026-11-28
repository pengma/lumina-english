-- 005: 语法/阅读/听力已掌握记录云端同步表 + 错题本表

create table if not exists public.user_item_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null, -- 'grammar' | 'reading' | 'listening'
  stage learning_stage not null default 'zhongkao',
  item_id text not null,
  mastered_at timestamptz not null default now(),
  unique (user_id, module, stage, item_id)
);

create table if not exists public.user_wrong_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null, -- 'grammar' | 'reading'
  stage learning_stage not null default 'zhongkao',
  item_id text not null,
  title text not null,
  prompt text not null,
  options jsonb not null,
  correct_index int not null,
  chosen_index int not null,
  explanation text not null,
  wrong_count int not null default 1,
  resolved boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, module, item_id)
);

alter table public.user_item_mastery enable row level security;
alter table public.user_wrong_questions enable row level security;

drop policy if exists "Users manage own item mastery" on public.user_item_mastery;
create policy "Users manage own item mastery" on public.user_item_mastery
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own wrong questions" on public.user_wrong_questions;
create policy "Users manage own wrong questions" on public.user_wrong_questions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
