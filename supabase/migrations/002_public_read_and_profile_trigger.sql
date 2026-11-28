-- 002: 支持免登录查看公共题库 + 新用户自动创建档案 + FSRS 间隔字段

-- 1. 放开公共词库与阅读题的匿名只读权限（支持免登录学习）
drop policy if exists "Authenticated read vocab" on public.vocab_words;
create policy "Public read vocab" on public.vocab_words
  for select using (true);

drop policy if exists "Authenticated read passages" on public.reading_passages;
create policy "Public read passages" on public.reading_passages
  for select using (true);

drop policy if exists "Authenticated read questions" on public.reading_questions;
create policy "Public read questions" on public.reading_questions
  for select using (true);

-- 2. 为 user_vocab_progress 补充 interval_days 字段方便直接查询下次间隔
alter table public.user_vocab_progress
  add column if not exists interval_days int not null default 0;

-- 3. 新用户注册时自动创建 profiles 记录
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(split_part(new.email, '@', 1), '同学'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
