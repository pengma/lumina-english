import type { UiLanguage } from "@/lib/i18n";
import {
  getGrandScopeLabel,
  getModuleBankCelebrationCopy,
  getModuleShortLabel,
  type BankModuleKey,
} from "@/lib/bank-celebration";
import type { LearningStage } from "@/types/learning";

export interface ShareCelebrationPosterParams {
  variant: "module" | "grand";
  module: BankModuleKey;
  stage: LearningStage;
  activeGradeLevel?: number;
  totalCount: number;
  username?: string | null;
  lang: UiLanguage;
}

export type SharePosterResult =
  | { status: "shared" }
  | { status: "cancelled" }
  | { status: "preview"; previewUrl: string; filename: string; isMobile: boolean }
  | { status: "downloaded"; copiedToClipboard: boolean; previewUrl: string; filename: string }
  | { status: "error" };

const POSTER_THEME_COLORS: Record<
  "indigo" | "violet" | "emerald" | "sky" | "rose" | "grand",
  {
    bgTop: string;
    bgMid: string;
    bgBottom: string;
    cardBorder: string;
    badgeBg: string;
    badgeText: string;
    titleGrad: [string, string, string];
    accent: string;
  }
> = {
  indigo: {
    bgTop: "#eef2ff",
    bgMid: "#faf5ff",
    bgBottom: "#ffffff",
    cardBorder: "#c7d2fe",
    badgeBg: "#e0e7ff",
    badgeText: "#4338ca",
    titleGrad: ["#4f46e5", "#c026d3", "#f59e0b"],
    accent: "#4f46e5",
  },
  violet: {
    bgTop: "#f5f3ff",
    bgMid: "#fdf2f8",
    bgBottom: "#ffffff",
    cardBorder: "#ddd6fe",
    badgeBg: "#ede9fe",
    badgeText: "#6d28d9",
    titleGrad: ["#7c3aed", "#ec4899", "#f97316"],
    accent: "#7c3aed",
  },
  emerald: {
    bgTop: "#ecfdf5",
    bgMid: "#f0fdfa",
    bgBottom: "#ffffff",
    cardBorder: "#a7f3d0",
    badgeBg: "#d1fae5",
    badgeText: "#047857",
    titleGrad: ["#059669", "#0284c7", "#8b5cf6"],
    accent: "#059669",
  },
  sky: {
    bgTop: "#f0f9ff",
    bgMid: "#eef2ff",
    bgBottom: "#ffffff",
    cardBorder: "#bae6fd",
    badgeBg: "#e0f2fe",
    badgeText: "#0369a1",
    titleGrad: ["#0284c7", "#6366f1", "#ec4899"],
    accent: "#0284c7",
  },
  rose: {
    bgTop: "#fff1f2",
    bgMid: "#fffbeb",
    bgBottom: "#ffffff",
    cardBorder: "#fecdd3",
    badgeBg: "#ffe4e6",
    badgeText: "#be123c",
    titleGrad: ["#e11d48", "#f59e0b", "#7c3aed"],
    accent: "#e11d48",
  },
  grand: {
    bgTop: "#fffbeb",
    bgMid: "#fff1f2",
    bgBottom: "#eef2ff",
    cardBorder: "#fcd34d",
    badgeBg: "#fef3c7",
    badgeText: "#b45309",
    titleGrad: ["#ea580c", "#e11d48", "#7c3aed"],
    accent: "#ea580c",
  },
};

function isMobileOrTabletDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod|Android|Mobile|HarmonyOS/i.test(ua) ||
    (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1)
  );
}

function isAppleTouchDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1)
  );
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = "";
  const tokens = /[\u4e00-\u9fa5]/.test(text) ? Array.from(text) : text.split(/(\s+)/);

  for (const token of tokens) {
    const candidate = current + token;
    if (ctx.measureText(candidate).width > maxWidth && current.trim().length > 0) {
      lines.push(current.trim());
      current = token.trimStart();
    } else {
      current = candidate;
    }
  }
  if (current.trim().length > 0) lines.push(current.trim());
  return lines;
}

