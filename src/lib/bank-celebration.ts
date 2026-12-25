import {
  SHADOWING_SENTENCES,
  SPEAKING_CUE_CARDS,
  type JuniorGradeTag,
} from "@/data/speaking-ielts";
import { JUNIOR_ROLEPLAY_DIALOGUES } from "@/data/speaking-junior-dialogues";
import { HIGH_ROLEPLAY_DIALOGUES } from "@/data/speaking-high-dialogues";
import { LISTENING_DIALOGUES } from "@/data/modules";
import type { UiLanguage } from "@/lib/i18n";
import { getMasteredIds, removeMasteredIds, resetMasteredIds } from "@/lib/mastery";
import {
  clearCloudMasteredIds,
  clearCloudMasteredItemIds,
  fetchCachedPoolMetaIds,
  fetchCloudMasteredIds,
  fetchCloudVocabMasteredIds,
  resetStageVocabProgress,
} from "@/lib/repository";
import {
  STAGE_GRADE_LABELS_ZH,
  type HighGrade,
  type HighScopeGrade,
  type JuniorGrade,
  type JuniorScopeGrade,
  type StageGrade,
  type XiaoxueGrade,
  type XiaoxueScopeGrade,
} from "@/lib/xiaoxue-grade";
import type { LearningStage } from "@/types/learning";

export type BankModuleKey = "vocab" | "grammar" | "reading" | "listening" | "speaking";

export interface BankCelebrationCopy {
  badgeZh: string;
  badgeEn: string;
  headlineZh: string;
  headlineEn: string;
  messageZh: string;
  messageEn: string;
  quoteEn: string;
  quoteZh: string;
  theme: "indigo" | "violet" | "emerald" | "sky" | "rose";
}

export interface NextLevelActionContext {
  setStage: (stage: LearningStage) => void;
  setXiaoxueGrade: (g: XiaoxueGrade) => void;
  setXiaoxueScopeGrade: (s: XiaoxueScopeGrade) => void;
  setZhongkaoGrade: (g: JuniorGrade) => void;
  setZhongkaoScopeGrade: (s: JuniorScopeGrade) => void;
  setGaokaoGrade: (g: HighGrade) => void;
  setGaokaoScopeGrade: (s: HighScopeGrade) => void;
}

export interface NextLevelTarget {
  labelZh: string;
  labelEn: string;
  apply: (ctx: NextLevelActionContext) => void;
}

export function getScopeDisplayLabel(
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  lang: UiLanguage
): string {
  const isEn = lang === "en";
  if (stage === "xiaoxue") {
    if (typeof activeGradeLevel === "number" && activeGradeLevel >= 1 && activeGradeLevel <= 6) {
      return isEn
        ? `Grade ${activeGradeLevel}`
        : `小学${STAGE_GRADE_LABELS_ZH[activeGradeLevel as StageGrade]}`;
    }
    return isEn ? "Primary English" : "小学英语";
  }
  if (stage === "zhongkao") {
    if (typeof activeGradeLevel === "number" && activeGradeLevel >= 7 && activeGradeLevel <= 9) {
      return isEn
        ? `Grade ${activeGradeLevel}`
        : STAGE_GRADE_LABELS_ZH[activeGradeLevel as StageGrade];
    }
    return isEn ? "Junior High English" : "初中英语";
  }
  if (stage === "gaokao") {
    if (typeof activeGradeLevel === "number" && activeGradeLevel >= 10 && activeGradeLevel <= 12) {
      return isEn
        ? `Grade ${activeGradeLevel}`
        : STAGE_GRADE_LABELS_ZH[activeGradeLevel as StageGrade];
    }
    return isEn ? "High School English" : "高中英语";
  }
  return isEn ? "IELTS English" : "雅思英语";
}

export function getGrandScopeLabel(
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  lang: UiLanguage
): string {
  const base = getScopeDisplayLabel(stage, activeGradeLevel, lang);
  if (lang === "en") return base;
  if (base.endsWith("英语")) return `整个${base}`;
  return `整个${base}英语`;
}

