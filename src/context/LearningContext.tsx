"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { LearningStage, SavedWord } from "@/types/learning";
import { INITIAL_SAVED_WORDS } from "@/data/seed";
import { createClient } from "@/lib/supabase/client";
import { ADMIN_USERNAME, usernameToInternalEmail } from "@/lib/username-auth";
import {
  normalizeHighGrade,
  normalizeHighScopeGrade,
  normalizeJuniorGrade,
  normalizeJuniorScopeGrade,
  normalizeXiaoxueGrade,
  normalizeXiaoxueScopeGrade,
  type HighGrade,
  type HighScopeGrade,
  type JuniorGrade,
  type JuniorScopeGrade,
  type XiaoxueGrade,
  type XiaoxueScopeGrade,
} from "@/lib/xiaoxue-grade";
import { normalizeUiLanguage, type UiLanguage } from "@/lib/i18n";
import { getMasteredIds } from "@/lib/mastery";
import {
  evaluateStreakAndFreeze,
  MAX_FREEZE_CARDS,
  sanitizeMotivationMetadata,
  type MotivationMetadata,
  type ParentCheer,
  type ParentRewardGoal,
} from "@/lib/motivation";
import {
  buildEmptyHeatmap14Days,
  clearClientMasteryCaches,
  deleteUserSavedWord,
  fetchUserSavedWords,
  fetchUserStage,
  fetchUserStudyStats,
  isValidLearningStage,
  updateUserAuthPreferences,
  upsertCloudMasteredIds,
  upsertCloudVocabMasteredIds,
  upsertModuleCompletion,
  upsertUserSavedWord,
  upsertUserSavedWordsBatch,
  upsertUserStage,
  type CloudMasteryModule,
  type DailyProgressState,
  type HeatmapDay,
  type StudyModuleKey,
} from "@/lib/repository";

export type SpeakingJuniorGrade = "all" | "g7" | "g8" | "g9";

function normalizeSpeakingJuniorGrade(raw: unknown): SpeakingJuniorGrade {
  return raw === "g7" || raw === "g8" || raw === "g9" || raw === "all" ? raw : "all";
}

export interface AuthUser {
  id: string;
  username: string;
  isAdmin?: boolean;
  mustChangePassword?: boolean;
}

interface LearningContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  clearMustChangePassword: () => void;
  signOut: () => Promise<void>;
  uiLang: UiLanguage;
  setUiLang: (lang: UiLanguage) => void;
  stage: LearningStage;
  setStage: (stage: LearningStage) => void;
  stageHydrated: boolean;
  needsStageSelection: boolean;
  syncedRemoteStage: LearningStage | null;
  confirmInitialStage: (stage: LearningStage) => void;
  xiaoxueGrade: XiaoxueGrade;
  setXiaoxueGrade: (grade: XiaoxueGrade) => void;
  xiaoxueScopeGrade: XiaoxueScopeGrade;
  setXiaoxueScopeGrade: (scope: XiaoxueScopeGrade) => void;
  activeXiaoxueGrade: XiaoxueGrade | undefined;
  zhongkaoGrade: JuniorGrade;
  setZhongkaoGrade: (grade: JuniorGrade) => void;
  zhongkaoScopeGrade: JuniorScopeGrade;
  setZhongkaoScopeGrade: (scope: JuniorScopeGrade) => void;
  gaokaoGrade: HighGrade;
  setGaokaoGrade: (grade: HighGrade) => void;
  gaokaoScopeGrade: HighScopeGrade;
  setGaokaoScopeGrade: (scope: HighScopeGrade) => void;
  activeGradeLevel: number | undefined;
  speakingJuniorGrade: SpeakingJuniorGrade;
  setSpeakingJuniorGrade: (grade: SpeakingJuniorGrade) => void;
  getGrammarCategory: (targetStage?: LearningStage) => string;
  setGrammarCategory: (category: string, targetStage?: LearningStage) => void;
  savedWords: SavedWord[];
  addSavedWord: (item: SavedWord) => boolean;
  removeSavedWord: (word: string) => void;
  vocabDone: boolean;
  setVocabDone: (done: boolean) => void;
  grammarDone: boolean;
  setGrammarDone: (done: boolean) => void;
  readingDone: boolean;
  setReadingDone: (done: boolean) => void;
  listeningDone: boolean;
  setListeningDone: (done: boolean) => void;
  speakingDone: boolean;
  setSpeakingDone: (done: boolean) => void;
  vocabStarted: boolean;
  setVocabStarted: () => void;
  grammarStarted: boolean;
  setGrammarStarted: () => void;
  readingStarted: boolean;
  setReadingStarted: () => void;
  listeningStarted: boolean;
  setListeningStarted: () => void;
  speakingStarted: boolean;
  setSpeakingStarted: () => void;
  streakDays: number;
  consecutiveStreak: number;
  availableFreezeCards: number;
  maxFreezeCards: number;
  daysToNextFreezeCard: number;
  frozenDates: string[];
  autoProtectedDate: string | null;
  dismissAutoProtectedNotice: () => void;
  rewardGoal: ParentRewardGoal | null;
  latestCheer: ParentCheer | null;
  dismissCheer: () => void;
  setSelfRewardGoal: (title: string, targetDays: number) => void;
  clearSelfRewardGoal: () => void;
  victoryReportOpen: boolean;
  openVictoryReport: () => void;
  closeVictoryReport: () => void;
  heatmap14Days: HeatmapDay[];
}

const LOCAL_SAVED_KEY = "lumina_saved_words_v1";
const LOCAL_DAILY_KEY = "lumina_daily_progress_v1";
const LOCAL_STARTED_KEY = "lumina_daily_started_v1";
const LOCAL_STAGE_KEY = "lumina_stage_v1";
const LOCAL_STAGE_CONFIRMED_KEY = "lumina_stage_confirmed_v1";
const LOCAL_GRAMMAR_CAT_KEY = "lumina_grammar_cat_v1";
const LOCAL_SPEAKING_GRADE_KEY = "lumina_speaking_junior_grade_v1";
const LOCAL_UI_LANG_KEY = "lumina_ui_lang_v1";
const LOCAL_MOTIVATION_KEY = "lumina_motivation_v1";
const LOCAL_BOOT_SNAPSHOT_PREFIX = "lumina_boot_snapshot_v1_";
const LearningContext = createContext<LearningContextValue | null>(null);

interface LocalBootSnapshot {
  savedWords?: SavedWord[];
  todayDate?: string;
  today?: DailyProgressState;
  streakDays?: number;
  recentFullDates?: string[];
  heatmap14Days?: HeatmapDay[];
  remoteStage?: LearningStage | null;
  updatedAt?: number;
}

function readBootSnapshot(userId: string): LocalBootSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${LOCAL_BOOT_SNAPSHOT_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalBootSnapshot;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeBootSnapshot(userId: string, patch: Partial<LocalBootSnapshot>): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readBootSnapshot(userId) ?? {};
    const merged: LocalBootSnapshot = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    };
    localStorage.setItem(`${LOCAL_BOOT_SNAPSHOT_PREFIX}${userId}`, JSON.stringify(merged));
  } catch {
    // ignore quota / private mode errors
  }
}

function alignHeatmapToToday(cached: HeatmapDay[] | undefined): HeatmapDay[] {
  const base = buildEmptyHeatmap14Days();
  if (!Array.isArray(cached) || cached.length === 0) return base;
  const countByDate = new Map<string, number>();
  for (const d of cached) {
    if (d && typeof d.date === "string" && typeof d.count === "number") {
      countByDate.set(d.date, d.count);
    }
  }
  return base.map((d) => ({
    date: d.date,
    count: countByDate.get(d.date) ?? 0,
  }));
}

