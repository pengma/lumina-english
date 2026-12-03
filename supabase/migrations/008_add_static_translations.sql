-- 为语法题与阅读理解添加静态中文翻译字段，实现一次生成、永久零 Token 读取
ALTER TABLE public.grammar_questions ADD COLUMN IF NOT EXISTS sentence_zh text;
ALTER TABLE public.reading_passages ADD COLUMN IF NOT EXISTS title_zh text;
