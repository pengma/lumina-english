import type { LearningStage } from "@/types/learning";
import type { UiLanguage } from "@/lib/i18n";

export interface ParentRewardGoal {
  title: string;
  targetDays: number;
  startTotalFullDays: number;
  createdAt: string;
  setBy: "parent" | "self";
  claimedAt?: string | null;
}

export interface ParentCheer {
  id: string;
  from: string;
  message: string;
  createdAt: string;
  seenAt?: string | null;
}

export interface MotivationMetadata {
  frozenDates?: string[];
  rewardGoal?: ParentRewardGoal | null;
  latestCheer?: ParentCheer | null;
}

export interface StreakFreezeSummary {
  consecutiveStreak: number;
  totalFullDays: number;
  availableFreezeCards: number;
  maxFreezeCards: number;
  earnedFreezeCards: number;
  usedFreezeCards: number;
  daysToNextCard: number;
  frozenDates: string[];
  autoProtectedDate: string | null;
}

export const MAX_FREEZE_CARDS = 3;

export function formatLocalYmd(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftLocalYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalYmd(dt);
}

/**
 * 计算累计获得的断签保护卡总数：
 * - 完成第 1 天全勤即赠 1 张新手保护卡，让孩子立刻建立“连胜有兜底”的安全感
 * - 之后每累计 5 天全勤（第 5、10、15... 天）再获得 1 张
 */
export function computeEarnedFreezeCards(totalFullDays: number): number {
  if (totalFullDays <= 0) return 0;
  return 1 + Math.floor(totalFullDays / 5);
}

export function computeDaysToNextFreezeCard(totalFullDays: number): number {
  if (totalFullDays <= 0) return 1;
  const mod = totalFullDays % 5;
  return mod === 0 ? 5 : 5 - mod;
}

/**
 * 归一化并评估连续打卡天数 + 自动消耗断签保护卡逻辑
 * - fullDateSet: 最近 30 天内已完成全部 5 项的日期集合 (YYYY-MM-DD)
 * - totalFullDays: 历史累计全勤天数
 * - existingFrozenDates: 已记录使用保护卡的日期列表
 */
export function evaluateStreakAndFreeze(params: {
  fullDateSet: Set<string>;
  totalFullDays: number;
  existingFrozenDates: string[];
  todayStr?: string;
}): StreakFreezeSummary {
  const todayStr = params.todayStr || formatLocalYmd();
  const yesterdayStr = shiftLocalYmd(todayStr, -1);
  const twoDaysAgoStr = shiftLocalYmd(todayStr, -2);

  // 清洗历史保护日：去重、合法格式、排除未来日期及已真实全勤日期
  const validDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const frozenSet = new Set(
    (params.existingFrozenDates || []).filter(
      (d) => validDateRe.test(d) && d <= todayStr && !params.fullDateSet.has(d)
    )
  );

  const earnedFreezeCards = computeEarnedFreezeCards(params.totalFullDays);
  const availableBeforeAuto = Math.max(0, Math.min(MAX_FREEZE_CARDS, earnedFreezeCards - frozenSet.size));

  let autoProtectedDate: string | null = null;
  // 如果昨天漏签，但前天有打卡（或被保护），且还有可用保护卡 -> 自动为昨天启用 1 张保签卡保住连胜
  if (
    !params.fullDateSet.has(yesterdayStr) &&
    !frozenSet.has(yesterdayStr) &&
    (params.fullDateSet.has(twoDaysAgoStr) || frozenSet.has(twoDaysAgoStr)) &&
    availableBeforeAuto > 0
  ) {
    frozenSet.add(yesterdayStr);
    autoProtectedDate = yesterdayStr;
  }

  // 计算连续打卡天数（真实全勤日计入天数；保护日连接链条不断签，但不虚增真实学习天数）
  let cursor = params.fullDateSet.has(todayStr) ? todayStr : yesterdayStr;
  let consecutiveStreak = 0;
  for (let i = 0; i < 60; i++) {
    if (params.fullDateSet.has(cursor)) {
      consecutiveStreak += 1;
      cursor = shiftLocalYmd(cursor, -1);
    } else if (frozenSet.has(cursor)) {
      cursor = shiftLocalYmd(cursor, -1);
    } else {
      break;
    }
  }

  const usedFreezeCards = frozenSet.size;
  const availableFreezeCards = Math.max(0, Math.min(MAX_FREEZE_CARDS, earnedFreezeCards - usedFreezeCards));
  const frozenDates = Array.from(frozenSet).sort();

  return {
    consecutiveStreak,
    totalFullDays: params.totalFullDays,
    availableFreezeCards,
    maxFreezeCards: MAX_FREEZE_CARDS,
    earnedFreezeCards,
    usedFreezeCards,
    daysToNextCard: computeDaysToNextFreezeCard(params.totalFullDays),
    frozenDates,
    autoProtectedDate,
  };
}

