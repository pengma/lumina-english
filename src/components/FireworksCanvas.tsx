"use client";

import { useEffect, useRef } from "react";

interface FireworksCanvasProps {
  mode: "card" | "fullscreen";
  className?: string;
}

interface TrailPoint {
  x: number;
  y: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  fadeColor?: string;
  coreColor: string;
  size: number;
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  wind: number;
  twinkle: boolean;
  twinklePhase: number;
  crackle?: boolean;
  crackleDone?: boolean;
  // Crossette 二次裂变母弹：飞出一段距离后在空中炸成独立小花簇
  splitPalette?: [string, string, string];
  splitDone?: boolean;
  // Palm 椰树彗星枝：飞行过程中沿途持续洒出金色细碎火星
  shedEmbers?: boolean;
  shedTick?: number;
  trail: TrailPoint[];
  maxTrail: number;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  palette: [string, string, string];
  scale: number;
  species: number;
  trail: TrailPoint[];
}

interface BurstFlash {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  ringWidth: number;
}

// 真实烟花化学发色灵感配色：主彩 + 撞色花蕊 + 余烬流金
const FIREWORK_PALETTES: [string, string, string][] = [
  ["#e11d48", "#fb923c", "#facc15"], // 绯红 + 暖橘 + 流金
  ["#7c3aed", "#ec4899", "#38bdf8"], // 紫罗兰 + 霓虹粉 + 晴空蓝
  ["#0284c7", "#10b981", "#fbbf24"], // 宝蓝 + 翠绿 + 香槟金
  ["#db2777", "#8b5cf6", "#fde047"], // 玫红 + 炫紫 + 明黄
  ["#ea580c", "#f59e0b", "#fef08a"], // 锦冠烈金 + 琥珀 + 淡金
  ["#06b6d4", "#4f46e5", "#f43f5e"], // 青碧 + 靛蓝 + 珊瑚红
  ["#dc2626", "#f59e0b", "#10b981"], // 中国红 + 暖金 + 碧玉绿
  ["#d946ef", "#3b82f6", "#f472b6"], // 魅紫 + 蔚蓝 + 樱花粉
];

const RAINBOW_SPECTRUM = [
  "#e11d48",
  "#f97316",
  "#eab308",
  "#10b981",
  "#0ea5e9",
  "#6366f1",
  "#d946ef",
];

// 真实烟花尺寸分层：小型点缀 / 中型标准 / 巨型主礼花，彻底打破“一样大”的机械感
function pickRealisticScale(mode: "card" | "fullscreen", tier?: "small" | "medium" | "giant"): number {
  const chosen =
    tier ??
    (() => {
      const r = Math.random();
      if (r < 0.28) return "small";
      if (r < 0.72) return "medium";
      return "giant";
    })();

  if (mode === "card") {
    if (chosen === "small") return 0.48 + Math.random() * 0.22; // 0.48 ~ 0.70 小巧点缀
    if (chosen === "medium") return 0.85 + Math.random() * 0.3; // 0.85 ~ 1.15 标准礼花
    return 1.32 + Math.random() * 0.42; // 1.32 ~ 1.74 震撼巨型主花
  }
  if (chosen === "small") return 0.52 + Math.random() * 0.24;
  if (chosen === "medium") return 0.92 + Math.random() * 0.32;
  return 1.42 + Math.random() * 0.48; // 全屏巨型主花可横跨大半夜空
}