export function getModuleShortLabel(module: BankModuleKey, lang: UiLanguage): string {
  const isEn = lang === "en";
  switch (module) {
    case "vocab":
      return isEn ? "Vocabulary" : "单词卡片";
    case "grammar":
      return isEn ? "Grammar" : "语法练习";
    case "reading":
      return isEn ? "Reading" : "阅读理解";
    case "listening":
      return isEn ? "Listening" : "听力精听";
    case "speaking":
      return isEn ? "Speaking" : "AI 口语";
  }
}

export function getModuleBankCelebrationCopy(
  module: BankModuleKey,
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  totalCount: number,
  username?: string | null
): BankCelebrationCopy {
  const scopeZh = getScopeDisplayLabel(stage, activeGradeLevel, "zh");
  const scopeEn = getScopeDisplayLabel(stage, activeGradeLevel, "en");
  const countText = totalCount > 0 ? String(totalCount) : "";
  const cleanName = (username || "").trim();
  const prefixZh = cleanName ? `${cleanName}，` : "";
  const prefixEn = cleanName ? `${cleanName}, ` : "";

  switch (module) {
    case "vocab":
      return {
        badgeZh: "单词词库 100% 通关",
        badgeEn: "100% VOCABULARY MASTERED",
        headlineZh: `${prefixZh}恭喜通关${scopeZh}全部单词！`,
        headlineEn: `${prefixEn}Congrats! ${scopeEn} Vocabulary Mastered!`,
        messageZh: countText
          ? `太棒啦！${scopeZh}词库里全部 ${countText} 个单词已经被你一个个点亮。每一次认真记忆和拼写，都在为你搭起闪闪发光的英语词汇城堡！`
          : `太棒啦！${scopeZh}词库里的单词已经被你全部收入囊中。每一次认真记忆和拼写，都在为你搭起闪闪发光的英语词汇城堡！`,
        messageEn: countText
          ? `Incredible! You've unlocked all ${countText} words in ${scopeEn}. Every flashcard and spelling check built a stronger vocabulary castle!`
          : `Incredible! You've mastered every word in ${scopeEn}. Every review brought you closer to effortless fluency!`,
        quoteEn: "Every new word you master opens a brighter window to the world.",
        quoteZh: "你记住的每一个单词，都在为你推开一扇更广阔的世界之窗。",
        theme: "indigo",
      };

    case "grammar":
      return {
        badgeZh: "语法题库 100% 通关",
        badgeEn: "100% GRAMMAR MASTERED",
        headlineZh: `${prefixZh}恭喜攻克${scopeZh}全部语法题！`,
        headlineEn: `${prefixEn}Congrats! ${scopeEn} Grammar Mastered!`,
        messageZh: countText
          ? `太厉害了！时态、从句、句型搭配全都被你稳稳拿下，${scopeZh}全部 ${countText} 道语法专项题圆满通关！你已经掌握了写出地道英文的“黄金骨架”！`
          : `太厉害了！时态、从句、句型搭配全都被你稳稳拿下，${scopeZh}语法专项题库圆满通关！你已经掌握了写出地道英文的“黄金骨架”！`,
        messageEn: countText
          ? `Brilliant work! Tenses, clauses, and tricky rules — you conquered all ${countText} grammar questions in ${scopeEn}. Your English foundation is rock-solid!`
          : `Brilliant work! You conquered the entire ${scopeEn} grammar bank. Your English foundation is rock-solid!`,
        quoteEn: "Clear grammar turns scattered words into confident, shining sentences.",
        quoteZh: "扎实的语法，让每一个句子都自信有力、闪闪发光。",
        theme: "violet",
      };

    case "reading":
      return {
        badgeZh: "阅读题库 100% 通关",
        badgeEn: "100% READING COMPLETED",
        headlineZh: `${prefixZh}恭喜读完${scopeZh}全部阅读理解！`,
        headlineEn: `${prefixEn}Congrats! ${scopeEn} Reading Completed!`,
        messageZh: countText
          ? `真为你骄傲！你静下心来精读完了${scopeZh}全部 ${countText} 篇英文文章，读懂了字里行间的故事与逻辑。坚持阅读的孩子，眼界一定无比开阔！`
          : `真为你骄傲！你静下心来精读完了${scopeZh}全部英文文章，读懂了字里行间的故事与逻辑。坚持阅读的孩子，眼界一定无比开阔！`,
        messageEn: countText
          ? `So proud of you! You thoughtfully read and solved all ${countText} passages in ${scopeEn}. Every story you finish expands your mind and horizons!`
          : `So proud of you! You finished every reading passage in ${scopeEn}. Keep exploring the world through English stories!`,
        quoteEn: "Deep reading quietly builds wisdom, empathy, and lifelong curiosity.",
        quoteZh: "沉下心读过的每一篇文章，都会变成你受益终生的底气。",
        theme: "emerald",
      };

    case "listening":
      return {
        badgeZh: "听力题库 100% 通关",
        badgeEn: "100% LISTENING COMPLETED",
        headlineZh: `${prefixZh}恭喜听完${scopeZh}全部听力素材！`,
        headlineEn: `${prefixEn}Congrats! ${scopeEn} Listening Completed!`,
        messageZh: countText
          ? `太赞啦！一次次专注盲听与逐句精听，你完成了${scopeZh}全部 ${countText} 篇听力训练！你的“英语小耳朵”已经越来越敏锐，真实对话也难不倒你啦！`
          : `太赞啦！一次次专注盲听与逐句精听，你完成了${scopeZh}全部听力训练！你的“英语小耳朵”已经越来越敏锐，真实对话也难不倒你啦！`,
        messageEn: countText
          ? `Amazing focus! Through blind listening and careful dictation, you completed all ${countText} listening tracks in ${scopeEn}. Your English ears are sharper than ever!`
          : `Amazing focus! You completed the entire ${scopeEn} listening bank. Your English ears are sharper than ever!`,
        quoteEn: "Sharp ears grow from patient listening — one sentence at a time.",
        quoteZh: "敏锐的英语语感，来自你一遍又一遍耐心倾听的积累。",
        theme: "sky",
      };

    case "speaking":
      return {
        badgeZh: "口语题库 100% 通关",
        badgeEn: "100% SPEAKING MASTERED",
        headlineZh: `${prefixZh}恭喜通关${scopeZh}全部口语训练！`,
        headlineEn: `${prefixEn}Congrats! ${scopeEn} Speaking Mastered!`,
        messageZh: countText
          ? `为你热烈鼓掌！敢开口就已经赢了一半，而你坚持把${scopeZh}全部 ${countText} 组口语练习都大声练完了！越来越自信流利的英文表达，就是你最棒的超能力！`
          : `为你热烈鼓掌！敢开口就已经赢了一半，而你坚持把${scopeZh}口语题库全部大声练完了！越来越自信流利的英文表达，就是你最棒的超能力！`,
        messageEn: countText
          ? `Huge applause! Speaking aloud takes real courage, and you completed all ${countText} speaking challenges in ${scopeEn}. Confident English is becoming your superpower!`
          : `Huge applause! You completed every speaking challenge in ${scopeEn}. Confident, natural English is becoming your superpower!`,
        quoteEn: "Every brave sentence you speak aloud brings fluency to life.",
        quoteZh: "你勇敢说出的每一句英文，都在让流利表达照进现实。",
        theme: "rose",
      };
  }
}

