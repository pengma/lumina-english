"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkAllFiveBanksMastered,
  clearBankCelebrated,
  hasCelebratedBank,
  markBankCelebrated,
  resetAllFiveBanksForStage,
  type BankModuleKey,
} from "@/lib/bank-celebration";
import type { LearningStage } from "@/types/learning";

interface UseBankCelebrationParams {
  module: BankModuleKey;
  userId?: string | null;
  stage: LearningStage;
  activeGradeLevel?: number;
  loading: boolean;
  totalCount: number;
  isBankComplete: boolean;
  onResetModule: () => void | Promise<void>;
}

/**
 * - 单模块 100% 通关：由页面直接在学习内容区持续渲染 <BankCompletionCard />（无需弹窗，切走再切回仍保持显示，直到点击“再学一遍”或升级）。
 * - 五大题库全部 100% 通关：自动触发全屏 <GrandStageCelebrationOverlay />，点击“返回”后即可正常操作页面。
 */
export function useBankCelebration({
  module,
  userId,
  stage,
  activeGradeLevel,
  loading,
  totalCount,
  isBankComplete,
  onResetModule,
}: UseBankCelebrationParams) {
  const [grandOpen, setGrandOpen] = useState(false);
  const [allFiveMastered, setAllFiveMastered] = useState(false);

  const scopeKey = `${userId || "guest"}_${stage}_${activeGradeLevel ?? "all"}_${module}`;
  const prevScopeKeyRef = useRef<string>(scopeKey);
  const checkingRef = useRef<boolean>(false);

  useEffect(() => {
    if (prevScopeKeyRef.current !== scopeKey) {
      prevScopeKeyRef.current = scopeKey;
      checkingRef.current = false;
      setGrandOpen(false);
      setAllFiveMastered(false);
    }
  }, [scopeKey]);

  useEffect(() => {
    if (loading || totalCount <= 0) return;

    if (!isBankComplete) {
      setAllFiveMastered(false);
      return;
    }

    let cancelled = false;
    // 短暂防抖 180ms：防止切换学段/年级瞬间在页面将 loading 置 true 前用旧一帧状态误触发核验
    const timer = window.setTimeout(() => {
      if (cancelled || checkingRef.current) return;
      checkingRef.current = true;

      void checkAllFiveBanksMastered({
        userId,
        stage,
        activeGradeLevel,
        justCompletedModule: module,
      })
        .then((allFiveDone) => {
          if (cancelled) return;
          setAllFiveMastered(allFiveDone);
          if (allFiveDone && !hasCelebratedBank(userId, stage, activeGradeLevel, "all5")) {
            markBankCelebrated(userId, stage, activeGradeLevel, "all5");
            setGrandOpen(true);
          }
        })
        .finally(() => {
          checkingRef.current = false;
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loading, totalCount, isBankComplete, userId, stage, activeGradeLevel, module]);

  const closeGrandCelebration = useCallback(() => {
    setGrandOpen(false);
  }, []);

  const openGrandCelebration = useCallback(() => {
    setGrandOpen(true);
  }, []);

  const handleReplayModule = useCallback(async () => {
    clearBankCelebrated(userId, stage, activeGradeLevel, module);
    setAllFiveMastered(false);
    setGrandOpen(false);
    await onResetModule();
  }, [userId, stage, activeGradeLevel, module, onResetModule]);

  const handleReplayAllFive = useCallback(async () => {
    await resetAllFiveBanksForStage(userId, stage, activeGradeLevel);
    setAllFiveMastered(false);
    setGrandOpen(false);
    await onResetModule();
  }, [userId, stage, activeGradeLevel, onResetModule]);

  return {
    grandOpen,
    allFiveMastered,
    closeGrandCelebration,
    openGrandCelebration,
    handleReplayModule,
    handleReplayAllFive,
  };
}
