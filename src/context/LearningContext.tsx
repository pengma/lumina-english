"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import type { LearningStage, SavedWord } from "@/types/learning";
import { INITIAL_SAVED_WORDS } from "@/data/seed";
import { createClient } from "@/lib/supabase/client";
import { getDefaultMaxGrade, normalizeXiaoxueGrade, type XiaoxueGrade } from "@/lib/xiaoxue-grade";
import {
  buildEmptyHeatmap14Days,
  deleteUserSavedWord,
  fetchUserSavedWords,
  fetchUserStage,
  fetchUserStudyStats,
  isValidLearningStage,
  upsertModuleCompletion,
  upsertUserSavedWord,
  upsertUserStage,
  type DailyProgressState,
  type HeatmapDay,
  type StudyModuleKey,
} from "@/lib/repository";

export interface AuthUser {
  id: string;
  username: string;
  mustChangePassword?: boolean;
}

interface LearningContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  clearMustChangePassword: () => void;
  signOut: () => Promise<void>;
  stage: LearningStage;
  setStage: (stage: LearningStage) => void;
  xiaoxueGrade: XiaoxueGrade;
  setXiaoxueGrade: (grade: XiaoxueGrade) => void;
  xiaoxueMaxGradeOverride: XiaoxueGrade | null;
  setXiaoxueMaxGradeOverride: (grade: XiaoxueGrade | null) => void;
  effectiveXiaoxueMaxGrade: XiaoxueGrade;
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
  heatmap14Days: HeatmapDay[];
}

const LOCAL_SAVED_KEY = "lumina_saved_words_v1";
const LOCAL_DAILY_KEY = "lumina_daily_progress_v1";
const LOCAL_STARTED_KEY = "lumina_daily_started_v1";
const LOCAL_STAGE_KEY = "lumina_stage_v1";
const LearningContext = createContext<LearningContextValue | null>(null);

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

