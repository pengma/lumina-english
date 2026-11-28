-- Lumina English: Supabase PostgreSQL Schema
-- 支持 中考 (zhongkao) -> 高中 (gaokao) -> 雅思 (ielts) 平滑演进

create type learning_stage as enum ('zhongkao', 'gaokao', 'ielts');

-- 1. 用户档案与阶段偏好
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '同学',
  current_stage learning_stage not null default 'zhongkao',
  daily_vocab_target int not null default 20,
  streak_days int not null default 0,
  last_study_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. 分阶段词库表（预留雅思同义替换字段）
create table if not exists public.vocab_words (
  id uuid primary key default gen_random_uuid(),
  word text not null unique,
  ipa text not null,
  pos text not null,
  meaning text not null,
  example_en text not null,
  example_zh text not null,
  collocation text,
  ielts_synonyms text[] not null default '{}',
  stage learning_stage not null default 'zhongkao',
  created_at timestamptz not null default now()
);

-- 3. 单词 FSRS 间隔重复进度表
create table if not exists public.user_vocab_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  word_id uuid not null references public.vocab_words(id) on delete cascade,
  stability real not null default 0,
  difficulty real not null default 5,
  reps int not null default 0,
  lapses int not null default 0,
  state text not null default 'new', -- new | learning | review | relearning
  due_at timestamptz not null default now(),
  last_reviewed_at timestamptz,
  unique (user_id, word_id)
);

-- 4. 阅读理解文章表
create table if not exists public.reading_passages (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kicker text not null,
  stage learning_stage not null default 'zhongkao',
  word_count int not null default 200,
  estimated_minutes int not null default 8,
  paragraphs jsonb not null,       -- [{ id, html_tokens, evidence_spans }]
  dictionary jsonb not null default '{}'::jsonb,
  grammar_notes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 5. 阅读理解题目表
create table if not exists public.reading_questions (
  id uuid primary key default gen_random_uuid(),
  passage_id uuid not null references public.reading_passages(id) on delete cascade,
  sort_order int not null default 1,
  question_type text not null,     -- 细节理解题 / 推理判断题 / 主旨大意题 / T-F-NG
  prompt text not null,
  options jsonb not null,          -- string[]
  correct_index int not null,
  evidence_id text,
  explanation text not null
);

-- 6. 个人生词本
create table if not exists public.saved_words (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  word text not null,
  ipa text,
  meaning text not null,
  source_context text,
  created_at timestamptz not null default now(),
  unique (user_id, word)
);

-- 7. AI 提示词与评分模板（按阶段动态切换中考/雅思标准）
create table if not exists public.ai_prompt_templates (
  id uuid primary key default gen_random_uuid(),
  module text not null,            -- grammar | reading | speaking
  stage learning_stage not null,
  system_prompt text not null,
  rubric jsonb not null default '{}'::jsonb,
  unique (module, stage)
);

-- 启用 Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.user_vocab_progress enable row level security;
alter table public.saved_words enable row level security;
alter table public.vocab_words enable row level security;
alter table public.reading_passages enable row level security;
alter table public.reading_questions enable row level security;

-- 用户仅可读写自己的进度与生词本
create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "Users manage own vocab progress" on public.user_vocab_progress
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own saved words" on public.saved_words
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 词库与阅读文章对已登录用户只读开放
create policy "Authenticated read vocab" on public.vocab_words
  for select using (auth.role() = 'authenticated');

create policy "Authenticated read passages" on public.reading_passages
  for select using (auth.role() = 'authenticated');

create policy "Authenticated read questions" on public.reading_questions
  for select using (auth.role() = 'authenticated');
