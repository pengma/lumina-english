-- 006: 新增小学（1-6年级，陕西西安教材）学段 xiaoxue 及年级分层字段 grade_level
-- 1. 给 learning_stage 枚举增加 'xiaoxue'
ALTER TYPE public.learning_stage ADD VALUE IF NOT EXISTS 'xiaoxue' BEFORE 'zhongkao';

-- 2. 将 vocab_words 唯一约束从 unique(word) 升级为 unique(word, stage)
-- 这样小学 1-6 年级核心词可以完整收录，不会覆盖或影响已有初中/高中/雅思词库及学习记录
ALTER TABLE public.vocab_words DROP CONSTRAINT IF EXISTS vocab_words_word_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vocab_words_word_stage_key'
  ) THEN
    ALTER TABLE public.vocab_words ADD CONSTRAINT vocab_words_word_stage_key UNIQUE (word, stage);
  END IF;
END $$;

-- 3. 为单词、语法、阅读、听力表增加 grade_level 字段（小学 1-6 年级为 1..6，其他学段为 NULL）
ALTER TABLE public.vocab_words ADD COLUMN IF NOT EXISTS grade_level smallint;
ALTER TABLE public.grammar_questions ADD COLUMN IF NOT EXISTS grade_level smallint;
ALTER TABLE public.reading_passages ADD COLUMN IF NOT EXISTS grade_level smallint;
ALTER TABLE public.listening_dialogues ADD COLUMN IF NOT EXISTS grade_level smallint;

CREATE INDEX IF NOT EXISTS idx_vocab_words_stage_grade ON public.vocab_words (stage, grade_level);
CREATE INDEX IF NOT EXISTS idx_grammar_questions_stage_grade ON public.grammar_questions (stage, grade_level);
CREATE INDEX IF NOT EXISTS idx_reading_passages_stage_grade ON public.reading_passages (stage, grade_level);
CREATE INDEX IF NOT EXISTS idx_listening_dialogues_stage_grade ON public.listening_dialogues (stage, grade_level);