const EMPTY_TODAY: DailyProgressState = {
  vocab: false,
  grammar: false,
  reading: false,
  listening: false,
  speaking: false,
};

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function normalizeDailyProgressState(raw: unknown): DailyProgressState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_TODAY };
  const obj = raw as Record<string, unknown>;
  return {
    vocab: Boolean(obj.vocab),
    grammar: Boolean(obj.grammar),
    reading: Boolean(obj.reading),
    listening: Boolean(obj.listening),
    speaking: Boolean(obj.speaking),
  };
}

function parseDatedStartedState(raw: unknown, todayStr: string): DailyProgressState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_TODAY };
  const obj = raw as { date?: unknown; started?: unknown };
  if (obj.date !== todayStr) return { ...EMPTY_TODAY };
  return normalizeDailyProgressState(obj.started);
}

function mergeDailyProgress(a: DailyProgressState, b: DailyProgressState): DailyProgressState {
  return {
    vocab: a.vocab || b.vocab,
    grammar: a.grammar || b.grammar,
    reading: a.reading || b.reading,
    listening: a.listening || b.listening,
    speaking: a.speaking || b.speaking,
  };
}

function hasMissingStartedFlags(target: DailyProgressState, source: DailyProgressState): boolean {
  return (
    (source.vocab && !target.vocab) ||
    (source.grammar && !target.grammar) ||
    (source.reading && !target.reading) ||
    (source.listening && !target.listening) ||
    (source.speaking && !target.speaking)
  );
}