export function sanitizeMotivationMetadata(raw: unknown): MotivationMetadata {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const frozenDates = Array.isArray(obj.frozenDates)
    ? obj.frozenDates.filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-60)
    : [];

  let rewardGoal: ParentRewardGoal | null = null;
  if (obj.rewardGoal && typeof obj.rewardGoal === "object") {
    const g = obj.rewardGoal as Record<string, unknown>;
    const title = typeof g.title === "string" ? g.title.trim() : "";
    const targetDays = typeof g.targetDays === "number" && Number.isFinite(g.targetDays) ? Math.max(1, Math.min(365, Math.round(g.targetDays))) : 0;
    const startTotalFullDays =
      typeof g.startTotalFullDays === "number" && Number.isFinite(g.startTotalFullDays)
        ? Math.max(0, Math.round(g.startTotalFullDays))
        : 0;
    if (title && targetDays > 0) {
      rewardGoal = {
        title,
        targetDays,
        startTotalFullDays,
        createdAt: typeof g.createdAt === "string" ? g.createdAt : new Date().toISOString(),
        setBy: g.setBy === "self" ? "self" : "parent",
        claimedAt: typeof g.claimedAt === "string" ? g.claimedAt : null,
      };
    }
  }

  let latestCheer: ParentCheer | null = null;
  if (obj.latestCheer && typeof obj.latestCheer === "object") {
    const c = obj.latestCheer as Record<string, unknown>;
    const message = typeof c.message === "string" ? c.message.trim() : "";
    if (message) {
      latestCheer = {
        id: typeof c.id === "string" && c.id ? c.id : String(Date.now()),
        from: typeof c.from === "string" && c.from.trim() ? c.from.trim() : "Parent",
        message,
        createdAt: typeof c.createdAt === "string" ? c.createdAt : new Date().toISOString(),
        seenAt: typeof c.seenAt === "string" ? c.seenAt : null,
      };
    }
  }

  return { frozenDates, rewardGoal, latestCheer };
}

export function getRewardProgress(goal: ParentRewardGoal | null | undefined, totalFullDays: number) {
  if (!goal) return null;
  const completed = Math.max(0, totalFullDays - goal.startTotalFullDays);
  const clamped = Math.min(goal.targetDays, completed);
  const remaining = Math.max(0, goal.targetDays - completed);
  const pct = Math.min(100, Math.round((clamped / Math.max(1, goal.targetDays)) * 100));
  const achieved = completed >= goal.targetDays;
  return { completed: clamped, targetDays: goal.targetDays, remaining, pct, achieved };
}

export interface VictoryReportContent {
  headline: string;
  subline: string;
  praiseEn: string;
  praiseZh: string;
  badges: Array<{ label: string; tone: "emerald" | "indigo" | "amber" | "sky" }>;
  tomorrowHook: string;
}