export function getNextLevelTarget(
  stage: LearningStage,
  activeGradeLevel: number | undefined
): NextLevelTarget | null {
  if (stage === "xiaoxue") {
    if (typeof activeGradeLevel === "number" && activeGradeLevel >= 1 && activeGradeLevel <= 5) {
      const next = (activeGradeLevel + 1) as XiaoxueGrade;
      return {
        labelZh: `小学${STAGE_GRADE_LABELS_ZH[next]}`,
        labelEn: `Grade ${next}`,
        apply: (ctx) => {
          ctx.setXiaoxueGrade(next);
          ctx.setXiaoxueScopeGrade(next);
        },
      };
    }
    if (activeGradeLevel === 6) {
      return {
        labelZh: "初中七年级",
        labelEn: "Grade 7 (Junior High)",
        apply: (ctx) => {
          ctx.setStage("zhongkao");
          ctx.setZhongkaoGrade(7);
          ctx.setZhongkaoScopeGrade(7);
        },
      };
    }
    return {
      labelZh: "初中英语",
      labelEn: "Junior High",
      apply: (ctx) => {
        ctx.setStage("zhongkao");
        ctx.setZhongkaoGrade(7);
        ctx.setZhongkaoScopeGrade("all");
      },
    };
  }

  if (stage === "zhongkao") {
    if (activeGradeLevel === 7 || activeGradeLevel === 8) {
      const next = (activeGradeLevel + 1) as JuniorGrade;
      return {
        labelZh: STAGE_GRADE_LABELS_ZH[next],
        labelEn: `Grade ${next}`,
        apply: (ctx) => {
          ctx.setZhongkaoGrade(next);
          ctx.setZhongkaoScopeGrade(next);
        },
      };
    }
    if (activeGradeLevel === 9) {
      return {
        labelZh: "高中高一",
        labelEn: "Grade 10 (High School)",
        apply: (ctx) => {
          ctx.setStage("gaokao");
          ctx.setGaokaoGrade(10);
          ctx.setGaokaoScopeGrade(10);
        },
      };
    }
    return {
      labelZh: "高中英语",
      labelEn: "High School",
      apply: (ctx) => {
        ctx.setStage("gaokao");
        ctx.setGaokaoGrade(10);
        ctx.setGaokaoScopeGrade("all");
      },
    };
  }

  if (stage === "gaokao") {
    if (activeGradeLevel === 10 || activeGradeLevel === 11) {
      const next = (activeGradeLevel + 1) as HighGrade;
      return {
        labelZh: STAGE_GRADE_LABELS_ZH[next],
        labelEn: `Grade ${next}`,
        apply: (ctx) => {
          ctx.setGaokaoGrade(next);
          ctx.setGaokaoScopeGrade(next);
        },
      };
    }
    return {
      labelZh: "雅思英语",
      labelEn: "IELTS",
      apply: (ctx) => {
        ctx.setStage("ielts");
      },
    };
  }

  return null;
}

