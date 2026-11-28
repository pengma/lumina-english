-- 004: 语法专项题库表与听力精听素材表（支持免登录公共只读）

create table if not exists public.grammar_questions (
  id text primary key,
  stage learning_stage not null default 'zhongkao',
  category text not null,
  topic text not null,
  sentence_parts jsonb not null,
  options jsonb not null,
  answer int not null,
  rule text not null,
  explanation text not null,
  ielts_upgrade text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.listening_dialogues (
  id text primary key,
  stage learning_stage not null default 'zhongkao',
  title text not null,
  topic text not null,
  lines jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.grammar_questions enable row level security;
alter table public.listening_dialogues enable row level security;

drop policy if exists "Public read grammar" on public.grammar_questions;
create policy "Public read grammar" on public.grammar_questions
  for select using (true);

drop policy if exists "Public read listening" on public.listening_dialogues;
create policy "Public read listening" on public.listening_dialogues
  for select using (true);