export function buildVictoryReportContent(params: {
  stage: LearningStage;
  lang: UiLanguage;
  username: string;
  consecutiveStreak: number;
  totalFullDays: number;
  daysToNextCard: number;
  availableFreezeCards: number;
  rewardGoal: ParentRewardGoal | null;
  oralAvgBand: number;
  oralTurnsCount: number;
}): VictoryReportContent {
  const isEn = params.lang === "en";
  const stageCopy: Record<
    LearningStage,
    { headlineZh: string; headlineEn: string; subZh: string; subEn: string; praiseEn: string; praiseZh: string }
  > = {
    xiaoxue: {
      headlineZh: "太棒啦！今日英语大冒险全通关！",
      headlineEn: "Awesome! Today's English Adventure Complete!",
      subZh: "听说读写词五项全部点亮，你今天像小超人一样专注！",
      subEn: "All 5 English skills unlocked today — you stayed super focused!",
      praiseEn: `Way to go, ${params.username}! Every English word you mastered today makes your superpower stronger!`,
      praiseZh: `${params.username} 太厉害了！今天学会的每一个单词和句子，都在让你的英语超能力升级！`,
    },
    zhongkao: {
      headlineZh: "今日五维全勤达成 · 中考冲刺稳步进阶！",
      headlineEn: "All 5 Skills Cleared · Middle School Level Up!",
      subZh: "词汇、语法、阅读、听力、口语一次性全通关，手感越来越稳！",
      subEn: "Vocab, Grammar, Reading, Listening & Speaking all cleared in one day!",
      praiseEn: `Solid consistency, ${params.username}! Daily full-skill training builds unstoppable exam confidence.`,
      praiseZh: `${params.username} 节奏非常稳！每天坚持五维全勤，考场发挥一定会越来越自信！`,
    },
    gaokao: {
      headlineZh: "今日高分闭环达成 · 高中英语稳步提分！",
      headlineEn: "Full 5-Skill Loop Complete · High School Momentum!",
      subZh: "长难句、高阶词汇与听说输出同步打通，今天的积累看得见。",
      subEn: "Advanced vocab, grammar accuracy, reading logic, and fluent output — all locked in today.",
      praiseEn: `Impressive discipline, ${params.username}. Excellence is built one focused session at a time.`,
      praiseZh: `${params.username} 保持这份专注力！真正的提分来自每一天扎实的高质量闭环。`,
    },
    ielts: {
      headlineZh: "Today's 5-Skill Band Loop Complete!",
      headlineEn: "Today's 5-Skill IELTS Band Loop Complete!",
      subZh: "学术词汇、精准语法、精读精听与口语输出全部达标，离目标 Band 更近一步！",
      subEn: "Academic vocabulary, grammar precision, listening & speaking all cleared — closer to your target band!",
      praiseEn: `Outstanding academic discipline, ${params.username}. Consistent 5-skill output is the fastest path to Band 7.0+.`,
      praiseZh: `${params.username} 表现非常出色！保持每日五维学术输入与输出，正是冲击高分 Band 的关键。`,
    },
  };

  const c = stageCopy[params.stage];
  const badges: VictoryReportContent["badges"] = [
    {
      label: isEn ? "5/5 All-Rounder" : "五维全勤通关",
      tone: "emerald",
    },
  ];

  if (params.consecutiveStreak >= 7) {
    badges.push({
      label: isEn ? `${params.consecutiveStreak}-Day Unstoppable` : `${params.consecutiveStreak} 天超强连胜`,
      tone: "amber",
    });
  } else if (params.consecutiveStreak >= 3) {
    badges.push({
      label: isEn ? `${params.consecutiveStreak}-Day Streak` : `${params.consecutiveStreak} 天连胜达人`,
      tone: "amber",
    });
  } else {
    badges.push({
      label: isEn ? "Habit Starter" : "打卡先锋",
      tone: "indigo",
    });
  }

  if (params.oralAvgBand >= 6.5 || params.oralTurnsCount >= 10) {
    badges.push({
      label: isEn ? "Speaking Star" : "口语表达之星",
      tone: "sky",
    });
  } else if (params.availableFreezeCards > 0) {
    badges.push({
      label: isEn ? `Shield Active ×${params.availableFreezeCards}` : `保签护盾 ×${params.availableFreezeCards}`,
      tone: "sky",
    });
  }

  const rewardProg = getRewardProgress(params.rewardGoal, params.totalFullDays);
  let tomorrowHook: string;
  if (rewardProg && rewardProg.achieved) {
    tomorrowHook = isEn
      ? `Reward unlocked: "${params.rewardGoal?.title}"! Claim it and set your next milestone.`
      : `奖励目标「${params.rewardGoal?.title}」已达成！快去兑现并开启下一个约定吧！`;
  } else if (rewardProg) {
    tomorrowHook = isEn
      ? `Come back tomorrow — only ${rewardProg.remaining} more full day(s) to unlock "${params.rewardGoal?.title}"!`
      : `明天记得再来！再全勤 ${rewardProg.remaining} 天就能解锁奖励「${params.rewardGoal?.title}」！`;
  } else {
    tomorrowHook = isEn
      ? `Come back tomorrow — ${params.daysToNextCard} more full day(s) to earn your next Streak Freeze Shield!`
      : `明天继续保持！再全勤 ${params.daysToNextCard} 天就能再获 1 张「断签保护卡」！`;
  }

  return {
    headline: isEn ? c.headlineEn : c.headlineZh,
    subline: isEn ? c.subEn : c.subZh || c.subEn,
    praiseEn: c.praiseEn,
    praiseZh: c.praiseZh,
    badges,
    tomorrowHook,
  };
}