export function getSpeakingBankIds(
  stage: LearningStage,
  activeGradeLevel: number | undefined
): { cueIds: string[]; shadowIds: string[]; totalCount: number } {
  if (stage === "xiaoxue") {
    const byTrack = SHADOWING_SENTENCES.filter((s) => s.track === "xiaoxue");
    const filtered =
      typeof activeGradeLevel === "number"
        ? byTrack.filter((s) => s.gradeLevel === undefined || s.gradeLevel <= activeGradeLevel)
        : byTrack;
    const list = filtered.length > 0 ? filtered : byTrack;
    const shadowIds = list.map((s) => s.id);
    return { cueIds: [], shadowIds, totalCount: shadowIds.length };
  }

  const track = stage === "ielts" ? "ielts" : "pep9";
  const juniorTag =
    stage === "zhongkao" && (activeGradeLevel === 7 || activeGradeLevel === 8 || activeGradeLevel === 9)
      ? (`g${activeGradeLevel}` as JuniorGradeTag)
      : null;

  const cueIds = SPEAKING_CUE_CARDS.filter((c) => {
    if (c.track !== track) return false;
    if (stage === "zhongkao" && juniorTag) return c.gradeTag === juniorTag;
    return true;
  }).map((c) => c.id);

  const baseRoleplay =
    stage === "gaokao" || stage === "ielts" ? HIGH_ROLEPLAY_DIALOGUES : JUNIOR_ROLEPLAY_DIALOGUES;
  const rpTag =
    (stage === "zhongkao" && (activeGradeLevel === 7 || activeGradeLevel === 8 || activeGradeLevel === 9)) ||
    (stage === "gaokao" && (activeGradeLevel === 10 || activeGradeLevel === 11 || activeGradeLevel === 12))
      ? `g${activeGradeLevel}`
      : null;

  const shadowIds = baseRoleplay
    .filter((d) => (!rpTag ? true : d.gradeTag === rpTag))
    .map((d) => d.id);

  return {
    cueIds,
    shadowIds,
    totalCount: cueIds.length + shadowIds.length,
  };
}