export function FireworksCanvas({ mode, className = "" }: FireworksCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let destroyed = false;

    const particles: SparkParticle[] = [];
    const rockets: Rocket[] = [];
    const flashes: BurstFlash[] = [];

    const pickPalette = (): [string, string, string] =>
      FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];

    // 真实二次噼啪星簇
    const spawnCrackle = (x: number, y: number, color: string) => {
      const subCount = 4 + Math.floor(Math.random() * 5);
      for (let i = 0; i < subCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.5 + Math.random() * 1.4;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: i % 2 === 0 ? color : "#f59e0b",
          coreColor: "#fffbeb",
          size: 1.3 + Math.random() * 0.85,
          alpha: 0.94,
          decay: 0.011 + Math.random() * 0.008,
          gravity: 0.022,
          drag: 0.956,
          wind: (Math.random() - 0.5) * 0.01,
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          trail: [],
          maxTrail: 5,
        });
      }
    };

    // 千轮子母烟花（Crossette）的空中二次小花绽放
    const spawnCrossetteSubBurst = (x: number, y: number, palette: [string, string, string]) => {
      const count = 9 + Math.floor(Math.random() * 5);
      const subColor = palette[1];
      flashes.push({
        x,
        y,
        radius: 3,
        maxRadius: 28,
        color: subColor,
        alpha: 0.45,
        ringWidth: 1.5,
      });
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const spd = 1.2 + Math.random() * 1.9;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: i % 3 === 0 ? palette[2] : subColor,
          coreColor: "#ffffff",
          size: 1.7 + Math.random() * 0.8,
          alpha: 0.98,
          decay: 0.008 + Math.random() * 0.005,
          gravity: 0.026,
          drag: 0.968,
          wind: (Math.random() - 0.5) * 0.008,
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          trail: [],
          maxTrail: 9,
        });
      }
    };

    // 7 种真实烟花形态：0=3D随机球形牡丹 1=超大垂柳流金 2=斜向土星环 3=千轮子母花束(Crossette) 4=椰树大彗星(Palm) 5=节日彩心(Heart) 6=不规则星团菊花
    const spawnBurst = (
      cx: number,
      cy: number,
      palette: [string, string, string],
      scale: number,
      forcedSpecies?: number
    ) => {
      const species = forcedSpecies ?? Math.floor(Math.random() * 7);
      const isCard = mode === "card";
      const dimFactor = Math.max(0.72, Math.min(1.38, Math.min(width, height) / (isCard ? 460 : 680)));
      const baseSpeed = (isCard ? 4.0 : 5.8) * scale * dimFactor;
      const breeze = (Math.random() - 0.5) * 0.016; // 每朵烟花略带不同微风漂移，更显真实自然

      // 爆裂中心柔光晕（随烟花大小同步变化）
      flashes.push({
        x: cx,
        y: cy,
        radius: 6,
        maxRadius: (isCard ? 78 : 122) * scale * dimFactor,
        color: palette[0],
        alpha: 0.58,
        ringWidth: Math.max(1.5, (isCard ? 2.2 : 3.0) * Math.min(1.2, scale)),
      });

      if (species === 0) {
        // 1. 真实 3D 球形大牡丹（非等距、按三维球体随机投影分布 + 内部撞色花蕊 + 渐变为余烬色）
        const count = Math.round((isCard ? 46 : 72) * Math.max(0.65, Math.min(1.35, scale)));
        const stretchX = 0.88 + Math.random() * 0.24;
        const stretchY = 0.88 + Math.random() * 0.24;
        for (let i = 0; i < count; i++) {
          const u = Math.random();
          const v = Math.random();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const radial = 0.72 + Math.random() * 0.42;
          const projX = Math.sin(phi) * Math.cos(theta) * stretchX;
          const projY = Math.sin(phi) * Math.sin(theta) * stretchY;
          const depthZ = Math.abs(Math.cos(phi));
          const spd = baseSpeed * radial;
          particles.push({
            x: cx,
            y: cy,
            vx: projX * spd,
            vy: projY * spd,
            color: i % 5 === 0 ? palette[2] : palette[0],
            fadeColor: palette[1],
            coreColor: "#fffdf0",
            size: (1.7 + depthZ * 1.45) * Math.max(0.8, Math.min(1.25, scale)),
            alpha: 1,
            decay: 0.0044 + Math.random() * 0.0032,
            gravity: 0.026 + Math.random() * 0.008,
            drag: 0.974 + Math.random() * 0.005,
            wind: breeze,
            twinkle: i % 3 === 0,
            twinklePhase: Math.random() * Math.PI * 2,
            crackle: scale > 0.9 && i % 6 === 0,
            trail: [],
            maxTrail: Math.round((isCard ? 11 : 15) * Math.max(0.75, Math.min(1.2, scale))),
          });
        }
        // 紧致撞色花蕊
        const pistil = Math.round(16 * Math.max(0.7, Math.min(1.2, scale)));
        for (let i = 0; i < pistil; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = baseSpeed * (0.22 + Math.random() * 0.26);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            color: palette[1],
            coreColor: "#ffffff",
            size: 2.1,
            alpha: 1,
            decay: 0.0068 + Math.random() * 0.003,
            gravity: 0.02,
            drag: 0.968,
            wind: breeze,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            trail: [],
            maxTrail: 8,
          });
        }
      } else if (species === 1) {
        // 2. 超长锦冠垂柳（长弧线流金/彩丝优雅垂落，层次极有重量感）
        const willowScale = Math.max(scale, 1.05);
        const count = Math.round((isCard ? 44 : 68) * Math.min(1.3, willowScale));
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.28;
          const spd = baseSpeed * (0.42 + Math.random() * 0.85);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 0.7,
            color: i % 3 === 0 ? "#f59e0b" : palette[i % 2],
            fadeColor: "#fbbf24",
            coreColor: "#fffbeb",
            size: (2.0 + Math.random() * 1.1) * Math.min(1.25, willowScale),
            alpha: 1,
            decay: 0.0034 + Math.random() * 0.0022,
            gravity: 0.048 + Math.random() * 0.014,
            drag: 0.974,
            wind: breeze * 1.4,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            crackle: i % 7 === 0,
            trail: [],
            maxTrail: isCard ? 19 : 24,
          });
        }
      } else if (species === 2) {
        // 3. 斜向土星光环烟花（中心球体 + 3D 倾斜椭圆光环，形态极具辨识度）
        const tilt = (Math.random() - 0.5) * 1.1; // 随机倾角
        const cosT = Math.cos(tilt);
        const sinT = Math.sin(tilt);
        const ringCount = isCard ? 36 : 52;
        for (let i = 0; i < ringCount; i++) {
          const ang = (Math.PI * 2 * i) / ringCount + (Math.random() - 0.5) * 0.06;
          const rx = Math.cos(ang) * baseSpeed * 1.15;
          const ry = Math.sin(ang) * baseSpeed * 0.34; // 扁椭圆光环
          const vx = rx * cosT - ry * sinT;
          const vy = rx * sinT + ry * cosT;
          particles.push({
            x: cx,
            y: cy,
            vx,
            vy,
            color: i % 4 === 0 ? palette[2] : palette[0],
            coreColor: "#ffffff",
            size: 2.5 * Math.max(0.85, Math.min(1.2, scale)),
            alpha: 1,
            decay: 0.0046 + Math.random() * 0.0022,
            gravity: 0.022,
            drag: 0.977,
            wind: breeze,
            twinkle: i % 2 === 0,
            twinklePhase: Math.random() * Math.PI * 2,
            trail: [],
            maxTrail: 12,
          });
        }
        // 土星中央亮球
        const coreCount = isCard ? 22 : 34;
        for (let i = 0; i < coreCount; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = baseSpeed * (0.25 + Math.random() * 0.32);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            color: palette[1],
            coreColor: "#fffbeb",
            size: 2.3,
            alpha: 1,
            decay: 0.0054 + Math.random() * 0.0025,
            gravity: 0.024,
            drag: 0.973,
            wind: breeze,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            trail: [],
            maxTrail: 9,
          });
        }
      } else if (species === 3) {
        // 4. 千轮子母烟花（Crossette）：先射出 7~10 颗粗亮母星，飞到外圈后再各自二次炸开成独立彩花簇！
        const arms = (isCard ? 7 : 9) + Math.floor(Math.random() * 3);
        const rot = Math.random() * Math.PI * 2;
        for (let i = 0; i < arms; i++) {
          const ang = rot + (Math.PI * 2 * i) / arms + (Math.random() - 0.5) * 0.25;
          const spd = baseSpeed * (0.72 + Math.random() * 0.38);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            color: palette[0],
            coreColor: "#ffffff",
            size: 3.4,
            alpha: 1,
            decay: 0.011,
            gravity: 0.032,
            drag: 0.976,
            wind: breeze,
            twinkle: false,
            twinklePhase: 0,
            splitPalette: palette,
            trail: [],
            maxTrail: 14,
          });
        }
      } else if (species === 4) {
        // 5. 椰树大彗星（Palm Tree）：8~13 条粗壮炽热弧形枝干，飞行中沿途持续洒出金色碎火星！
        const fronds = (isCard ? 8 : 11) + Math.floor(Math.random() * 4);
        const rot = Math.random() * Math.PI * 2;
        for (let i = 0; i < fronds; i++) {
          const ang = rot + (Math.PI * 2 * i) / fronds + (Math.random() - 0.5) * 0.28;
          const spd = baseSpeed * (0.78 + Math.random() * 0.45);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 0.45,
            color: i % 2 === 0 ? palette[0] : palette[2],
            coreColor: "#fffbeb",
            size: 3.6 * Math.max(0.85, Math.min(1.2, scale)),
            alpha: 1,
            decay: 0.0052 + Math.random() * 0.0022,
            gravity: 0.056,
            drag: 0.974,
            wind: breeze,
            twinkle: false,
            twinklePhase: 0,
            shedEmbers: true,
            shedTick: 0,
            crackle: true,
            trail: [],
            maxTrail: 20,
          });
        }
      } else if (species === 5) {
        // 6. 浪漫节日彩心烟花（Heart）：略带随机倾斜与自然抖动，避免死板贴图感
        const count = isCard ? 36 : 48;
        const heartScale = (baseSpeed * 0.068);
        const tilt = (Math.random() - 0.5) * 0.35;
        const cosT = Math.cos(tilt);
        const sinT = Math.sin(tilt);
        for (let i = 0; i < count; i++) {
          const t = (Math.PI * 2 * i) / count;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
          const jitter = 0.92 + Math.random() * 0.16;
          const vx = (hx * cosT - hy * sinT) * heartScale * jitter;
          const vy = (hx * sinT + hy * cosT) * heartScale * jitter;
          particles.push({
            x: cx,
            y: cy,
            vx,
            vy,
            color: i % 3 === 0 ? "#fb7185" : i % 3 === 1 ? "#e11d48" : "#f59e0b",
            coreColor: "#fff1f2",
            size: 2.6 * Math.max(0.85, Math.min(1.2, scale)),
            alpha: 1,
            decay: 0.0046 + Math.random() * 0.0022,
            gravity: 0.02,
            drag: 0.977,
            wind: breeze,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            trail: [],
            maxTrail: 12,
          });
        }
      } else {
        // 7. 不规则七彩簇菊花（分簇爆裂 + 彩虹色散，自然错落）
        const clusters = 5 + Math.floor(Math.random() * 4);
        const perCluster = isCard ? 7 : 10;
        const baseRot = Math.random() * Math.PI * 2;
        for (let c = 0; c < clusters; c++) {
          const centerAng = baseRot + (Math.PI * 2 * c) / clusters + (Math.random() - 0.5) * 0.3;
          const clusterSpeed = baseSpeed * (0.65 + Math.random() * 0.55);
          const clusterColor = RAINBOW_SPECTRUM[(c + Math.floor(Math.random() * 3)) % RAINBOW_SPECTRUM.length];
          for (let j = 0; j < perCluster; j++) {
            const ang = centerAng + (Math.random() - 0.5) * 0.42;
            const spd = clusterSpeed * (0.72 + Math.random() * 0.42);
            particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              color: j % 4 === 0 ? "#facc15" : clusterColor,
              coreColor: "#ffffff",
              size: (2.0 + Math.random() * 1.1) * Math.max(0.8, Math.min(1.2, scale)),
              alpha: 1,
              decay: 0.0045 + Math.random() * 0.003,
              gravity: 0.028 + Math.random() * 0.008,
              drag: 0.975,
              wind: breeze,
              twinkle: j % 2 === 0,
              twinklePhase: Math.random() * Math.PI * 2,
              crackle: j === 0 && scale > 0.85,
              trail: [],
              maxTrail: isCard ? 13 : 17,
            });
          }
        }
      }
    };

    const launchRocket = (
      zone?: "left" | "right" | "center",
      tier?: "small" | "medium" | "giant",
      forcedSpecies?: number
    ) => {
      if (width <= 0 || height <= 0) return;
      const isCard = mode === "card";
      const palette = pickPalette();
      const scale = pickRealisticScale(mode, tier);

      let x = width * (0.12 + Math.random() * 0.76);
      if (zone === "left") x = width * (0.08 + Math.random() * 0.26);
      else if (zone === "right") x = width * (0.66 + Math.random() * 0.26);
      else if (zone === "center") x = width * (0.32 + Math.random() * 0.36);

      // 小花放低一些、巨花放高一些，构图有高低远近景深感
      const minY = scale > 1.25 ? 0.1 : scale < 0.75 ? 0.26 : 0.16;
      const spanY = isCard ? 0.26 : 0.3;
      const targetY = height * (minY + Math.random() * spanY);

      const startY = isCard ? height * 0.9 : height + 10;
      const distY = Math.max(70, startY - targetY);
      const launchVy = -Math.sqrt(2 * 0.105 * distY) * (0.96 + Math.random() * 0.1);

      rockets.push({
        x,
        y: startY,
        vx: (Math.random() - 0.5) * (isCard ? 1.1 : 1.8),
        vy: launchVy,
        targetY,
        color: palette[0],
        palette,
        scale,
        species: forcedSpecies ?? Math.floor(Math.random() * 7),
        trail: [],
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);
    window.addEventListener("resize", resize);

    if (prefersReducedMotion) {
      spawnBurst(width * 0.22, height * 0.24, FIREWORK_PALETTES[0], 1.25, 0);
      spawnBurst(width * 0.78, height * 0.3, FIREWORK_PALETTES[1], 0.75, 2);
      for (let step = 0; step < 18; step++) {
        for (const p of particles) {
          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > p.maxTrail) p.trail.shift();
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= p.drag;
          p.vy = p.vy * p.drag + p.gravity;
        }
      }
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (p.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(p.trail[0].x, p.trail[0].y);
          for (let j = 1; j < p.trail.length; j++) ctx.lineTo(p.trail[j].x, p.trail[j].y);
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = p.size;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      return () => {
        ro?.disconnect();
        window.removeEventListener("resize", resize);
      };
    }

    // 错落有致的开场编排：一朵巨型垂柳 + 一朵斜土星中花 + 一朵小巧千轮点缀
    if (mode === "card") {
      spawnBurst(width * 0.22, height * 0.22, FIREWORK_PALETTES[0], pickRealisticScale("card", "giant"), 1);
      window.setTimeout(() => {
        if (!destroyed) {
          spawnBurst(width * 0.8, height * 0.28, FIREWORK_PALETTES[1], pickRealisticScale("card", "medium"), 2);
        }
      }, 320);
      window.setTimeout(() => {
        if (!destroyed) {
          spawnBurst(width * 0.52, height * 0.18, FIREWORK_PALETTES[6], pickRealisticScale("card", "small"), 3);
        }
      }, 680);
      window.setTimeout(() => {
        if (!destroyed) launchRocket("right", "giant", 0);
      }, 1150);
    } else {
      spawnBurst(width * 0.2, height * 0.22, FIREWORK_PALETTES[0], pickRealisticScale("fullscreen", "giant"), 1);
      spawnBurst(width * 0.82, height * 0.28, FIREWORK_PALETTES[1], pickRealisticScale("fullscreen", "small"), 3);
      window.setTimeout(() => {
        if (!destroyed) {
          spawnBurst(width * 0.52, height * 0.17, FIREWORK_PALETTES[4], pickRealisticScale("fullscreen", "giant"), 4);
        }
      }, 360);
      window.setTimeout(() => {
        if (!destroyed) {
          spawnBurst(width * 0.3, height * 0.35, FIREWORK_PALETTES[2], pickRealisticScale("fullscreen", "medium"), 2);
          spawnBurst(width * 0.72, height * 0.24, FIREWORK_PALETTES[5], pickRealisticScale("fullscreen", "medium"), 5);
        }
      }, 820);
      launchRocket("left", "medium");
      launchRocket("right", "giant");
    }

    let lastFrameTime = performance.now();
    let nextSpawnAt = lastFrameTime + (mode === "card" ? 1300 : 850);
    let salvoIdx = 0;
    let elapsedTicks = 0;

    const loop = (now: number) => {
      if (destroyed) return;
      rafId = window.requestAnimationFrame(loop);

      const dt = Math.max(0.25, Math.min(2.2, (now - lastFrameTime) / 16.6667));
      lastFrameTime = now;
      elapsedTicks += dt;

      const maxParticles = mode === "card" ? 760 : 1300;
      if (now >= nextSpawnAt && particles.length < maxParticles) {
        // 不规则自然节奏，告别节拍器式的整齐发射
        const baseGap = mode === "card" ? 950 + Math.random() * 900 : 580 + Math.random() * 680;
        nextSpawnAt = now + baseGap;

        const zones: Array<"left" | "right" | "center"> = ["left", "right", "center"];
        const mainZone = zones[salvoIdx % 3];
        launchRocket(mainZone);
        salvoIdx += 1;

        // 偶尔一大一小高低搭配齐发，更有真实烟花晚会的层次感
        if (salvoIdx % 2 === 0) {
          const altZone = zones[(salvoIdx + 1) % 3];
          launchRocket(altZone, Math.random() > 0.45 ? "small" : "giant");
        }
        if (mode === "fullscreen" && salvoIdx % 4 === 0) {
          launchRocket("center", "small");
        }
      }

      ctx.clearRect(0, 0, width, height);

      // 1. 礼花弹拖尾升空
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 16) r.trail.shift();
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.vy += 0.105 * dt;

        if (r.trail.length > 1) {
          for (let j = 1; j < r.trail.length; j++) {
            const frac = j / r.trail.length;
            ctx.beginPath();
            ctx.moveTo(r.trail[j - 1].x, r.trail[j - 1].y);
            ctx.lineTo(r.trail[j].x, r.trail[j].y);
            ctx.strokeStyle = r.color;
            ctx.globalAlpha = frac * 0.78;
            ctx.lineWidth = (1.2 + frac * 2.4) * Math.max(0.75, Math.min(1.25, r.scale));
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }

        ctx.globalAlpha = 0.4;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 5.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = "#fffbeb";
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -0.4) {
          spawnBurst(r.x, r.y, r.palette, r.scale, r.species);
          rockets.splice(i, 1);
        }
      }

      // 2. 爆裂瞬间慢散光晕
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.radius += (f.maxRadius - f.radius) * Math.min(1, 0.11 * dt);
        f.alpha *= Math.pow(0.92, dt);
        if (f.alpha <= 0.025) {
          flashes.splice(i, 1);
          continue;
        }
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius);
        grad.addColorStop(0, `${f.color}52`);
        grad.addColorStop(0.5, `${f.color}1e`);
        grad.addColorStop(1, `${f.color}00`);
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 0.88, 0, Math.PI * 2);
        ctx.strokeStyle = f.color;
        ctx.globalAlpha = f.alpha * 0.42;
        ctx.lineWidth = f.ringWidth;
        ctx.stroke();
      }

      // 3. 多形态真实烟花粒子（支持微风漂移、化学变色、沿途洒金、二次裂变）
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > p.maxTrail) p.trail.shift();

        const dragFactor = Math.pow(p.drag, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx = p.vx * dragFactor + p.wind * dt;
        p.vy = p.vy * dragFactor + p.gravity * dt;
        p.alpha -= p.decay * dt;

        // Palm 椰树大彗星沿途洒出金色微火星
        if (p.shedEmbers && p.alpha > 0.32 && particles.length < maxParticles) {
          p.shedTick = (p.shedTick ?? 0) + dt;
          if (p.shedTick >= 2.2) {
            p.shedTick = 0;
            particles.push({
              x: p.x,
              y: p.y,
              vx: (Math.random() - 0.5) * 0.65,
              vy: (Math.random() - 0.5) * 0.65 + 0.2,
              color: "#f59e0b",
              coreColor: "#fffbeb",
              size: 1.2 + Math.random() * 0.7,
              alpha: 0.85,
              decay: 0.022 + Math.random() * 0.014,
              gravity: 0.03,
              drag: 0.94,
              wind: p.wind,
              twinkle: true,
              twinklePhase: Math.random() * Math.PI * 2,
              trail: [],
              maxTrail: 3,
            });
          }
        }

        // Crossette 千轮母弹在空中裂变为独立彩花簇
        if (p.splitPalette && !p.splitDone && p.alpha < 0.58) {
          p.splitDone = true;
          spawnCrossetteSubBurst(p.x, p.y, p.splitPalette);
          particles.splice(i, 1);
          continue;
        }

        // 尾端二次噼啪星簇
        if (p.crackle && !p.crackleDone && p.alpha < 0.42) {
          p.crackleDone = true;
          spawnCrackle(p.x, p.y, p.color);
        }

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

        const activeColor = p.fadeColor && p.alpha < 0.46 ? p.fadeColor : p.color;
        const flicker = p.twinkle
          ? 0.62 + 0.38 * Math.sin(elapsedTicks * 0.22 + p.twinklePhase)
          : 1;
        const drawAlpha = Math.max(0, Math.min(1, p.alpha * flicker));

        if (p.trail.length > 2) {
          for (let j = 1; j < p.trail.length; j++) {
            const frac = j / p.trail.length;
            const prev = p.trail[j - 1];
            const cur = p.trail[j];

            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
            ctx.strokeStyle = activeColor;
            ctx.globalAlpha = drawAlpha * frac * 0.24;
            ctx.lineWidth = Math.max(1.5, p.size * frac * 2.05);
            ctx.lineCap = "round";
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
            ctx.strokeStyle = activeColor;
            ctx.globalAlpha = drawAlpha * frac * 0.85;
            ctx.lineWidth = Math.max(0.85, p.size * frac * 0.95);
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }

        ctx.globalAlpha = drawAlpha * 0.34;
        ctx.fillStyle = activeColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 2.35, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = drawAlpha;
        ctx.fillStyle = activeColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();

        if (p.alpha > 0.22) {
          ctx.globalAlpha = drawAlpha * 0.92;
          ctx.fillStyle = p.coreColor;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.75, p.size * 0.46), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      destroyed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block h-full w-full ${className}`}
    />
  );
}