export function LearningProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [stage, setStageState] = useState<LearningStage>("zhongkao");
  const manualStageChangeUserRef = useRef<string | null>(null);
  const [xiaoxueGrade, setXiaoxueGradeState] = useState<XiaoxueGrade>(3);
  const [xiaoxueMaxGradeOverride, setXiaoxueMaxGradeOverrideState] = useState<XiaoxueGrade | null>(null);
  const [savedWords, setSavedWords] = useState<SavedWord[]>(INITIAL_SAVED_WORDS);
  const [todayProgress, setTodayProgress] = useState<DailyProgressState>(EMPTY_TODAY);
  const todayProgressRef = useRef<DailyProgressState>(EMPTY_TODAY);
  const [todayStarted, setTodayStarted] = useState<DailyProgressState>(EMPTY_TODAY);
  const [streakDays, setStreakDays] = useState(0);
  const [heatmap14Days, setHeatmap14Days] = useState<HeatmapDay[]>(() => buildEmptyHeatmap14Days());

  useEffect(() => {
    const supabase = createClient();

    const loadGuestState = () => {
      try {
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
        const cachedDaily = localStorage.getItem(LOCAL_DAILY_KEY);
        if (cachedDaily) {
          const parsed = JSON.parse(cachedDaily) as { date?: string; progress?: DailyProgressState };
          if (parsed.date === getTodayKey() && parsed.progress) {
            todayProgressRef.current = parsed.progress;
            setTodayProgress(parsed.progress);
            const cnt = Object.values(parsed.progress).filter(Boolean).length;
            setStreakDays(cnt >= 5 ? 1 : 0);
            setHeatmap14Days((prev) =>
              prev.map((d, i) => (i === prev.length - 1 ? { ...d, count: cnt } : d))
            );
          }
        }
      } catch {
        // ignore storage errors
      }
    };

    if (!supabase) {
      loadGuestState();
      setAuthLoading(false);
      return;
    }

    let active = true;

    const syncUser = async (
      u: {
        id: string;
        email?: string;
        user_metadata?: { username?: string; must_change_password?: boolean };
      } | null
    ) => {
      if (!active) return;
      if (u) {
        const displayUsername =
          u.user_metadata?.username || (u.email ? u.email.split("@")[0] : "同学");
        setUser({
          id: u.id,
          username: displayUsername,
          mustChangePassword: Boolean(u.user_metadata?.must_change_password),
        });

        try {
          const cachedUserStage = localStorage.getItem(`${LOCAL_STAGE_KEY}_${u.id}`);
          if (isValidLearningStage(cachedUserStage) && manualStageChangeUserRef.current !== u.id) {
            setStageState(cachedUserStage);
          }
          const rawStarted = localStorage.getItem(`${LOCAL_STARTED_KEY}_${u.id}`);
          if (rawStarted) {
            const parsed = JSON.parse(rawStarted) as { date?: string; started?: DailyProgressState };
            if (parsed.date === getTodayKey() && parsed.started) {
              setTodayStarted(parsed.started);
            } else {
              setTodayStarted(EMPTY_TODAY);
            }
          } else {
            setTodayStarted(EMPTY_TODAY);
          }
        } catch {
          setTodayStarted(EMPTY_TODAY);
        }

        const [remoteWords, remoteStats, remoteStage] = await Promise.all([
          fetchUserSavedWords(u.id),
          fetchUserStudyStats(u.id),
          fetchUserStage(u.id),
        ]);

        if (active && remoteWords) setSavedWords(remoteWords);
        if (active && remoteStats) {
          todayProgressRef.current = remoteStats.today;
          setTodayProgress(remoteStats.today);
          setStreakDays(remoteStats.streakDays);
          setHeatmap14Days(remoteStats.heatmap14Days);
        }
        if (active && remoteStage && manualStageChangeUserRef.current !== u.id) {
          setStageState(remoteStage);
          try {
            localStorage.setItem(`${LOCAL_STAGE_KEY}_${u.id}`, remoteStage);
          } catch {
            // ignore
          }
        }
      } else {
        setUser(null);
        todayProgressRef.current = EMPTY_TODAY;
        setTodayProgress(EMPTY_TODAY);
        setTodayStarted(EMPTY_TODAY);
        setStreakDays(0);
        setHeatmap14Days(buildEmptyHeatmap14Days());
        loadGuestState();
      }
      if (active) setAuthLoading(false);
    };

    supabase.auth.getUser().then(({ data }) => {
      syncUser(data.user ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      syncUser(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const markModuleStarted = (key: StudyModuleKey) => {
    setTodayStarted((prev) => {
      if (prev[key]) return prev;
      const next: DailyProgressState = { ...prev, [key]: true };
      const storageKey = user ? `${LOCAL_STARTED_KEY}_${user.id}` : LOCAL_STARTED_KEY;
      try {
        localStorage.setItem(storageKey, JSON.stringify({ date: getTodayKey(), started: next }));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const updateModuleDone = (key: StudyModuleKey, done: boolean) => {
    const prev = todayProgressRef.current;
    const prevCnt = Object.values(prev).filter(Boolean).length;
    const next: DailyProgressState = { ...prev, [key]: done };
    const cnt = Object.values(next).filter(Boolean).length;
    const todayStr = getTodayKey();

    todayProgressRef.current = next;
    setTodayProgress(next);

    setHeatmap14Days((hPrev) =>
      hPrev.map((d) => (d.date === todayStr ? { ...d, count: cnt } : d))
    );

    if (prevCnt < 5 && cnt === 5) {
      setStreakDays((s) => s + 1);
    } else if (prevCnt === 5 && cnt < 5) {
      setStreakDays((s) => Math.max(0, s - 1));
    }

    if (user) {
      upsertModuleCompletion(user.id, next).then((res) => {
        if (typeof res.streakDays === "number") {
          setStreakDays(res.streakDays);
        }
      });
    } else {
      try {
        localStorage.setItem(LOCAL_DAILY_KEY, JSON.stringify({ date: todayStr, progress: next }));
      } catch {
        // ignore
      }
    }
  };

  const addSavedWord = (item: SavedWord) => {
    if (savedWords.some((w) => w.word === item.word)) return false;
    const next = [item, ...savedWords];
    setSavedWords(next);

    if (user) {
      upsertUserSavedWord(user.id, item);
    } else {
      try {
        localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
    return true;
  };

  const removeSavedWord = (word: string) => {
    const next = savedWords.filter((w) => w.word !== word);
    setSavedWords(next);
    if (user) {
      deleteUserSavedWord(user.id, word);
    } else {
      try {
        localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const clearMustChangePassword = () => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
  };

  const setStage = (nextStage: LearningStage) => {
    setStageState(nextStage);
    if (user) {
      manualStageChangeUserRef.current = user.id;
      try {
        localStorage.setItem(`${LOCAL_STAGE_KEY}_${user.id}`, nextStage);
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

  const signOut = async () => {
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    manualStageChangeUserRef.current = null;
    setUser(null);
    setStageState("zhongkao");
  };

  useEffect(() => {
    const uid = user?.id || "guest";
    try {
      const rawGrade = localStorage.getItem(`lumina_xiaoxue_grade_${uid}`);
      if (rawGrade) setXiaoxueGradeState(normalizeXiaoxueGrade(rawGrade, 3));
      const rawOver = localStorage.getItem(`lumina_xiaoxue_max_override_${uid}`);
      if (rawOver) {
        setXiaoxueMaxGradeOverrideState(normalizeXiaoxueGrade(rawOver, 6));
      } else {
        setXiaoxueMaxGradeOverrideState(null);
      }
    } catch {
      // ignore
    }
  }, [user?.id]);

  const setXiaoxueGrade = (grade: XiaoxueGrade) => {
    const uid = user?.id || "guest";
    setXiaoxueGradeState(grade);
    setXiaoxueMaxGradeOverrideState(null);
    try {
      localStorage.setItem(`lumina_xiaoxue_grade_${uid}`, String(grade));
      localStorage.removeItem(`lumina_xiaoxue_max_override_${uid}`);
    } catch {
      // ignore
    }
  };

  const setXiaoxueMaxGradeOverride = (grade: XiaoxueGrade | null) => {
    const uid = user?.id || "guest";
    setXiaoxueMaxGradeOverrideState(grade);
    try {
      if (grade === null) {
        localStorage.removeItem(`lumina_xiaoxue_max_override_${uid}`);
      } else {
        localStorage.setItem(`lumina_xiaoxue_max_override_${uid}`, String(grade));
      }
    } catch {
      // ignore
    }
  };

  const effectiveXiaoxueMaxGrade = xiaoxueMaxGradeOverride ?? getDefaultMaxGrade(xiaoxueGrade);

  return (
    <LearningContext.Provider
      value={{
        user,
        authLoading,
        clearMustChangePassword,
        signOut,
        stage,
        setStage,
        xiaoxueGrade,
        setXiaoxueGrade,
        xiaoxueMaxGradeOverride,
        setXiaoxueMaxGradeOverride,
        effectiveXiaoxueMaxGrade,
        savedWords,
        addSavedWord,
        removeSavedWord,
        vocabDone: todayProgress.vocab,
        setVocabDone: (d) => updateModuleDone("vocab", d),
        grammarDone: todayProgress.grammar,
        setGrammarDone: (d) => updateModuleDone("grammar", d),
        readingDone: todayProgress.reading,
        setReadingDone: (d) => updateModuleDone("reading", d),
        listeningDone: todayProgress.listening,
        setListeningDone: (d) => updateModuleDone("listening", d),
        speakingDone: todayProgress.speaking,
        setSpeakingDone: (d) => updateModuleDone("speaking", d),
        vocabStarted: todayStarted.vocab,
        setVocabStarted: () => markModuleStarted("vocab"),
        grammarStarted: todayStarted.grammar,
        setGrammarStarted: () => markModuleStarted("grammar"),
        readingStarted: todayStarted.reading,
        setReadingStarted: () => markModuleStarted("reading"),
        listeningStarted: todayStarted.listening,
        setListeningStarted: () => markModuleStarted("listening"),
        speakingStarted: todayStarted.speaking,
        setSpeakingStarted: () => markModuleStarted("speaking"),
        streakDays,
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