function getCelebrationStorageKey(
  userId: string | null | undefined,
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  suffix: BankModuleKey | "all5"
): string {
  return `lumina_bank_celebrated_v1_${userId || "guest"}_${stage}_${activeGradeLevel ?? "all"}_${suffix}`;
}

export function hasCelebratedBank(
  userId: string | null | undefined,
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  suffix: BankModuleKey | "all5"
): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(getCelebrationStorageKey(userId, stage, activeGradeLevel, suffix)) === "1";
  } catch {
    return false;
  }
}

export function markBankCelebrated(
  userId: string | null | undefined,
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  suffix: BankModuleKey | "all5"
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getCelebrationStorageKey(userId, stage, activeGradeLevel, suffix), "1");
  } catch {
    // ignore storage errors
  }
}

export function clearBankCelebrated(
  userId: string | null | undefined,
  stage: LearningStage,
  activeGradeLevel: number | undefined,
  suffix?: BankModuleKey | "all5"
): void {
  if (typeof window === "undefined") return;
  try {
    const uid = userId || "guest";
    const stagePrefix = `lumina_bank_celebrated_v1_${uid}_${stage}_`;
    if (suffix) {
      window.localStorage.removeItem(getCelebrationStorageKey(userId, stage, activeGradeLevel, suffix));
      window.localStorage.removeItem(getCelebrationStorageKey(userId, stage, activeGradeLevel, "all5"));
      // 同时清理同阶段其他年级视角下该模块与全满贯的旧庆祝标记，避免重刷后切回“全部”无法再触发
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(stagePrefix) && (key.endsWith(`_${suffix}`) || key.endsWith("_all5"))) {
          window.localStorage.removeItem(key);
        }
      }
      return;
    }
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(stagePrefix)) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function isAllIdsCovered(requiredIds: string[], masteredIds: string[]): boolean {
  if (requiredIds.length === 0) return false;
  const set = new Set(masteredIds.map(String));
  for (const id of requiredIds) {
    if (!set.has(String(id))) return false;
  }
  return true;
}

