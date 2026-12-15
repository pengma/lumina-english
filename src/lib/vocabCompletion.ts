export interface CompletionSlot {
  index: number;
  char: string;
  isBlank: boolean;
  blankOrder: number;
}

function hashWord(word: string): number {
  let hash = 0;
  for (let i = 0; i < word.length; i++) {
    hash = (hash * 31 + word.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function pickBlankOffsetsForToken(token: string, isSingleTokenWord: boolean): Set<number> {
  const len = token.length;
  const blanks = new Set<number>();

  if (len <= 0) return blanks;
  if (len === 1) {
    if (isSingleTokenWord) blanks.add(0);
    return blanks;
  }
  if (len === 2) {
    blanks.add(1);
    return blanks;
  }
  if (len === 3) {
    blanks.add(1);
    return blanks;
  }
  if (len === 4) {
    // e.g. Name -> N_m_
    blanks.add(1);
    blanks.add(3);
    return blanks;
  }

  const targetCount = Math.min(len - 2, Math.max(2, Math.round(len * 0.42)));
  const seed = hashWord(token.toLowerCase());
  const startOffset = seed % 2 === 0 ? 1 : 2;

  // 第一轮：间隔抽取（保持首字母可见，尽量避免连续多个空）
  for (let i = startOffset; i < len && blanks.size < targetCount; i += 2) {
    blanks.add(i);
  }

  // 第二轮：若数量不足，从剩余位置（跳过首字母）按确定性步长补齐
  if (blanks.size < targetCount) {
    const fallbackStart = startOffset === 1 ? 2 : 1;
    for (let i = fallbackStart; i < len && blanks.size < targetCount; i += 2) {
      blanks.add(i);
    }
  }

  return blanks;
}

export function buildCompletionSlots(word: string): CompletionSlot[] {
  const letterRuns: Array<{ start: number; text: string }> = [];
  const regex = /[a-zA-Z]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(word)) !== null) {
    letterRuns.push({ start: match.index, text: match[0] });
  }

  const blankIndices = new Set<number>();
  const isSingleTokenWord = letterRuns.length === 1;

  for (const run of letterRuns) {
    const tokenBlanks = pickBlankOffsetsForToken(run.text, isSingleTokenWord);
    for (const offset of tokenBlanks) {
      blankIndices.add(run.start + offset);
    }
  }

  let blankOrder = 0;
  const slots: CompletionSlot[] = [];
  for (let i = 0; i < word.length; i++) {
    const isBlank = blankIndices.has(i);
    slots.push({
      index: i,
      char: word[i],
      isBlank,
      blankOrder: isBlank ? blankOrder++ : -1,
    });
  }

  return slots;
}