// 纯矢量绘制皇冠，确保 iOS / iPadOS / Android / Windows 渲染 100% 统一清晰，不依赖系统 Emoji 字体
function drawVectorCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);
  const w = size;
  const h = size * 0.72;
  ctx.beginPath();
  ctx.moveTo(-w * 0.48, h * 0.36);
  ctx.lineTo(-w * 0.56, -h * 0.28);
  ctx.lineTo(-w * 0.22, h * 0.02);
  ctx.lineTo(0, -h * 0.44);
  ctx.lineTo(w * 0.22, h * 0.02);
  ctx.lineTo(w * 0.56, -h * 0.28);
  ctx.lineTo(w * 0.48, h * 0.36);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  drawRoundedRect(ctx, -w * 0.48, h * 0.42, w * 0.96, h * 0.16, 6);
  ctx.fill();

  // 皇冠顶珠
  [
    { x: -w * 0.56, y: -h * 0.34 },
    { x: 0, y: -h * 0.5 },
    { x: w * 0.56, y: -h * 0.34 },
  ].forEach((pt) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, size * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = "#fef08a";
    ctx.fill();
  });
  ctx.restore();
}

// 纯矢量绘制奖杯，跨平台高清一致
function drawVectorTrophy(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = size * 0.09;
  ctx.lineCap = "round";

  // 奖杯左右耳环
  ctx.beginPath();
  ctx.arc(-size * 0.34, -size * 0.14, size * 0.18, Math.PI * 0.55, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size * 0.34, -size * 0.14, size * 0.18, -Math.PI * 0.5, Math.PI * 0.45);
  ctx.stroke();

  // 杯身
  ctx.beginPath();
  ctx.moveTo(-size * 0.32, -size * 0.36);
  ctx.lineTo(size * 0.32, -size * 0.36);
  ctx.quadraticCurveTo(size * 0.3, size * 0.14, 0, size * 0.16);
  ctx.quadraticCurveTo(-size * 0.3, size * 0.14, -size * 0.32, -size * 0.36);
  ctx.closePath();
  ctx.fill();

  // 支柱与底座
  drawRoundedRect(ctx, -size * 0.07, size * 0.12, size * 0.14, size * 0.22, 4);
  ctx.fill();
  drawRoundedRect(ctx, -size * 0.28, size * 0.3, size * 0.56, size * 0.13, 6);
  ctx.fill();
  ctx.restore();
}

function drawVectorCheckBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.fillStyle = "#10b981";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.34);
  ctx.lineTo(cx + r * 0.44, cy - r * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawPaintedFirework(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  colors: [string, string, string]
) {
  ctx.save();
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.18);
  glow.addColorStop(0, `${colors[0]}3d`);
  glow.addColorStop(0.5, `${colors[1]}1c`);
  glow.addColorStop(1, `${colors[0]}00`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
  ctx.fill();

  const rays = 36;
  for (let i = 0; i < rays; i++) {
    const angle = (Math.PI * 2 * i) / rays;
    const len = radius * (i % 2 === 0 ? 1 : 0.72);
    const ex = cx + Math.cos(angle) * len;
    const ey = cy + Math.sin(angle) * len + len * 0.14;
    const ctrlX = cx + Math.cos(angle) * (len * 0.55);
    const ctrlY = cy + Math.sin(angle) * (len * 0.55);
    const col = colors[i % 3];

    const grad = ctx.createLinearGradient(cx, cy, ex, ey);
    grad.addColorStop(0, `${col}00`);
    grad.addColorStop(0.42, `${col}88`);
    grad.addColorStop(1, col);

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(ctrlX, ctrlY, ex, ey);
    ctx.strokeStyle = grad;
    ctx.lineWidth = i % 2 === 0 ? 4.4 : 2.9;
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(ex, ey, i % 2 === 0 ? 4.8 : 3.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fffdf0";
    ctx.beginPath();
    ctx.arc(ex, ey, i % 2 === 0 ? 2.2 : 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const inner = 18;
  for (let i = 0; i < inner; i++) {
    const angle = (Math.PI * 2 * i) / inner + 0.18;
    const len = radius * 0.42;
    const ex = cx + Math.cos(angle) * len;
    const ey = cy + Math.sin(angle) * len;
    ctx.fillStyle = colors[2];
    ctx.beginPath();
    ctx.arc(ex, ey, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export async function renderCelebrationPosterBlob(
  params: ShareCelebrationPosterParams
): Promise<Blob | null> {
  if (typeof document === "undefined") return null;

  const { variant, module, stage, activeGradeLevel, totalCount, username, lang } = params;
  const isGrand = variant === "grand";
  const isEn = lang === "en";
  const cleanName = (username || "").trim();
  const copy = getModuleBankCelebrationCopy(module, stage, activeGradeLevel, totalCount, cleanName);
  const theme = isGrand ? POSTER_THEME_COLORS.grand : POSTER_THEME_COLORS[copy.theme];

  const W = 1080;
  const H = 1440;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const sansFont =
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
  const serifFont = 'Georgia, "Times New Roman", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", serif';

  // 1. 节日柔光渐变底色
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(0.55, theme.bgMid);
  bg.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 2. 四周大范围绚丽五彩烟花
  drawPaintedFirework(ctx, 180, 215, 180, ["#e11d48", "#f97316", "#facc15"]);
  drawPaintedFirework(ctx, 900, 200, 190, ["#7c3aed", "#ec4899", "#38bdf8"]);
  drawPaintedFirework(ctx, 540, 120, 138, ["#0284c7", "#10b981", "#fbbf24"]);
  if (isGrand) {
    drawPaintedFirework(ctx, 135, 620, 140, ["#d946ef", "#f59e0b", "#14b8a6"]);
    drawPaintedFirework(ctx, 945, 600, 145, ["#ea580c", "#e11d48", "#06b6d4"]);
  }

  // 3. 中央高质感荣誉贺卡
  const cardX = 76;
  const cardY = 230;
  const cardW = W - 152;
  const cardH = H - 350;

  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.1)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 48);
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 48);
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 4;
  ctx.stroke();

  // 4. 顶部矢量立体皇冠 / 奖杯主徽章
  const emblemCx = W / 2;
  const emblemCy = cardY + 128;
  const emblemGrad = ctx.createLinearGradient(emblemCx - 64, emblemCy - 64, emblemCx + 64, emblemCy + 64);
  if (isGrand) {
    emblemGrad.addColorStop(0, "#fbbf24");
    emblemGrad.addColorStop(0.5, "#f97316");
    emblemGrad.addColorStop(1, "#f43f5e");
  } else {
    emblemGrad.addColorStop(0, theme.titleGrad[0]);
    emblemGrad.addColorStop(1, theme.titleGrad[1]);
  }
  ctx.save();
  ctx.shadowColor = `${theme.accent}44`;
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, emblemCx - 66, emblemCy - 66, 132, 132, 34);
  ctx.fillStyle = emblemGrad;
  ctx.fill();
  ctx.restore();

  if (isGrand) {
    drawVectorCrown(ctx, emblemCx, emblemCy, 76);
  } else {
    drawVectorTrophy(ctx, emblemCx, emblemCy, 76);
  }

  // 5. 通关标签胶囊
  const badgeText = isGrand
    ? isEn
      ? "5 / 5 GRAND MASTERY · 100% COMPLETE"
      : "五大题库 100% 全部通关 · 超级大满贯"
    : isEn
    ? copy.badgeEn
    : copy.badgeZh;
  ctx.font = `700 26px ${sansFont}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const badgeW = Math.min(cardW - 100, ctx.measureText(badgeText).width + 68);
  const badgeY = emblemCy + 96;
  drawRoundedRect(ctx, W / 2 - badgeW / 2, badgeY, badgeW, 54, 27);
  ctx.fillStyle = theme.badgeBg;
  ctx.fill();
  ctx.fillStyle = theme.badgeText;
  ctx.fillText(badgeText, W / 2, badgeY + 28);

  // 6. 彩色渐变恭喜大标题（含用户名）
  const grandScopeLabel = getGrandScopeLabel(stage, activeGradeLevel, lang);
  const headline = isGrand
    ? isEn
      ? cleanName
        ? `${cleanName}, Congratulations! You've Mastered All of ${grandScopeLabel}!`
        : `Congratulations! You've Mastered All of ${grandScopeLabel}!`
      : cleanName
      ? `${cleanName}，恭喜你学完${grandScopeLabel}！`
      : `恭喜你学完${grandScopeLabel}！`
    : isEn
    ? copy.headlineEn
    : copy.headlineZh;

  ctx.font = `800 ${isEn ? 48 : 54}px ${sansFont}`;
  const headlineLines = wrapTextLines(ctx, headline, cardW - 110);
  let cursorY = badgeY + 114;

  const titleGrad = ctx.createLinearGradient(cardX + 80, cursorY, cardX + cardW - 80, cursorY + 80);
  titleGrad.addColorStop(0, theme.titleGrad[0]);
  titleGrad.addColorStop(0.5, theme.titleGrad[1]);
  titleGrad.addColorStop(1, theme.titleGrad[2]);
  ctx.fillStyle = titleGrad;
  for (const line of headlineLines) {
    ctx.fillText(line, W / 2, cursorY);
    cursorY += isEn ? 62 : 70;
  }

  // 7. 5/5 大满贯五科矢量点亮徽章
  if (isGrand) {
    const mods: BankModuleKey[] = ["vocab", "grammar", "reading", "listening", "speaking"];
    const rowY = cursorY + 8;
    const gap = 16;
    const innerW = cardW - 104;
    const chipW = (innerW - gap * 4) / 5;
    const chipH = 112;
    mods.forEach((m, idx) => {
      const x = cardX + 52 + idx * (chipW + gap);
      drawRoundedRect(ctx, x, rowY, chipW, chipH, 22);
      ctx.fillStyle = "#fffbeb";
      ctx.fill();
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      drawVectorCheckBadge(ctx, x + chipW / 2, rowY + 42, 20);

      ctx.textAlign = "center";
      ctx.font = `700 21px ${sansFont}`;
      ctx.fillStyle = "#334155";
      ctx.fillText(getModuleShortLabel(m, lang), x + chipW / 2, rowY + 86);
    });
    cursorY = rowY + chipH + 34;
  } else {
    cursorY += 16;
  }

  // 8. 走心祝福语卡片（根据剩余安全高度自动微调字号与行高，防止超长用户名/英文大满贯压到底部品牌栏）
  const msgText = isGrand
    ? isEn
      ? `${cleanName ? `${cleanName}, y` : "Y"}ou are truly amazing! Every single bank — Vocabulary, Grammar, Reading, Listening, and Speaking — is now 100% mastered! Thank you to the persistent, brave you who kept learning and never gave up.`
      : `${cleanName ? `${cleanName}，` : ""}你简直太棒了！单词、语法、阅读、听力、口语五大题库全部 100% 通关！感谢这个每天坚持学习、遇到难题永不放弃的自己——一路走来的每一次积累，都在今天绽放出最耀眼的光芒！`
    : isEn
    ? copy.messageEn
    : copy.messageZh;

  const quoteEn = isGrand
    ? "Thank you to the unstoppable you who kept learning and never gave up."
    : copy.quoteEn;

  const footerY = cardY + cardH - 54;
  const maxBoxBottom = footerY - 36;
  const availableBoxH = Math.max(200, maxBoxBottom - cursorY);

  const boxX = cardX + 52;
  const boxW = cardW - 104;

  let msgFontSize = 30;
  let msgLineH = 46;
  let quoteFontSize = 25;
  let quoteLineH = 38;
  let boxPadTop = 52;
  let boxPadBottom = 34;
  let gapBeforeQuote = 22;

  let msgLines: string[] = [];
  let quoteLines: string[] = [];
  let boxH = 0;

  for (let attempt = 0; attempt < 5; attempt++) {
    ctx.font = `500 ${msgFontSize}px ${sansFont}`;
    msgLines = wrapTextLines(ctx, msgText, boxW - 72);
    ctx.font = `italic ${quoteFontSize}px ${serifFont}`;
    quoteLines = wrapTextLines(ctx, `“${quoteEn}”`, boxW - 72);
    boxH =
      boxPadTop +
      msgLines.length * msgLineH +
      gapBeforeQuote +
      quoteLines.length * quoteLineH +
      boxPadBottom;
    if (boxH <= availableBoxH) break;
    msgFontSize = Math.max(22, msgFontSize - 2);
    msgLineH = Math.max(33, msgLineH - 3);
    quoteFontSize = Math.max(20, quoteFontSize - 1.5);
    quoteLineH = Math.max(29, quoteLineH - 2.5);
    boxPadTop = Math.max(36, boxPadTop - 4);
    boxPadBottom = Math.max(22, boxPadBottom - 3);
    gapBeforeQuote = Math.max(14, gapBeforeQuote - 2);
  }

  drawRoundedRect(ctx, boxX, cursorY, boxW, Math.min(boxH, availableBoxH), 30);
  ctx.fillStyle = theme.bgTop;
  ctx.fill();
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.font = `500 ${msgFontSize}px ${sansFont}`;
  ctx.fillStyle = "#1e293b";
  let ty = cursorY + boxPadTop;
  for (const line of msgLines) {
    ctx.fillText(line, boxX + 36, ty);
    ty += msgLineH;
  }

  ty += Math.max(8, gapBeforeQuote - 6);
  ctx.font = `italic ${quoteFontSize}px ${serifFont}`;
  ctx.fillStyle = "#4338ca";
  for (const line of quoteLines) {
    if (ty > cursorY + availableBoxH - 12) break;
    ctx.fillText(line, boxX + 36, ty);
    ty += quoteLineH;
  }

  // 9. 底部品牌与荣耀日期印章
  const now = new Date();
  const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(
    now.getDate()
  ).padStart(2, "0")}`;

  ctx.textAlign = "left";
  ctx.font = `700 28px ${sansFont}`;
  ctx.fillStyle = "#312e81";
  ctx.fillText("Lumina English", cardX + 56, footerY);

  ctx.textAlign = "right";
  ctx.font = `600 24px ${sansFont}`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(
    isEn ? `Achieved on ${dateStr}` : `荣耀纪念 · ${dateStr}`,
    cardX + cardW - 56,
    footerY
  );

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png", 1);
  });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 6000);
}

export async function captureAndShareCelebration(
  params: ShareCelebrationPosterParams
): Promise<SharePosterResult> {
  try {
    const blob = await renderCelebrationPosterBlob(params);
    if (!blob) return { status: "error" };

    const safeName = (params.username || "lumina").replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "");
    const suffix = params.variant === "grand" ? "grand-mastery" : params.module;
    const filename = `Lumina-${safeName}-${suffix}.png`;
    const isMobile = isMobileOrTabletDevice();
    const isApple = isAppleTouchDevice();

    // 1. 优先调用 iOS / iPadOS / Android / macOS Safari 原生系统分享（仅传 files，避免 iOS 微信只识别文字而丢失图片）
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        const file = new File([blob], filename, { type: "image/png", lastModified: Date.now() });
        const canShareFiles =
          typeof navigator.canShare === "function" ? navigator.canShare({ files: [file] }) : false;

        if (canShareFiles) {
          // iPhone / iPad Safari 只传 files 最稳定（微信、朋友圈、存储图像、AirDrop 全部直接接收高清原图）
          if (isApple) {
            await navigator.share({ files: [file] });
          } else {
            await navigator.share({
              files: [file],
              title: params.lang === "en" ? "Lumina English Achievement!" : "Lumina English 通关喜报",
            });
          }
          return { status: "shared" };
        }
      } catch (err) {
        const errName = (err as { name?: string })?.name || "";
        if (errName === "AbortError") {
          return { status: "cancelled" };
        }
        // NotAllowedError / TypeError 等异常继续走下方兜底方案
      }
    }

    const previewUrl = URL.createObjectURL(blob);

    // 2. iOS / iPadOS / Android 兜底（例如微信内置浏览器、iOS 第三方 WebView 或非 HTTPS 测试环境）：
    //    在移动端 <a download> 往往无效，直接弹出高清原图预览窗，支持“长按图片保存到相册 / 转发微信”！
    if (isMobile) {
      if (!isApple) {
        // Android 浏览器额外尝试一次本地保存
        try {
          triggerDownload(blob, filename);
        } catch {
          // ignore
        }
      }
      return { status: "preview", previewUrl, filename, isMobile: true };
    }

    // 3. Mac / Windows 桌面端 Chrome / Edge：自动下载 PNG + 复制图片到剪贴板（微信电脑版直接粘贴）
    let copiedToClipboard = false;
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === "function" &&
      typeof ClipboardItem !== "undefined"
    ) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        copiedToClipboard = true;
      } catch {
        copiedToClipboard = false;
      }
    }

    triggerDownload(blob, filename);
    return { status: "downloaded", copiedToClipboard, previewUrl, filename };
  } catch {
    return { status: "error" };
  }
}