function getLocalListeningIdsForScope(stage: LearningStage, activeGradeLevel?: number): string[] {
  const isGradeFiltered =
    (stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao") &&
    typeof activeGradeLevel === "number";
  return LISTENING_DIALOGUES.filter(
    (d) =>
      d.stage === stage &&
      (!isGradeFiltered ||
        (d.gradeLevel !== undefined
          ? d.gradeLevel === activeGradeLevel!
          : stage === "xiaoxue"
          ? activeGradeLevel === 3
          : stage === "zhongkao"
          ? activeGradeLevel === 9
          : true))
  ).map((d) => d.id);
}

/**
 * 检查当前阶段（或当前指定年级范围）下五大题库（单词、语法、阅读、听力、口语）是否已全部 100% 通关。
 * 优先使用本地缓存 + 24h 池元数据，零多余流量；若本地某模块记录不足且已登录，再轻量补查云端。
 */
export async function checkAllFiveBanksMastered(params: {
  userId?: string | null;
  stage: LearningStage;
  activeGradeLevel?: number;
  justCompletedModule?: BankModuleKey;
}): Promise<boolean> {
  const { userId, stage, activeGradeLevel, justCompletedModule } = params;

  try {
    // 1. Check Speaking first (purely local dataset, instant)
    if (justCompletedModule !== "speaking") {
      const speakingIds = getSpeakingBankIds(stage, activeGradeLevel);
      if (speakingIds.totalCount === 0) return false;

      let cueMastered = getMasteredIds("speaking_cue", userId, stage);
      let shadowMastered = getMasteredIds("speaking_shadow", userId, stage);

      let cueOk = speakingIds.cueIds.length === 0 || isAllIdsCovered(speakingIds.cueIds, cueMastered);
      let shadowOk =
        speakingIds.shadowIds.length === 0 || isAllIdsCovered(speakingIds.shadowIds, shadowMastered);

      if (userId && (!cueOk || !shadowOk)) {
        const [cloudCue, cloudShadow] = await Promise.all([
          !cueOk ? fetchCloudMasteredIds(userId, "speaking_cue", stage) : Promise.resolve([]),
          !shadowOk ? fetchCloudMasteredIds(userId, "speaking_shadow", stage) : Promise.resolve([]),
        ]);
        if (!cueOk) {
          cueMastered = Array.from(new Set([...cueMastered, ...cloudCue]));
          cueOk = isAllIdsCovered(speakingIds.cueIds, cueMastered);
        }
        if (!shadowOk) {
          shadowMastered = Array.from(new Set([...shadowMastered, ...cloudShadow]));
          shadowOk = isAllIdsCovered(speakingIds.shadowIds, shadowMastered);
        }
      }

      if (!cueOk || !shadowOk) return false;
    }

    // 2. Check the 4 Supabase-backed pools (cached in localStorage for 24h)
    const poolModules: Array<"vocab" | "grammar" | "reading" | "listening"> = [
      "vocab",
      "grammar",
      "reading",
      "listening",
    ];

    const checks = await Promise.all(
      poolModules.map(async (mod) => {
        if (mod === justCompletedModule) return true;
        const remotePoolIds = await fetchCachedPoolMetaIds(mod, stage, activeGradeLevel);
        const poolIds =
          mod === "listening"
            ? Array.from(new Set([...remotePoolIds, ...getLocalListeningIdsForScope(stage, activeGradeLevel)]))
            : remotePoolIds;
        if (poolIds.length === 0) return false;

        let localMastered = getMasteredIds(mod, userId, stage);
        if (isAllIdsCovered(poolIds, localMastered)) return true;

        if (userId) {
          const cloudMastered =
            mod === "vocab"
              ? await fetchCloudVocabMasteredIds(userId, stage, activeGradeLevel)
              : await fetchCloudMasteredIds(userId, mod, stage);
          localMastered = Array.from(new Set([...localMastered, ...cloudMastered]));
          return isAllIdsCovered(poolIds, localMastered);
        }

        return false;
      })
    );

    return checks.every(Boolean);
  } catch {
    return false;
  }
}

export async function resetAllFiveBanksForStage(
  userId: string | null | undefined,
  stage: LearningStage,
  activeGradeLevel?: number
): Promise<void> {
  const isGradeScoped =
    (stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao") &&
    typeof activeGradeLevel === "number";

  clearBankCelebrated(userId, stage, activeGradeLevel);

  // 同步清理对应范围各模块当日会话快照，避免重刷后切到其他模块读到旧的 100% 空队列缓存
  if (typeof window !== "undefined") {
    try {
      const uid = userId || "guest";
      const sessionPrefixes = isGradeScoped
        ? [
            `lumina_vocab_session_${uid}_${stage}_g${activeGradeLevel}`,
            `lumina_grammar_session_${uid}_${stage}_g${activeGradeLevel}_`,
            `lumina_reading_session_${uid}_${stage}_${activeGradeLevel}`,
            `lumina_listening_session_${uid}_${stage}_${activeGradeLevel}`,
          ]
        : [
            `lumina_vocab_session_${uid}_${stage}`,
            `lumina_grammar_session_${uid}_${stage}`,
            `lumina_reading_session_${uid}_${stage}`,
            `lumina_listening_session_${uid}_${stage}`,
          ];
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (key && sessionPrefixes.some((prefix) => key.startsWith(prefix))) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  // 若当前是在单个年级范围（如初一/九年级）触发全科重刷，只清除该年级的题目记录，绝不误删同学段其他年级历史进度
  if (isGradeScoped) {
    const [vocabIds, grammarIds, readingIds, listeningRemoteIds] = await Promise.all([
      fetchCachedPoolMetaIds("vocab", stage, activeGradeLevel),
      fetchCachedPoolMetaIds("grammar", stage, activeGradeLevel),
      fetchCachedPoolMetaIds("reading", stage, activeGradeLevel),
      fetchCachedPoolMetaIds("listening", stage, activeGradeLevel),
    ]);
    const listeningIds = Array.from(
      new Set([...listeningRemoteIds, ...getLocalListeningIdsForScope(stage, activeGradeLevel)])
    );
    const speakingIds = getSpeakingBankIds(stage, activeGradeLevel);

    if (vocabIds.length > 0) removeMasteredIds("vocab", vocabIds, userId, stage);
    if (grammarIds.length > 0) removeMasteredIds("grammar", grammarIds, userId, stage);
    if (readingIds.length > 0) removeMasteredIds("reading", readingIds, userId, stage);
    if (listeningIds.length > 0) removeMasteredIds("listening", listeningIds, userId, stage);
    if (speakingIds.cueIds.length > 0) removeMasteredIds("speaking_cue", speakingIds.cueIds, userId, stage);
    if (speakingIds.shadowIds.length > 0) {
      removeMasteredIds("speaking_shadow", speakingIds.shadowIds, userId, stage);
    }

    if (userId) {
      await Promise.all([
        vocabIds.length > 0 ? resetStageVocabProgress(userId, vocabIds) : Promise.resolve(),
        grammarIds.length > 0
          ? clearCloudMasteredItemIds(userId, "grammar", stage, grammarIds)
          : Promise.resolve(),
        readingIds.length > 0
          ? clearCloudMasteredItemIds(userId, "reading", stage, readingIds)
          : Promise.resolve(),
        listeningIds.length > 0
          ? clearCloudMasteredItemIds(userId, "listening", stage, listeningIds)
          : Promise.resolve(),
        speakingIds.cueIds.length > 0
          ? clearCloudMasteredItemIds(userId, "speaking_cue", stage, speakingIds.cueIds)
          : Promise.resolve(),
        speakingIds.shadowIds.length > 0
          ? clearCloudMasteredItemIds(userId, "speaking_shadow", stage, speakingIds.shadowIds)
          : Promise.resolve(),
      ]);
    }
    return;
  }

  const vocabLocalIds = getMasteredIds("vocab", userId, stage);
  resetMasteredIds("vocab", userId, stage);
  resetMasteredIds("grammar", userId, stage);
  resetMasteredIds("reading", userId, stage);
  resetMasteredIds("listening", userId, stage);
  resetMasteredIds("speaking_cue", userId, stage);
  resetMasteredIds("speaking_shadow", userId, stage);

  if (userId) {
    const cloudVocabIds = await fetchCloudVocabMasteredIds(userId, stage, activeGradeLevel);
    const allVocabIds = Array.from(new Set([...vocabLocalIds, ...cloudVocabIds]));
    await Promise.all([
      allVocabIds.length > 0 ? resetStageVocabProgress(userId, allVocabIds) : Promise.resolve(),
      clearCloudMasteredIds(userId, "grammar", stage),
      clearCloudMasteredIds(userId, "reading", stage),
      clearCloudMasteredIds(userId, "listening", stage),
      clearCloudMasteredIds(userId, "speaking_cue", stage),
      clearCloudMasteredIds(userId, "speaking_shadow", stage),
    ]);
  }
}