export function LearningProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  userRef.current = user;
  const [authLoading, setAuthLoading] = useState(true);
  const [uiLang, setUiLangState] = useState<UiLanguage>("zh");
  const uiLangRef = useRef<UiLanguage>("zh");
  uiLangRef.current = uiLang;
  const manualUiLangChangeUserRef = useRef<string | null>(null);
  const [stage, setStageState] = useState<LearningStage>("zhongkao");
  const stageRef = useRef<LearningStage>("zhongkao");
  stageRef.current = stage;
  const [stageHydrated, setStageHydrated] = useState(false);
  const [needsStageSelection, setNeedsStageSelection] = useState(false);
  const [syncedRemoteStage, setSyncedRemoteStage] = useState<LearningStage | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const manualStageChangeUserRef = useRef<string | null>(null);
  const manualGradeChangeUserRef = useRef<string | null>(null);
  const manualScopeChangeUserRef = useRef<string | null>(null);
  const manualGrammarCatChangeUserRef = useRef<string | null>(null);
  const manualSpeakingGradeChangeUserRef = useRef<string | null>(null);
  const manualZhongkaoGradeChangeUserRef = useRef<string | null>(null);
  const manualZhongkaoScopeChangeUserRef = useRef<string | null>(null);
  const manualGaokaoGradeChangeUserRef = useRef<string | null>(null);
  const manualGaokaoScopeChangeUserRef = useRef<string | null>(null);
  const [xiaoxueGrade, setXiaoxueGradeState] = useState<XiaoxueGrade>(3);
  const xiaoxueGradeRef = useRef<XiaoxueGrade>(3);
  xiaoxueGradeRef.current = xiaoxueGrade;
  const [xiaoxueScopeGrade, setXiaoxueScopeGradeState] = useState<XiaoxueScopeGrade>("all");
  const xiaoxueScopeGradeRef = useRef<XiaoxueScopeGrade>("all");
  xiaoxueScopeGradeRef.current = xiaoxueScopeGrade;
  const [zhongkaoGrade, setZhongkaoGradeState] = useState<JuniorGrade>(7);
  const zhongkaoGradeRef = useRef<JuniorGrade>(7);
  zhongkaoGradeRef.current = zhongkaoGrade;
  const [zhongkaoScopeGrade, setZhongkaoScopeGradeState] = useState<JuniorScopeGrade>("all");
  const zhongkaoScopeGradeRef = useRef<JuniorScopeGrade>("all");
  zhongkaoScopeGradeRef.current = zhongkaoScopeGrade;
  const [gaokaoGrade, setGaokaoGradeState] = useState<HighGrade>(10);
  const gaokaoGradeRef = useRef<HighGrade>(10);
  gaokaoGradeRef.current = gaokaoGrade;
  const [gaokaoScopeGrade, setGaokaoScopeGradeState] = useState<HighScopeGrade>("all");
  const gaokaoScopeGradeRef = useRef<HighScopeGrade>("all");
  gaokaoScopeGradeRef.current = gaokaoScopeGrade;
  const [speakingJuniorGrade, setSpeakingJuniorGradeState] = useState<SpeakingJuniorGrade>("all");
  const speakingJuniorGradeRef = useRef<SpeakingJuniorGrade>("all");
  speakingJuniorGradeRef.current = speakingJuniorGrade;
  const [grammarCategoryByStage, setGrammarCategoryByStage] = useState<Record<string, string>>({});
  const grammarCategoryByStageRef = useRef<Record<string, string>>({});
  const [savedWords, setSavedWords] = useState<SavedWord[]>(INITIAL_SAVED_WORDS);
  const savedWordsRef = useRef<SavedWord[]>(INITIAL_SAVED_WORDS);
  savedWordsRef.current = savedWords;
  const [todayProgress, setTodayProgress] = useState<DailyProgressState>(EMPTY_TODAY);
  const todayProgressRef = useRef<DailyProgressState>(EMPTY_TODAY);
  const [todayStarted, setTodayStarted] = useState<DailyProgressState>(EMPTY_TODAY);
  const todayStartedRef = useRef<DailyProgressState>(EMPTY_TODAY);
  const todayStartedOwnerRef = useRef<string>("");
  const lastPushedStartedKeyRef = useRef<string>("");
  const lastVisibilitySyncRef = useRef<number>(0);
  const lastActiveDateRef = useRef<string>(getTodayKey());
  const syncSeqRef = useRef<number>(0);
  const lastAuthSyncUserIdRef = useRef<string | null | undefined>(undefined);
  const lastAuthSyncAtRef = useRef<number>(0);
  const lastLocalTodayMutationAtRef = useRef<number>(0);
  const lastLocalWordsMutationAtRef = useRef<number>(0);
  const [streakDays, setStreakDays] = useState(0);
  const streakDaysRef = useRef(0);
  streakDaysRef.current = streakDays;
  const [recentFullDates, setRecentFullDates] = useState<string[]>([]);
  const recentFullDatesRef = useRef<string[]>([]);
  recentFullDatesRef.current = recentFullDates;
  const [motivationMeta, setMotivationMeta] = useState<MotivationMetadata>({});
  const motivationMetaRef = useRef<MotivationMetadata>({});
  const [dismissedAutoProtectDate, setDismissedAutoProtectDate] = useState<string | null>(null);
  const [victoryReportOpen, setVictoryReportOpen] = useState(false);
  const [heatmap14Days, setHeatmap14Days] = useState<HeatmapDay[]>(() => buildEmptyHeatmap14Days());
  const heatmap14DaysRef = useRef<HeatmapDay[]>(heatmap14Days);
  heatmap14DaysRef.current = heatmap14Days;

  useEffect(() => {
    const supabase = createClient();

    const loadGuestState = () => {
      try {
        const cachedLang = localStorage.getItem(LOCAL_UI_LANG_KEY);
        if (cachedLang === "en" || cachedLang === "zh") {
          setUiLangState(cachedLang);
        }
        const cachedStage = localStorage.getItem(LOCAL_STAGE_KEY);
        if (isValidLearningStage(cachedStage)) {
          setStageState(cachedStage);
        } else {
          setStageState("zhongkao");
        }
        const cachedWords = localStorage.getItem(LOCAL_SAVED_KEY);
        if (cachedWords) {
          const parsed = JSON.parse(cachedWords) as SavedWord[];
          if (Array.isArray(parsed)) setSavedWords(parsed);
        }
        const todayStr = getTodayKey();
        const cachedDaily = localStorage.getItem(LOCAL_DAILY_KEY);
        if (cachedDaily) {
          const parsed = JSON.parse(cachedDaily) as { date?: string; progress?: DailyProgressState };
          if (parsed.date === todayStr && parsed.progress) {
            todayProgressRef.current = parsed.progress;
            setTodayProgress(parsed.progress);
            const cnt = Object.values(parsed.progress).filter(Boolean).length;
            setStreakDays(cnt >= 5 ? 1 : 0);
            setRecentFullDates(cnt >= 5 ? [todayStr] : []);
            setHeatmap14Days((prev) =>
              prev.map((d, i) => (i === prev.length - 1 ? { ...d, count: cnt } : d))
            );
          }
        }
        const cachedMot = localStorage.getItem(LOCAL_MOTIVATION_KEY);
        if (cachedMot) {
          const parsedMot = sanitizeMotivationMetadata(JSON.parse(cachedMot));
          motivationMetaRef.current = parsedMot;
          setMotivationMeta(parsedMot);
        }
        const cachedStarted = localStorage.getItem(LOCAL_STARTED_KEY);
        const guestStarted = cachedStarted
          ? parseDatedStartedState(JSON.parse(cachedStarted), todayStr)
          : { ...EMPTY_TODAY };
        todayStartedRef.current = guestStarted;
        todayStartedOwnerRef.current = `guest:${todayStr}`;
        setTodayStarted(guestStarted);
      } catch {
        // ignore storage errors
      }
    };

    if (!supabase) {
      loadGuestState();
      setStageHydrated(true);
      setAuthLoading(false);
      return;
    }

    let active = true;

    type AuthMetaPayload = {
      username?: string;
      must_change_password?: boolean;
      ui_lang?: unknown;
      xiaoxue_grade?: unknown;
      xiaoxue_scope_grade?: unknown;
      zhongkao_grade?: unknown;
      zhongkao_scope_grade?: unknown;
      gaokao_grade?: unknown;
      gaokao_scope_grade?: unknown;
      speaking_junior_grade?: unknown;
      grammar_category_by_stage?: unknown;
      daily_started_state?: unknown;
      lumina_motivation?: unknown;
    };

    const applyUserMetadata = (uid: string, meta: AuthMetaPayload | undefined) => {
      if (!active || !meta) return;
      if (meta.lumina_motivation !== undefined) {
        const parsedMotivation = sanitizeMotivationMetadata(meta.lumina_motivation);
        motivationMetaRef.current = parsedMotivation;
        setMotivationMeta(parsedMotivation);
        try {
          localStorage.setItem(`${LOCAL_MOTIVATION_KEY}_${uid}`, JSON.stringify(parsedMotivation));
        } catch {
          // ignore
        }
      }
      if (meta.ui_lang !== undefined && manualUiLangChangeUserRef.current !== uid) {
        const nextLang = normalizeUiLanguage(meta.ui_lang, "zh");
        setUiLangState(nextLang);
        try {
          localStorage.setItem(`${LOCAL_UI_LANG_KEY}_${uid}`, nextLang);
        } catch {
          // ignore
        }
      }
      if (meta.xiaoxue_grade !== undefined && manualGradeChangeUserRef.current !== uid) {
        const g = normalizeXiaoxueGrade(meta.xiaoxue_grade, 3);
        setXiaoxueGradeState(g);
        try {
          localStorage.setItem(`lumina_xiaoxue_grade_${uid}`, String(g));
        } catch {
          // ignore
        }
      }
      if (meta.xiaoxue_scope_grade !== undefined && manualScopeChangeUserRef.current !== uid) {
        const sc = normalizeXiaoxueScopeGrade(meta.xiaoxue_scope_grade, "all");
        setXiaoxueScopeGradeState(sc);
        try {
          localStorage.setItem(`lumina_xiaoxue_scope_${uid}`, String(sc));
        } catch {
          // ignore
        }
      }
      if (meta.zhongkao_grade !== undefined && manualZhongkaoGradeChangeUserRef.current !== uid) {
        const jg = normalizeJuniorGrade(meta.zhongkao_grade, 7);
        setZhongkaoGradeState(jg);
        try {
          localStorage.setItem(`lumina_zhongkao_grade_${uid}`, String(jg));
        } catch {
          // ignore
        }
      }
      if (meta.zhongkao_scope_grade !== undefined && manualZhongkaoScopeChangeUserRef.current !== uid) {
        const jsc = normalizeJuniorScopeGrade(meta.zhongkao_scope_grade, "all");
        setZhongkaoScopeGradeState(jsc);
        try {
          localStorage.setItem(`lumina_zhongkao_scope_${uid}`, String(jsc));
        } catch {
          // ignore
        }
        if (manualSpeakingGradeChangeUserRef.current !== uid) {
          setSpeakingJuniorGradeState(jsc === "all" ? "all" : (`g${jsc}` as SpeakingJuniorGrade));
        }
      }
      if (meta.gaokao_grade !== undefined && manualGaokaoGradeChangeUserRef.current !== uid) {
        const hg = normalizeHighGrade(meta.gaokao_grade, 10);
        setGaokaoGradeState(hg);
        try {
          localStorage.setItem(`lumina_gaokao_grade_${uid}`, String(hg));
        } catch {
          // ignore
        }
      }
      if (meta.gaokao_scope_grade !== undefined && manualGaokaoScopeChangeUserRef.current !== uid) {
        const hsc = normalizeHighScopeGrade(meta.gaokao_scope_grade, "all");
        setGaokaoScopeGradeState(hsc);
        try {
          localStorage.setItem(`lumina_gaokao_scope_${uid}`, String(hsc));
        } catch {
          // ignore
        }
      }
      if (
        meta.speaking_junior_grade !== undefined &&
        manualSpeakingGradeChangeUserRef.current !== uid
      ) {
        const sg = normalizeSpeakingJuniorGrade(meta.speaking_junior_grade);
        setSpeakingJuniorGradeState(sg);
        try {
          localStorage.setItem(`${LOCAL_SPEAKING_GRADE_KEY}_${uid}`, sg);
        } catch {
          // ignore
        }
      }
      if (
        meta.grammar_category_by_stage &&
        typeof meta.grammar_category_by_stage === "object" &&
        !Array.isArray(meta.grammar_category_by_stage) &&
        manualGrammarCatChangeUserRef.current !== uid
      ) {
        const map: Record<string, string> = {};
        for (const [k, v] of Object.entries(meta.grammar_category_by_stage as Record<string, unknown>)) {
          if (typeof v === "string" && v.trim()) map[k] = v;
        }
        grammarCategoryByStageRef.current = map;
        setGrammarCategoryByStage(map);
        try {
          localStorage.setItem(`${LOCAL_GRAMMAR_CAT_KEY}_${uid}`, JSON.stringify(map));
        } catch {
          // ignore
        }
      }
    };

    const syncUser = async (
      u: {
        id: string;
        email?: string;
        app_metadata?: Record<string, unknown>;
        user_metadata?: AuthMetaPayload;
      } | null
    ) => {
      if (!active) return;
      const syncSeq = ++syncSeqRef.current;
      const syncStartAt = Date.now();

      if (u) {
        const switchedAccount = Boolean(userRef.current?.id && userRef.current.id !== u.id);
        if (switchedAccount) {
          clearClientMasteryCaches();
          lastLocalTodayMutationAtRef.current = 0;
          lastLocalWordsMutationAtRef.current = 0;
        }

        const displayUsername =
          u.user_metadata?.username || (u.email ? u.email.split("@")[0] : uiLangRef.current === "en" ? "Student" : "同学");
        const isAdmin =
          Boolean(u.email) &&
          u.email!.toLowerCase() === usernameToInternalEmail(ADMIN_USERNAME).toLowerCase();
        setUser({
          id: u.id,
          username: displayUsername,
          isAdmin,
          mustChangePassword: Boolean(u.app_metadata?.must_change_password),
        });

        const todayStr = getTodayKey();
        lastActiveDateRef.current = todayStr;
        const ownerKey = `${u.id}:${todayStr}`;
        let confirmedOnDevice = false;
        let localStarted: DailyProgressState = { ...EMPTY_TODAY };
        try {
          const cachedUserLang = localStorage.getItem(`${LOCAL_UI_LANG_KEY}_${u.id}`);
          if ((cachedUserLang === "en" || cachedUserLang === "zh") && manualUiLangChangeUserRef.current !== u.id) {
            setUiLangState(cachedUserLang);
          }
          const cachedUserStage = localStorage.getItem(`${LOCAL_STAGE_KEY}_${u.id}`);
          if (isValidLearningStage(cachedUserStage) && manualStageChangeUserRef.current !== u.id) {
            setStageState(cachedUserStage);
          }
          confirmedOnDevice = localStorage.getItem(`${LOCAL_STAGE_CONFIRMED_KEY}_${u.id}`) === "1";
          const rawStarted = localStorage.getItem(`${LOCAL_STARTED_KEY}_${u.id}`);
          if (rawStarted) {
            localStarted = parseDatedStartedState(JSON.parse(rawStarted), todayStr);
          }
          const rawMot = localStorage.getItem(`${LOCAL_MOTIVATION_KEY}_${u.id}`);
          if (rawMot) {
            const parsedMot = sanitizeMotivationMetadata(JSON.parse(rawMot));
            motivationMetaRef.current = parsedMot;
            setMotivationMeta(parsedMot);
          }
        } catch {
          localStarted = { ...EMPTY_TODAY };
        }

        // 秒开核心：先用该账号的本地快照同步还原首屏数据（跨天自动清零今日打卡，不误用昨天进度）
        const bootSnapshot = readBootSnapshot(u.id);
        if (bootSnapshot) {
          if (Array.isArray(bootSnapshot.savedWords) && lastLocalWordsMutationAtRef.current < syncStartAt) {
            savedWordsRef.current = bootSnapshot.savedWords;
            setSavedWords(bootSnapshot.savedWords);
          }
          if (lastLocalTodayMutationAtRef.current < syncStartAt) {
            const snapToday =
              bootSnapshot.todayDate === todayStr && bootSnapshot.today
                ? normalizeDailyProgressState(bootSnapshot.today)
                : { ...EMPTY_TODAY };
            todayProgressRef.current = snapToday;
            setTodayProgress(snapToday);
          }
          if (typeof bootSnapshot.streakDays === "number") {
            setStreakDays(bootSnapshot.streakDays);
          }
          if (Array.isArray(bootSnapshot.recentFullDates)) {
            setRecentFullDates(bootSnapshot.recentFullDates);
          }
          setHeatmap14Days(alignHeatmapToToday(bootSnapshot.heatmap14Days));
          if (isValidLearningStage(bootSnapshot.remoteStage)) {
            setSyncedRemoteStage(bootSnapshot.remoteStage);
          }
        } else if (switchedAccount || hydratedUserIdRef.current !== u.id) {
          // 无本地快照的账号首次登录（如共用 iPad 退出访客态后切换新孩子登录），先清空访客演示数据，防止串联污染
          if (lastLocalWordsMutationAtRef.current < syncStartAt) {
            savedWordsRef.current = [];
            setSavedWords([]);
          }
          if (lastLocalTodayMutationAtRef.current < syncStartAt) {
            todayProgressRef.current = { ...EMPTY_TODAY };
            setTodayProgress({ ...EMPTY_TODAY });
            setStreakDays(0);
            setRecentFullDates([]);
            setHeatmap14Days(buildEmptyHeatmap14Days());
          }
        }

        if (todayStartedOwnerRef.current === ownerKey) {
          localStarted = mergeDailyProgress(localStarted, todayStartedRef.current);
        }
        const remoteStarted = parseDatedStartedState(u.user_metadata?.daily_started_state, todayStr);
        const mergedStarted = mergeDailyProgress(localStarted, remoteStarted);
        todayStartedRef.current = mergedStarted;
        todayStartedOwnerRef.current = ownerKey;
        setTodayStarted(mergedStarted);
        try {
          localStorage.setItem(
            `${LOCAL_STARTED_KEY}_${u.id}`,
            JSON.stringify({ date: todayStr, started: mergedStarted })
          );
        } catch {
          // ignore
        }
        if (hasMissingStartedFlags(remoteStarted, mergedStarted)) {
          const pushKey = `${ownerKey}:${JSON.stringify(mergedStarted)}`;
          if (lastPushedStartedKeyRef.current !== pushKey) {
            lastPushedStartedKeyRef.current = pushKey;
            void updateUserAuthPreferences({
              daily_started_state: { date: todayStr, started: mergedStarted },
            });
          }
        }

        applyUserMetadata(u.id, u.user_metadata);

        // 本机已选过学段的老用户：直接放行首屏渲染（<50ms 秒开），云端数据在后台静默校验更新
        if (confirmedOnDevice) {
          hydratedUserIdRef.current = u.id;
          setNeedsStageSelection(false);
          setStageHydrated(true);
          setAuthLoading(false);
        } else if (hydratedUserIdRef.current !== u.id) {
          setStageHydrated(false);
        }

        const [remoteWords, remoteStats, remoteStage] = await Promise.all([
          fetchUserSavedWords(u.id),
          fetchUserStudyStats(u.id),
          fetchUserStage(u.id),
        ]);

        if (!active || syncSeq !== syncSeqRef.current) return;

        const snapshotPatch: Partial<LocalBootSnapshot> = {};

        if (remoteWords && lastLocalWordsMutationAtRef.current < syncStartAt) {
          savedWordsRef.current = remoteWords;
          setSavedWords(remoteWords);
          snapshotPatch.savedWords = remoteWords;
        }
        if (remoteStats) {
          const todayLocallyMutated = lastLocalTodayMutationAtRef.current >= syncStartAt;
          if (todayLocallyMutated) {
            // 后台拉取期间本地已有最新打卡变更（含勾选或取消勾选、刚凑满 5 项触发全勤+1），
            // 绝不用更早发起的云端旧结果回滚今日进度与连续天数，仅合并前 13 天历史热力图
            const localToday = todayProgressRef.current;
            const todayCnt = Object.values(localToday).filter(Boolean).length;
            const mergedHeatmap = remoteStats.heatmap14Days.map((d) =>
              d.date === todayStr ? { ...d, count: todayCnt } : d
            );
            setHeatmap14Days(mergedHeatmap);
            snapshotPatch.todayDate = todayStr;
            snapshotPatch.today = localToday;
            snapshotPatch.streakDays = streakDaysRef.current;
            snapshotPatch.recentFullDates = recentFullDatesRef.current;
            snapshotPatch.heatmap14Days = mergedHeatmap;
          } else {
            todayProgressRef.current = remoteStats.today;
            setTodayProgress(remoteStats.today);
            setStreakDays(remoteStats.streakDays);
            setRecentFullDates(remoteStats.recentFullDates);
            setHeatmap14Days(remoteStats.heatmap14Days);
            snapshotPatch.todayDate = todayStr;
            snapshotPatch.today = remoteStats.today;
            snapshotPatch.streakDays = remoteStats.streakDays;
            snapshotPatch.recentFullDates = remoteStats.recentFullDates;
            snapshotPatch.heatmap14Days = remoteStats.heatmap14Days;
          }
        }

        setSyncedRemoteStage(remoteStage);
        if (remoteStage) {
          snapshotPatch.remoteStage = remoteStage;
          if (manualStageChangeUserRef.current !== u.id) {
            setStageState(remoteStage);
            try {
              localStorage.setItem(`${LOCAL_STAGE_KEY}_${u.id}`, remoteStage);
            } catch {
              // ignore
            }
          }
        }
        if (Object.keys(snapshotPatch).length > 0) {
          writeBootSnapshot(u.id, snapshotPatch);
        }
        hydratedUserIdRef.current = u.id;
        setNeedsStageSelection(!confirmedOnDevice);
        setStageHydrated(true);
        setAuthLoading(false);
      } else {
        clearClientMasteryCaches();
        lastLocalTodayMutationAtRef.current = 0;
        lastLocalWordsMutationAtRef.current = 0;
        hydratedUserIdRef.current = null;
        setUser(null);
        setSyncedRemoteStage(null);
        setNeedsStageSelection(false);
        setStageHydrated(true);
        todayProgressRef.current = EMPTY_TODAY;
        setTodayProgress(EMPTY_TODAY);
        todayStartedRef.current = EMPTY_TODAY;
        todayStartedOwnerRef.current = "";
        setTodayStarted(EMPTY_TODAY);
        setStreakDays(0);
        setRecentFullDates([]);
        motivationMetaRef.current = {};
        setMotivationMeta({});
        setDismissedAutoProtectDate(null);
        setHeatmap14Days(buildEmptyHeatmap14Days());
        loadGuestState();
        setAuthLoading(false);
      }
    };

    // 1. 先从本地 Session 秒速启动（0ms，不等待海外 auth 校验），再后台静默校验 token 与同步最新 metadata
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sessionUser = data.session?.user ?? null;
      lastAuthSyncUserIdRef.current = sessionUser?.id ?? null;
      lastAuthSyncAtRef.current = Date.now();
      void syncUser(sessionUser);

      if (sessionUser) {
        supabase.auth
          .getUser()
          .then(({ data: verified, error }) => {
            if (!active) return;
            // 仅在服务端明确返回 401/403 鉴权失效时退出登录；离线/网络波动保持本地可用
            if (error && typeof error.status === "number" && (error.status === 401 || error.status === 403)) {
              clearClientMasteryCaches();
              void supabase.auth.signOut().catch(() => {});
              void syncUser(null);
              return;
            }
            const freshUser = verified.user;
            if (freshUser && freshUser.id === sessionUser.id && userRef.current?.id === sessionUser.id) {
              const displayUsername =
                freshUser.user_metadata?.username ||
                (freshUser.email ? freshUser.email.split("@")[0] : uiLangRef.current === "en" ? "Student" : "同学");
              const isAdmin =
                Boolean(freshUser.email) &&
                freshUser.email!.toLowerCase() === usernameToInternalEmail(ADMIN_USERNAME).toLowerCase();
              setUser({
                id: freshUser.id,
                username: displayUsername,
                isAdmin,
                mustChangePassword: Boolean(freshUser.app_metadata?.must_change_password),
              });
              applyUserMetadata(freshUser.id, freshUser.user_metadata as AuthMetaPayload | undefined);
            }
          })
          .catch(() => {
            // ignore transient offline errors
          });
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      const nextId = nextUser?.id ?? null;
      if (
        event === "INITIAL_SESSION" &&
        lastAuthSyncUserIdRef.current === nextId &&
        Date.now() - lastAuthSyncAtRef.current < 5000
      ) {
        return;
      }
      if (event === "SIGNED_OUT") {
        clearClientMasteryCaches();
      } else if (lastAuthSyncUserIdRef.current && nextId && lastAuthSyncUserIdRef.current !== nextId) {
        clearClientMasteryCaches();
      }
      lastAuthSyncUserIdRef.current = nextId;
      lastAuthSyncAtRef.current = Date.now();
      void syncUser(nextUser);
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const currentUser = userRef.current;
      const todayNow = getTodayKey();
      const dayChanged = todayNow !== lastActiveDateRef.current;

      // PWA 挂后台过夜后回到前台：立即翻日归零昨日状态并滚动热力图，避免离线时继续显示昨天的打卡绿勾
      if (dayChanged) {
        lastActiveDateRef.current = todayNow;
        todayProgressRef.current = { ...EMPTY_TODAY };
        setTodayProgress({ ...EMPTY_TODAY });
        todayStartedRef.current = { ...EMPTY_TODAY };
        todayStartedOwnerRef.current = `${currentUser ? currentUser.id : "guest"}:${todayNow}`;
        setTodayStarted({ ...EMPTY_TODAY });
        setHeatmap14Days((prev) => alignHeatmapToToday(prev));
      }

      if (!currentUser?.id) return;
      const now = Date.now();
      if (!dayChanged && now - lastVisibilitySyncRef.current < 15000) return;
      lastVisibilitySyncRef.current = now;
      const uid = currentUser.id;
      Promise.all([supabase.auth.getUser(), fetchUserStudyStats(uid)])
        .then(([authRes, remoteStats]) => {
          if (!active || userRef.current?.id !== uid) return;
          if (remoteStats) {
            todayProgressRef.current = remoteStats.today;
            setTodayProgress(remoteStats.today);
            setStreakDays(remoteStats.streakDays);
            setRecentFullDates(remoteStats.recentFullDates);
            setHeatmap14Days(remoteStats.heatmap14Days);
            writeBootSnapshot(uid, {
              todayDate: getTodayKey(),
              today: remoteStats.today,
              streakDays: remoteStats.streakDays,
              recentFullDates: remoteStats.recentFullDates,
              heatmap14Days: remoteStats.heatmap14Days,
            });
          }
          const freshUser = authRes.data.user;
          if (freshUser && freshUser.id === uid) {
            if (freshUser.user_metadata?.lumina_motivation !== undefined) {
              const freshMot = sanitizeMotivationMetadata(freshUser.user_metadata.lumina_motivation);
              motivationMetaRef.current = freshMot;
              setMotivationMeta(freshMot);
              try {
                localStorage.setItem(`${LOCAL_MOTIVATION_KEY}_${uid}`, JSON.stringify(freshMot));
              } catch {
                // ignore
              }
            }
            const todayStr = getTodayKey();
            const ownerKey = `${uid}:${todayStr}`;
            const remoteStarted = parseDatedStartedState(
              freshUser.user_metadata?.daily_started_state,
              todayStr
            );
            const base = todayStartedOwnerRef.current === ownerKey ? todayStartedRef.current : EMPTY_TODAY;
            const merged = mergeDailyProgress(base, remoteStarted);
            todayStartedRef.current = merged;
            todayStartedOwnerRef.current = ownerKey;
            setTodayStarted(merged);
            try {
              localStorage.setItem(
                `${LOCAL_STARTED_KEY}_${uid}`,
                JSON.stringify({ date: todayStr, started: merged })
              );
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {
          // ignore transient refresh errors
        });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const markModuleStarted = useCallback((key: StudyModuleKey) => {
    const currentUser = userRef.current;
    const todayStr = getTodayKey();
    const ownerKey = `${currentUser ? currentUser.id : "guest"}:${todayStr}`;
    const base = todayStartedOwnerRef.current === ownerKey ? todayStartedRef.current : EMPTY_TODAY;
    if (base[key]) return;
    const next: DailyProgressState = { ...base, [key]: true };
    todayStartedRef.current = next;
    todayStartedOwnerRef.current = ownerKey;
    setTodayStarted(next);
    const storageKey = currentUser ? `${LOCAL_STARTED_KEY}_${currentUser.id}` : LOCAL_STARTED_KEY;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ date: todayStr, started: next }));
    } catch {
      // ignore
    }
    if (currentUser?.id) {
      lastPushedStartedKeyRef.current = `${ownerKey}:${JSON.stringify(next)}`;
      void updateUserAuthPreferences({
        daily_started_state: { date: todayStr, started: next },
      });
    }
  }, []);

  const updateModuleDone = useCallback((key: StudyModuleKey, done: boolean) => {
    const currentUser = userRef.current;
    const prev = todayProgressRef.current;
    const prevCnt = Object.values(prev).filter(Boolean).length;
    const next: DailyProgressState = { ...prev, [key]: done };
    const cnt = Object.values(next).filter(Boolean).length;
    const todayStr = getTodayKey();

    lastLocalTodayMutationAtRef.current = Date.now();
    todayProgressRef.current = next;
    setTodayProgress(next);

    const nextHeatmap = heatmap14DaysRef.current.map((d) =>
      d.date === todayStr ? { ...d, count: cnt } : d
    );
    setHeatmap14Days(nextHeatmap);

    let nextStreak = streakDaysRef.current;
    let nextFullDates = recentFullDatesRef.current;
    if (prevCnt < 5 && cnt === 5) {
      nextStreak = streakDaysRef.current + 1;
      setStreakDays(nextStreak);
      nextFullDates = recentFullDatesRef.current.includes(todayStr)
        ? recentFullDatesRef.current
        : [...recentFullDatesRef.current, todayStr];
      setRecentFullDates(nextFullDates);
      try {
        const uidTag = currentUser?.id || "guest";
        const shownKey = `lumina_victory_shown_${uidTag}_${todayStr}`;
        if (!localStorage.getItem(shownKey)) {
          localStorage.setItem(shownKey, "1");
          setVictoryReportOpen(true);
        }
      } catch {
        setVictoryReportOpen(true);
      }
    } else if (prevCnt === 5 && cnt < 5) {
      nextStreak = Math.max(0, streakDaysRef.current - 1);
      setStreakDays(nextStreak);
      nextFullDates = recentFullDatesRef.current.filter((d) => d !== todayStr);
      setRecentFullDates(nextFullDates);
    }

    if (currentUser) {
      writeBootSnapshot(currentUser.id, {
        todayDate: todayStr,
        today: next,
        streakDays: nextStreak,
        recentFullDates: nextFullDates,
        heatmap14Days: nextHeatmap,
      });
      upsertModuleCompletion(currentUser.id, next).then((res) => {
        if (typeof res.streakDays === "number") {
          setStreakDays(res.streakDays);
          writeBootSnapshot(currentUser.id, { streakDays: res.streakDays });
        }
      });
    } else {
      try {
        localStorage.setItem(LOCAL_DAILY_KEY, JSON.stringify({ date: todayStr, progress: next }));
      } catch {
        // ignore
      }
    }
  }, []);

  const setVocabDone = useCallback((d: boolean) => updateModuleDone("vocab", d), [updateModuleDone]);
  const setGrammarDone = useCallback((d: boolean) => updateModuleDone("grammar", d), [updateModuleDone]);
  const setReadingDone = useCallback((d: boolean) => updateModuleDone("reading", d), [updateModuleDone]);
  const setListeningDone = useCallback((d: boolean) => updateModuleDone("listening", d), [updateModuleDone]);
  const setSpeakingDone = useCallback((d: boolean) => updateModuleDone("speaking", d), [updateModuleDone]);

  const setVocabStarted = useCallback(() => markModuleStarted("vocab"), [markModuleStarted]);
  const setGrammarStarted = useCallback(() => markModuleStarted("grammar"), [markModuleStarted]);
  const setReadingStarted = useCallback(() => markModuleStarted("reading"), [markModuleStarted]);
  const setListeningStarted = useCallback(() => markModuleStarted("listening"), [markModuleStarted]);
  const setSpeakingStarted = useCallback(() => markModuleStarted("speaking"), [markModuleStarted]);

  const addSavedWord = useCallback((item: SavedWord) => {
    const targetKey = item.word.trim().toLowerCase();
    const currentList = savedWordsRef.current;
    if (!targetKey || currentList.some((w) => w.word.trim().toLowerCase() === targetKey)) return false;
    const next = [item, ...currentList];
    lastLocalWordsMutationAtRef.current = Date.now();
    savedWordsRef.current = next;
    setSavedWords(next);

    const currentUser = userRef.current;
    if (currentUser) {
      writeBootSnapshot(currentUser.id, { savedWords: next });
      void upsertUserSavedWord(currentUser.id, item);
    } else {
      try {
        localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
    return true;
  }, []);

  const removeSavedWord = useCallback((word: string) => {
    const next = savedWordsRef.current.filter((w) => w.word !== word);
    lastLocalWordsMutationAtRef.current = Date.now();
    savedWordsRef.current = next;
    setSavedWords(next);
    const currentUser = userRef.current;
    if (currentUser) {
      writeBootSnapshot(currentUser.id, { savedWords: next });
      void deleteUserSavedWord(currentUser.id, word);
    } else {
      try {
        localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  }, []);

  const clearMustChangePassword = () => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
  };

  const setStage = (nextStage: LearningStage) => {
    setStageState(nextStage);
    if (user) {
      manualStageChangeUserRef.current = user.id;
      try {
        localStorage.setItem(`${LOCAL_STAGE_KEY}_${user.id}`, nextStage);
        localStorage.setItem(`${LOCAL_STAGE_CONFIRMED_KEY}_${user.id}`, "1");
      } catch {
        // ignore
      }
      upsertUserStage(user.id, nextStage);
    } else {
      try {
        localStorage.setItem(LOCAL_STAGE_KEY, nextStage);
      } catch {
        // ignore
      }
    }
  };

  const confirmInitialStage = (chosenStage: LearningStage) => {
    setStage(chosenStage);
    setSyncedRemoteStage(chosenStage);
    setNeedsStageSelection(false);
  };

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = uiLang === "en" ? "en" : "zh-CN";
      document.title =
        uiLang === "en"
          ? "Lumina English · Academic English Learning Platform"
          : "Lumina English · 极简学术英语学习平台";
    }
  }, [uiLang]);

  const setUiLang = (nextLang: UiLanguage) => {
    setUiLangState(nextLang);
    if (user) {
      manualUiLangChangeUserRef.current = user.id;
      try {
        localStorage.setItem(`${LOCAL_UI_LANG_KEY}_${user.id}`, nextLang);
      } catch {
        // ignore
      }
      void updateUserAuthPreferences({ ui_lang: nextLang });
    } else {
      try {
        localStorage.setItem(LOCAL_UI_LANG_KEY, nextLang);
      } catch {
        // ignore
      }
    }
  };

  const signOut = async () => {
    const currentUser = userRef.current;
    if (currentUser?.id) {
      const uid = currentUser.id;
      const allStages: LearningStage[] = ["xiaoxue", "zhongkao", "gaokao", "ielts"];
      const cloudMods: CloudMasteryModule[] = ["grammar", "reading", "listening", "speaking_cue", "speaking_shadow"];
      const syncTasks: Promise<unknown>[] = [
        upsertModuleCompletion(uid, todayProgressRef.current),
        upsertUserStage(uid, stageRef.current),
        updateUserAuthPreferences({
          ui_lang: uiLangRef.current,
          xiaoxue_grade: xiaoxueGradeRef.current,
          xiaoxue_scope_grade: xiaoxueScopeGradeRef.current,
          zhongkao_grade: zhongkaoGradeRef.current,
          zhongkao_scope_grade: zhongkaoScopeGradeRef.current,
          gaokao_grade: gaokaoGradeRef.current,
          gaokao_scope_grade: gaokaoScopeGradeRef.current,
          speaking_junior_grade: speakingJuniorGradeRef.current,
          grammar_category_by_stage: grammarCategoryByStageRef.current,
          daily_started_state: {
            date: getTodayKey(),
            started:
              todayStartedOwnerRef.current === `${uid}:${getTodayKey()}`
                ? todayStartedRef.current
                : EMPTY_TODAY,
          },
        }),
      ];
      if (savedWordsRef.current.length > 0) {
        syncTasks.push(upsertUserSavedWordsBatch(uid, savedWordsRef.current));
      }
      const allVocabIds: string[] = [];
      for (const st of allStages) {
        const vIds = getMasteredIds("vocab", uid, st);
        if (vIds.length > 0) allVocabIds.push(...vIds);
        for (const mod of cloudMods) {
          const mIds = getMasteredIds(mod, uid, st);
          if (mIds.length > 0) {
            syncTasks.push(upsertCloudMasteredIds(uid, mod, st, mIds));
          }
        }
      }
      if (allVocabIds.length > 0) {
        syncTasks.push(upsertCloudVocabMasteredIds(uid, allVocabIds));
      }
      try {
        await Promise.race([
          Promise.allSettled(syncTasks),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } catch {
        // ignore sync error on sign out
      }
    }
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    clearClientMasteryCaches();
    lastLocalTodayMutationAtRef.current = 0;
    lastLocalWordsMutationAtRef.current = 0;
    hydratedUserIdRef.current = null;
    manualUiLangChangeUserRef.current = null;
    manualStageChangeUserRef.current = null;
    manualGradeChangeUserRef.current = null;
    manualScopeChangeUserRef.current = null;
    manualZhongkaoGradeChangeUserRef.current = null;
    manualZhongkaoScopeChangeUserRef.current = null;
    manualGaokaoGradeChangeUserRef.current = null;
    manualGaokaoScopeChangeUserRef.current = null;
    manualGrammarCatChangeUserRef.current = null;
    manualSpeakingGradeChangeUserRef.current = null;
    grammarCategoryByStageRef.current = {};
    setGrammarCategoryByStage({});
    setXiaoxueGradeState(3);
    setXiaoxueScopeGradeState("all");
    setZhongkaoGradeState(7);
    setZhongkaoScopeGradeState("all");
    setGaokaoGradeState(10);
    setGaokaoScopeGradeState("all");
    setSpeakingJuniorGradeState("all");
    todayStartedRef.current = EMPTY_TODAY;
    todayStartedOwnerRef.current = "";
    setTodayStarted(EMPTY_TODAY);
    setRecentFullDates([]);
    motivationMetaRef.current = {};
    setMotivationMeta({});
    setDismissedAutoProtectDate(null);
    setVictoryReportOpen(false);
    setUser(null);
    setSyncedRemoteStage(null);
    setNeedsStageSelection(false);
    setStageHydrated(true);
    setStageState("zhongkao");
  };

  useEffect(() => {
    const uid = user?.id || "guest";
    try {
      const rawGrade = localStorage.getItem(`lumina_xiaoxue_grade_${uid}`);
      if (rawGrade && manualGradeChangeUserRef.current !== uid) {
        setXiaoxueGradeState(normalizeXiaoxueGrade(rawGrade, 3));
      }
      const rawScope = localStorage.getItem(`lumina_xiaoxue_scope_${uid}`);
      if (rawScope && manualScopeChangeUserRef.current !== uid) {
        setXiaoxueScopeGradeState(normalizeXiaoxueScopeGrade(rawScope, "all"));
      } else if (!rawScope && manualScopeChangeUserRef.current !== uid) {
        setXiaoxueScopeGradeState("all");
      }
      const rawZhongkaoGrade = localStorage.getItem(`lumina_zhongkao_grade_${uid}`);
      if (rawZhongkaoGrade && manualZhongkaoGradeChangeUserRef.current !== uid) {
        setZhongkaoGradeState(normalizeJuniorGrade(rawZhongkaoGrade, 7));
      }
      const rawZhongkaoScope = localStorage.getItem(`lumina_zhongkao_scope_${uid}`);
      if (rawZhongkaoScope && manualZhongkaoScopeChangeUserRef.current !== uid) {
        const jsc = normalizeJuniorScopeGrade(rawZhongkaoScope, "all");
        setZhongkaoScopeGradeState(jsc);
      } else if (!rawZhongkaoScope && manualZhongkaoScopeChangeUserRef.current !== uid) {
        setZhongkaoScopeGradeState("all");
      }
      const rawGaokaoGrade = localStorage.getItem(`lumina_gaokao_grade_${uid}`);
      if (rawGaokaoGrade && manualGaokaoGradeChangeUserRef.current !== uid) {
        setGaokaoGradeState(normalizeHighGrade(rawGaokaoGrade, 10));
      }
      const rawGaokaoScope = localStorage.getItem(`lumina_gaokao_scope_${uid}`);
      if (rawGaokaoScope && manualGaokaoScopeChangeUserRef.current !== uid) {
        setGaokaoScopeGradeState(normalizeHighScopeGrade(rawGaokaoScope, "all"));
      } else if (!rawGaokaoScope && manualGaokaoScopeChangeUserRef.current !== uid) {
        setGaokaoScopeGradeState("all");
      }
      const rawSpeakingGrade = localStorage.getItem(`${LOCAL_SPEAKING_GRADE_KEY}_${uid}`);
      if (rawSpeakingGrade && manualSpeakingGradeChangeUserRef.current !== uid) {
        setSpeakingJuniorGradeState(normalizeSpeakingJuniorGrade(rawSpeakingGrade));
      } else if (!rawSpeakingGrade && manualSpeakingGradeChangeUserRef.current !== uid) {
        setSpeakingJuniorGradeState("all");
      }
      const rawCats = localStorage.getItem(`${LOCAL_GRAMMAR_CAT_KEY}_${uid}`);
      if (rawCats && manualGrammarCatChangeUserRef.current !== uid) {
        const parsed = JSON.parse(rawCats) as Record<string, string>;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          grammarCategoryByStageRef.current = parsed;
          setGrammarCategoryByStage(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [user?.id]);

  const setXiaoxueGrade = (grade: XiaoxueGrade) => {
    const uid = user?.id || "guest";
    setXiaoxueGradeState(grade);
    if (user) {
      manualGradeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ xiaoxue_grade: grade });
    }
    try {
      localStorage.setItem(`lumina_xiaoxue_grade_${uid}`, String(grade));
    } catch {
      // ignore
    }
  };

  const setXiaoxueScopeGrade = (scope: XiaoxueScopeGrade) => {
    const uid = user?.id || "guest";
    setXiaoxueScopeGradeState(scope);
    if (user) {
      manualScopeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ xiaoxue_scope_grade: scope });
    }
    try {
      localStorage.setItem(`lumina_xiaoxue_scope_${uid}`, String(scope));
    } catch {
      // ignore
    }
  };

  const setZhongkaoGrade = (grade: JuniorGrade) => {
    const uid = user?.id || "guest";
    setZhongkaoGradeState(grade);
    if (user) {
      manualZhongkaoGradeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ zhongkao_grade: grade });
    }
    try {
      localStorage.setItem(`lumina_zhongkao_grade_${uid}`, String(grade));
    } catch {
      // ignore
    }
  };

  const setZhongkaoScopeGrade = (scope: JuniorScopeGrade) => {
    const uid = user?.id || "guest";
    setZhongkaoScopeGradeState(scope);
    const mappedSpeaking: SpeakingJuniorGrade = scope === "all" ? "all" : (`g${scope}` as SpeakingJuniorGrade);
    setSpeakingJuniorGradeState(mappedSpeaking);
    if (user) {
      manualZhongkaoScopeChangeUserRef.current = user.id;
      manualSpeakingGradeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({
        zhongkao_scope_grade: scope,
        speaking_junior_grade: mappedSpeaking,
      });
    }
    try {
      localStorage.setItem(`lumina_zhongkao_scope_${uid}`, String(scope));
      localStorage.setItem(`${LOCAL_SPEAKING_GRADE_KEY}_${uid}`, mappedSpeaking);
    } catch {
      // ignore
    }
  };

  const setGaokaoGrade = (grade: HighGrade) => {
    const uid = user?.id || "guest";
    setGaokaoGradeState(grade);
    if (user) {
      manualGaokaoGradeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ gaokao_grade: grade });
    }
    try {
      localStorage.setItem(`lumina_gaokao_grade_${uid}`, String(grade));
    } catch {
      // ignore
    }
  };

  const setGaokaoScopeGrade = (scope: HighScopeGrade) => {
    const uid = user?.id || "guest";
    setGaokaoScopeGradeState(scope);
    if (user) {
      manualGaokaoScopeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ gaokao_scope_grade: scope });
    }
    try {
      localStorage.setItem(`lumina_gaokao_scope_${uid}`, String(scope));
    } catch {
      // ignore
    }
  };

  const setSpeakingJuniorGrade = (grade: SpeakingJuniorGrade) => {
    const uid = user?.id || "guest";
    setSpeakingJuniorGradeState(grade);
    if (user) {
      manualSpeakingGradeChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ speaking_junior_grade: grade });
    }
    try {
      localStorage.setItem(`${LOCAL_SPEAKING_GRADE_KEY}_${uid}`, grade);
    } catch {
      // ignore
    }
  };

  const getGrammarCategory = (targetStage?: LearningStage): string => {
    const key = targetStage ?? stage;
    return grammarCategoryByStage[key] || "全部类型";
  };

  const setGrammarCategory = (category: string, targetStage?: LearningStage) => {
    const uid = user?.id || "guest";
    const key = targetStage ?? stage;
    const nextMap = { ...grammarCategoryByStageRef.current, [key]: category };
    grammarCategoryByStageRef.current = nextMap;
    setGrammarCategoryByStage(nextMap);
    if (user) {
      manualGrammarCatChangeUserRef.current = user.id;
      void updateUserAuthPreferences({ grammar_category_by_stage: nextMap });
    }
    try {
      localStorage.setItem(`${LOCAL_GRAMMAR_CAT_KEY}_${uid}`, JSON.stringify(nextMap));
    } catch {
      // ignore
    }
  };

  const activeXiaoxueGrade: XiaoxueGrade | undefined =
    stage === "xiaoxue" && xiaoxueScopeGrade !== "all" ? xiaoxueScopeGrade : undefined;
  const activeGradeLevel: number | undefined =
    stage === "xiaoxue"
      ? xiaoxueScopeGrade !== "all"
        ? xiaoxueScopeGrade
        : undefined
      : stage === "zhongkao"
      ? zhongkaoScopeGrade !== "all"
        ? zhongkaoScopeGrade
        : undefined
      : stage === "gaokao"
      ? gaokaoScopeGrade !== "all"
        ? gaokaoScopeGrade
        : undefined
      : undefined;

  const persistMotivation = useCallback((next: MotivationMetadata) => {
    motivationMetaRef.current = next;
    setMotivationMeta(next);
    const uid = userRef.current?.id;
    try {
      localStorage.setItem(uid ? `${LOCAL_MOTIVATION_KEY}_${uid}` : LOCAL_MOTIVATION_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    if (uid) {
      void updateUserAuthPreferences({ lumina_motivation: next });
    }
  }, []);

  const streakSummary = useMemo(() => {
    const todayStr = getTodayKey();
    const fullSet = new Set(recentFullDates);
    const todayDoneCount = Object.values(todayProgress).filter(Boolean).length;
    if (todayDoneCount >= 5) fullSet.add(todayStr);
    return evaluateStreakAndFreeze({
      fullDateSet: fullSet,
      totalFullDays: streakDays,
      existingFrozenDates: motivationMeta.frozenDates ?? [],
      todayStr,
    });
  }, [recentFullDates, todayProgress, streakDays, motivationMeta.frozenDates]);

  // 如果昨天漏签触发了自动断签保护，自动同步该保护日期到云端与本地
  useEffect(() => {
    const protectedDate = streakSummary.autoProtectedDate;
    if (!protectedDate) return;
    const existing = motivationMetaRef.current.frozenDates ?? [];
    if (existing.includes(protectedDate)) return;
    const nextMeta: MotivationMetadata = {
      ...motivationMetaRef.current,
      frozenDates: streakSummary.frozenDates,
    };
    persistMotivation(nextMeta);
  }, [streakSummary.autoProtectedDate, streakSummary.frozenDates, persistMotivation]);

  const dismissAutoProtectedNotice = useCallback(() => {
    if (streakSummary.autoProtectedDate) {
      setDismissedAutoProtectDate(streakSummary.autoProtectedDate);
    }
  }, [streakSummary.autoProtectedDate]);

  const dismissCheer = useCallback(() => {
    const cur = motivationMetaRef.current.latestCheer;
    if (!cur || cur.seenAt) return;
    persistMotivation({
      ...motivationMetaRef.current,
      latestCheer: { ...cur, seenAt: new Date().toISOString() },
    });
  }, [persistMotivation]);

  const setSelfRewardGoal = useCallback(
    (title: string, targetDays: number) => {
      const clean = title.trim().slice(0, 80);
      const safeDays = Math.max(1, Math.min(365, Math.round(targetDays)));
      if (!clean) return;
      persistMotivation({
        ...motivationMetaRef.current,
        rewardGoal: {
          title: clean,
          targetDays: safeDays,
          startTotalFullDays: streakDays,
          createdAt: new Date().toISOString(),
          setBy: "self",
          claimedAt: null,
        },
      });
    },
    [persistMotivation, streakDays]
  );

  const clearSelfRewardGoal = useCallback(() => {
    if (motivationMetaRef.current.rewardGoal?.setBy === "parent") return;
    persistMotivation({
      ...motivationMetaRef.current,
      rewardGoal: null,
    });
  }, [persistMotivation]);

  const openVictoryReport = useCallback(() => setVictoryReportOpen(true), []);
  const closeVictoryReport = useCallback(() => setVictoryReportOpen(false), []);

  const visibleAutoProtectedDate =
    streakSummary.autoProtectedDate && streakSummary.autoProtectedDate !== dismissedAutoProtectDate
      ? streakSummary.autoProtectedDate
      : null;

  return (
    <LearningContext.Provider
      value={{
        user,
        authLoading,
        clearMustChangePassword,
        signOut,
        uiLang,
        setUiLang,
        stage,
        setStage,
        stageHydrated,
        needsStageSelection,
        syncedRemoteStage,
        confirmInitialStage,
        xiaoxueGrade,
        setXiaoxueGrade,
        xiaoxueScopeGrade,
        setXiaoxueScopeGrade,
        activeXiaoxueGrade,
        zhongkaoGrade,
        setZhongkaoGrade,
        zhongkaoScopeGrade,
        setZhongkaoScopeGrade,
        gaokaoGrade,
        setGaokaoGrade,
        gaokaoScopeGrade,
        setGaokaoScopeGrade,
        activeGradeLevel,
        speakingJuniorGrade,
        setSpeakingJuniorGrade,
        getGrammarCategory,
        setGrammarCategory,
        savedWords,
        addSavedWord,
        removeSavedWord,
        vocabDone: todayProgress.vocab,
        setVocabDone,
        grammarDone: todayProgress.grammar,
        setGrammarDone,
        readingDone: todayProgress.reading,
        setReadingDone,
        listeningDone: todayProgress.listening,
        setListeningDone,
        speakingDone: todayProgress.speaking,
        setSpeakingDone,
        vocabStarted: todayStarted.vocab,
        setVocabStarted,
        grammarStarted: todayStarted.grammar,
        setGrammarStarted,
        readingStarted: todayStarted.reading,
        setReadingStarted,
        listeningStarted: todayStarted.listening,
        setListeningStarted,
        speakingStarted: todayStarted.speaking,
        setSpeakingStarted,
        streakDays,
        consecutiveStreak: streakSummary.consecutiveStreak,
        availableFreezeCards: streakSummary.availableFreezeCards,
        maxFreezeCards: MAX_FREEZE_CARDS,
        daysToNextFreezeCard: streakSummary.daysToNextCard,
        frozenDates: streakSummary.frozenDates,
        autoProtectedDate: visibleAutoProtectedDate,
        dismissAutoProtectedNotice,
        rewardGoal: motivationMeta.rewardGoal ?? null,
        latestCheer: motivationMeta.latestCheer ?? null,
        dismissCheer,
        setSelfRewardGoal,
        clearSelfRewardGoal,
        victoryReportOpen,
        openVictoryReport,
        closeVictoryReport,
        heatmap14Days,
      }}
    >
      {children}
    </LearningContext.Provider>
  );
}

export function useLearning() {
  const ctx = useContext(LearningContext);
  if (!ctx) throw new Error("useLearning must be used inside LearningProvider");
  return ctx;
}
