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
  coreColor: string;
  size: number;
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  twinkle: boolean;
  twinklePhase: number;
  crackle?: boolean;
  crackleDone?: boolean;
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

// 高饱和宝石系多层烟花配色：在浅色庆祝画布上鲜明通透、层次分明
const FIREWORK_PALETTES: [string, string, string][] = [
  ["#e11d48", "#ff6b35", "#fbbf24"], // 绯红 + 炽橙 + 璀璨金
  ["#7c3aed", "#ec4899", "#38bdf8"], // 皇家紫 + 霓虹粉 + 晴空蓝
  ["#0284c7", "#10b981", "#f59e0b"], // 深海蓝 + 祖母绿 + 琥珀金
  ["#db2777", "#9333ea", "#facc15"], // 玫红 + 炫紫 + 明黄
  ["#ea580c", "#e11d48", "#06b6d4"], // 烈焰橙 + 宝石红 + 青碧
  ["#4f46e5", "#d946ef", "#14b8a6"], // 靛蓝 + 魅紫 + 翡翠青
  ["#dc2626", "#f59e0b", "#22c55e"], // 中国红 + 流金 + 嫩翠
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

    // 缓慢闪烁的二次噼啪小星簇，在主花瓣尾端缓缓绽放并停留
    const spawnCrackle = (x: number, y: number, color: string) => {
      const subCount = 5 + Math.floor(Math.random() * 4);
      for (let i = 0; i < subCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.65 + Math.random() * 1.45;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: i % 2 === 0 ? color : "#f59e0b",
          coreColor: "#fffbeb",
          size: 1.5 + Math.random() * 0.9,
          alpha: 0.96,
          decay: 0.011 + Math.random() * 0.008,
          gravity: 0.024,
          drag: 0.956,
          twinkle: true,
          twinklePhase: Math.random() * Math.PI * 2,
          trail: [],
          maxTrail: 6,
        });
      }
    };

    const spawnBurst = (cx: number, cy: number, palette: [string, string, string], scale = 1) => {
      const pattern = Math.floor(Math.random() * 4);
      const isCard = mode === "card";
      const dimFactor = Math.max(0.78, Math.min(1.45, Math.min(width, height) / (isCard ? 460 : 680)));
      // 略柔的初速配合更高的空气滑行 drag（0.976），让烟花绽放范围更大、舒展更从容、留空时间达 2.8~3.8 秒
      const baseSpeed = (isCard ? 4.3 : 6.4) * scale * dimFactor;

      flashes.push({
        x: cx,
        y: cy,
        radius: 8,
        maxRadius: (isCard ? 102 : 160) * scale * dimFactor,
        color: palette[0],
        alpha: 0.62,
        ringWidth: isCard ? 2.5 : 3.5,
      });

      if (pattern === 0) {
        // 1. 3D 球形大牡丹 + 撞色花心 + 尾端慢闪噼啪星簇
        const outerCount = isCard ? 58 : 88;
        for (let i = 0; i < outerCount; i++) {
          const theta = (Math.PI * 2 * i) / outerCount + (Math.random() - 0.5) * 0.12;
          const depth = 0.55 + 0.45 * Math.sqrt(Math.random());
          const speed = baseSpeed * depth * (0.86 + Math.random() * 0.34);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed,
            color: i % 4 === 0 ? palette[2] : i % 2 === 0 ? palette[0] : palette[1],
            coreColor: "#fffdf0",
            size: (isCard ? 2.6 : 3.2) * (0.75 + depth * 0.4),
            alpha: 1,
            decay: 0.0046 + Math.random() * 0.0028,
            gravity: 0.028,
            drag: 0.976,
            twinkle: i % 3 === 0,
            twinklePhase: Math.random() * Math.PI * 2,
            crackle: i % 5 === 0,
            trail: [],
            maxTrail: isCard ? 14 : 18,
          });
        }
        const innerCount = isCard ? 24 : 36;
        for (let i = 0; i < innerCount; i++) {
          const theta = (Math.PI * 2 * i) / innerCount + 0.1;
          const speed = baseSpeed * (0.36 + Math.random() * 0.22);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed,
            color: palette[2],
            coreColor: "#ffffff",
            size: isCard ? 2.4 : 2.9,
            alpha: 1,
            decay: 0.0062 + Math.random() * 0.003,
            gravity: 0.022,
            drag: 0.972,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            trail: [],
            maxTrail: 10,
          });
        }
      } else if (pattern === 1) {
        // 2. 超大锦冠垂柳流金烟花（漫长舒展、如瀑布般缓缓飘落）
        const count = isCard ? 54 : 82;
        for (let i = 0; i < count; i++) {
          const theta = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
          const speed = baseSpeed * (0.52 + Math.random() * 0.72);
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(theta) * speed,
            vy: Math.sin(theta) * speed - 0.65,
            color: i % 3 === 0 ? "#f59e0b" : palette[i % 2],
            coreColor: "#fffbeb",
            size: (isCard ? 2.5 : 3.1) + Math.random() * 0.8,
            alpha: 1,
            decay: 0.0038 + Math.random() * 0.0024,
            gravity: 0.044,
            drag: 0.974,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            crackle: i % 6 === 0,
            trail: [],
            maxTrail: isCard ? 18 : 22,
          });
        }
      } else if (pattern === 2) {
        // 3. 三层彩虹同心花环（舒展定格感强）
        const rings = [
          { count: isCard ? 34 : 48, speedMul: 1.06, color: palette[0], size: isCard ? 2.9 : 3.5 },
          { count: isCard ? 24 : 34, speedMul: 0.72, color: palette[1], size: isCard ? 2.5 : 3.0 },
          { count: isCard ? 16 : 24, speedMul: 0.42, color: palette[2], size: isCard ? 2.2 : 2.7 },
        ];
        rings.forEach((ring, rIdx) => {
          for (let i = 0; i < ring.count; i++) {
            const theta = (Math.PI * 2 * i) / ring.count + rIdx * 0.25;
            const speed = baseSpeed * ring.speedMul * (0.94 + Math.random() * 0.12);
            particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(theta) * speed,
              vy: Math.sin(theta) * speed,
              color: ring.color,
              coreColor: "#ffffff",
              size: ring.size,
              alpha: 1,
              decay: 0.0048 + Math.random() * 0.0024,
              gravity: 0.024,
              drag: 0.977,
              twinkle: rIdx !== 0,
              twinklePhase: Math.random() * Math.PI * 2,
              crackle: rIdx === 0 && i % 6 === 0,
              trail: [],
              maxTrail: isCard ? 13 : 16,
            });
          }
        });
      } else {
        // 4. 七彩大彗星星花（五角/六角彩虹星瓣缓缓绽放）
        const points = Math.random() > 0.45 ? 5 : 6;
        const count = isCard ? 60 : 90;
        const rotOffset = Math.random() * Math.PI;
        for (let i = 0; i < count; i++) {
          const theta = (Math.PI * 2 * i) / count;
          const starFactor = 0.56 + 0.54 * Math.cos(points * theta);
          const speed = baseSpeed * starFactor * (0.9 + Math.random() * 0.2);
          const finalAngle = theta + rotOffset;
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(finalAngle) * speed,
            vy: Math.sin(finalAngle) * speed,
            color: RAINBOW_SPECTRUM[i % RAINBOW_SPECTRUM.length],
            coreColor: "#ffffff",
            size: (isCard ? 2.7 : 3.3) + Math.random() * 0.8,
            alpha: 1,
            decay: 0.0046 + Math.random() * 0.0026,
            gravity: 0.025,
            drag: 0.976,
            twinkle: true,
            twinklePhase: Math.random() * Math.PI * 2,
            crackle: i % 7 === 0,
            trail: [],
            maxTrail: isCard ? 14 : 18,
          });
        }
      }
    };

    const launchRocket = (zone?: "left" | "right" | "center") => {
      if (width <= 0 || height <= 0) return;
      const isCard = mode === "card";
      const palette = pickPalette();

      let x = width * (0.14 + Math.random() * 0.72);
      if (zone === "left") x = width * (0.1 + Math.random() * 0.22);
      else if (zone === "right") x = width * (0.68 + Math.random() * 0.22);
      else if (zone === "center") x = width * (0.34 + Math.random() * 0.32);

      const targetY = isCard
        ? height * (0.14 + Math.random() * 0.34)
        : height * (0.1 + Math.random() * 0.36);

      const startY = isCard ? height * 0.88 : height + 10;
      const distY = Math.max(80, startY - targetY);
      // 柔和的重力系数 0.11 让礼花弹优雅拖尾升空，清晰可见上升轨迹
      const launchVy = -Math.sqrt(2 * 0.11 * distY) * (0.96 + Math.random() * 0.1);

      rockets.push({
        x,
        y: startY,
        vx: (Math.random() - 0.5) * (isCard ? 1.0 : 1.6),
        vy: launchVy,
        targetY,
        color: palette[0],
        palette,
        scale: isCard ? 1.0 + Math.random() * 0.28 : 1.1 + Math.random() * 0.35,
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
      spawnBurst(width * 0.2, height * 0.24, FIREWORK_PALETTES[0], 1);
      spawnBurst(width * 0.8, height * 0.24, FIREWORK_PALETTES[1], 1);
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

    // 震撼开场齐放礼花
    if (mode === "card") {
      spawnBurst(width * 0.18, height * 0.22, FIREWORK_PALETTES[0], 1.12);
      spawnBurst(width * 0.82, height * 0.22, FIREWORK_PALETTES[1], 1.12);
      window.setTimeout(() => {
        if (!destroyed) spawnBurst(width * 0.5, height * 0.16, FIREWORK_PALETTES[6], 1.18);
      }, 360);
      window.setTimeout(() => {
        if (!destroyed) {
          launchRocket("left");
          launchRocket("right");
        }
      }, 1050);
    } else {
      spawnBurst(width * 0.18, height * 0.24, FIREWORK_PALETTES[0], 1.25);
      spawnBurst(width * 0.82, height * 0.22, FIREWORK_PALETTES[1], 1.25);
      window.setTimeout(() => {
        if (!destroyed) spawnBurst(width * 0.5, height * 0.18, FIREWORK_PALETTES[6], 1.35);
      }, 340);
      window.setTimeout(() => {
        if (!destroyed) {
          spawnBurst(width * 0.28, height * 0.36, FIREWORK_PALETTES[2], 1.15);
          spawnBurst(width * 0.72, height * 0.36, FIREWORK_PALETTES[3], 1.15);
        }
      }, 780);
      launchRocket("left");
      launchRocket("right");
    }

    let lastFrameTime = performance.now();
    let lastSpawn = lastFrameTime;
    let salvoIdx = 0;
    let elapsedTicks = 0;

    const loop = (now: number) => {
      if (destroyed) return;
      rafId = window.requestAnimationFrame(loop);

      // 按 60fps 基准归一化帧间隔 dt，彻底解决 iPad Pro / iPhone Pro / MacBook Pro 120Hz 屏幕上动画快一倍的问题
      const dt = Math.max(0.25, Math.min(2.2, (now - lastFrameTime) / 16.6667));
      lastFrameTime = now;
      elapsedTicks += dt;

      const interval = mode === "card" ? 1280 : 860;
      const maxParticles = mode === "card" ? 680 : 1150;
      if (now - lastSpawn >= interval && particles.length < maxParticles) {
        lastSpawn = now;
        const zones: Array<"left" | "right" | "center"> = ["left", "right", "center"];
        launchRocket(zones[salvoIdx % 3]);
        salvoIdx += 1;
        if (salvoIdx % 2 === 0) {
          launchRocket(zones[(salvoIdx + 1) % 3]);
        }
        if (mode === "fullscreen" && salvoIdx % 5 === 0) {
          launchRocket("center");
        }
      }

      ctx.clearRect(0, 0, width, height);

      // 1. 礼花弹优雅拖尾升空
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 16) r.trail.shift();
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.vy += 0.11 * dt;

        if (r.trail.length > 1) {
          for (let j = 1; j < r.trail.length; j++) {
            const frac = j / r.trail.length;
            ctx.beginPath();
            ctx.moveTo(r.trail[j - 1].x, r.trail[j - 1].y);
            ctx.lineTo(r.trail[j].x, r.trail[j].y);
            ctx.strokeStyle = r.color;
            ctx.globalAlpha = frac * 0.78;
            ctx.lineWidth = 1.4 + frac * 2.8;
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }

        ctx.globalAlpha = 0.4;
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.fillStyle = "#fffbeb";
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -0.45) {
          spawnBurst(r.x, r.y, r.palette, r.scale);
          rockets.splice(i, 1);
        }
      }

      // 2. 爆裂瞬间慢散光晕与冲击波环
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.radius += (f.maxRadius - f.radius) * Math.min(1, 0.11 * dt);
        f.alpha *= Math.pow(0.92, dt);
        if (f.alpha <= 0.025) {
          flashes.splice(i, 1);
          continue;
        }
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius);
        grad.addColorStop(0, `${f.color}55`);
        grad.addColorStop(0.5, `${f.color}22`);
        grad.addColorStop(1, `${f.color}00`);
        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 0.88, 0, Math.PI * 2);
        ctx.strokeStyle = f.color;
        ctx.globalAlpha = f.alpha * 0.48;
        ctx.lineWidth = f.ringWidth;
        ctx.stroke();
      }

      // 3. 多层舒展慢落烟花粒子
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > p.maxTrail) p.trail.shift();

        const dragFactor = Math.pow(p.drag, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= dragFactor;
        p.vy = p.vy * dragFactor + p.gravity * dt;
        p.alpha -= p.decay * dt;

        if (p.crackle && !p.crackleDone && p.alpha < 0.44) {
          p.crackleDone = true;
          spawnCrackle(p.x, p.y, p.color);
        }

        if (p.alpha <= 0.02) {
          particles.splice(i, 1);
          continue;
        }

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
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = drawAlpha * frac * 0.25;
            ctx.lineWidth = Math.max(1.6, p.size * frac * 2.1);
            ctx.lineCap = "round";
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(cur.x, cur.y);
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = drawAlpha * frac * 0.86;
            ctx.lineWidth = Math.max(0.9, p.size * frac * 0.96);
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }

        ctx.globalAlpha = drawAlpha * 0.34;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = drawAlpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();

        if (p.alpha > 0.22) {
          ctx.globalAlpha = drawAlpha * 0.92;
          ctx.fillStyle = p.coreColor;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.8, p.size * 0.48), 0, Math.PI * 2);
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
