import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!(k in process.env)) process.env[k] = v;
  }
}

function extractJson(raw) {
  const cleaned = String(raw || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  return JSON.parse(first !== -1 && last > first ? cleaned.slice(first, last + 1) : cleaned);
}

function isBrokenTitle(title, paragraphs) {
  const t = String(title || "").trim();
  if (!t) return true;
  if (/\((?:Middle|High|高中真题|初中真题)\s*#\d+\)/i.test(t)) return true;
  if (/\.{3}\s*(\(|$)/.test(t)) return true;

  const firstPara = Array.isArray(paragraphs) && paragraphs[0]?.text ? String(paragraphs[0].text).trim() : "";
  if (firstPara) {
    const cleanTitle = t.replace(/[^a-zA-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    const cleanPara = firstPara.replace(/[^a-zA-Z0-9\s]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    const titleWords = cleanTitle.split(" ").filter(Boolean);
    const paraPrefix = cleanPara.split(" ").filter(Boolean).slice(0, Math.min(6, titleWords.length)).join(" ");
    if (titleWords.length >= 5 && paraPrefix && cleanTitle.startsWith(paraPrefix)) {
      return true;
    }
  }
  return false;
}

async function generateTitlesBatch(batch) {
  const baseUrl = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY || "";
  const model = process.env.AI_MODEL || "";
  if (!baseUrl || !apiKey || !model) {
    throw new Error("请在 .env.local 中配置 AI_BASE_URL、AI_API_KEY、AI_MODEL");
  }

  const isDoubaoSeed = baseUrl.includes("volces.com") && model.toLowerCase().includes("doubao-seed");
  const payload = batch.map((p) => {
    const paras = Array.isArray(p.paragraphs) ? p.paragraphs : [];
    const excerpt = paras.map((x) => String(x?.text || "")).join(" ").slice(0, 520);
    return { id: p.id, stage: p.stage, excerpt };
  });

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      ...(isDoubaoSeed ? { thinking: { type: "disabled" } } : {}),
      messages: [
        {
          role: "system",
          content:
            'You are an English editor for Chinese middle/high school reading passages. For each passage excerpt, generate a concise, accurate, natural English title (3-8 words, Title Case, NO ellipsis "...", NO "#123", NO stage tags, and do NOT just copy the first sentence) plus its natural Chinese title. Return ONLY valid JSON: {"items":[{"id":"...","title":"...","title_zh":"..."}]}',
        },
        {
          role: "user",
          content: JSON.stringify({ passages: payload }),
        },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API ${res.status}: ${errText.slice(0, 120)}`);
  }

  const data = await res.json();
  const parsed = extractJson(data.choices?.[0]?.message?.content || "");
  if (!Array.isArray(parsed.items)) {
    throw new Error("返回 JSON 缺少 items 数组");
  }
  return parsed.items;
}

async function runPool(items, concurrency, workerFn) {
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const currentIdx = idx++;
      await workerFn(items[currentIdx], currentIdx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("请在 .env.local 中配置 NEXT_PUBLIC_SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY");
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const stages = ["zhongkao", "gaokao"];
  const { data: rows, error } = await supabase
    .from("reading_passages")
    .select("id, stage, title, title_zh, paragraphs")
    .in("stage", stages)
    .order("created_at", { ascending: true })
    .range(0, 2000);

  if (error) {
    throw new Error(`查询 reading_passages 失败: ${error.message}`);
  }

  const broken = (rows || []).filter((r) => isBrokenTitle(r.title, r.paragraphs));
  console.log(`初高中阅读篇目共 ${rows?.length || 0} 篇，检测到异常标题 ${broken.length} 篇。`);
  if (broken.length === 0) {
    console.log("✅ 无需修复！");
    return;
  }

  const batchSize = 12;
  const batches = [];
  for (let i = 0; i < broken.length; i += batchSize) {
    batches.push(broken.slice(i, i + batchSize));
  }

  let updated = 0;
  await runPool(batches, 4, async (batch, bIdx) => {
    try {
      const results = await generateTitlesBatch(batch);
      const byId = new Map(results.map((it) => [String(it.id), it]));
      for (const row of batch) {
        const hit = byId.get(String(row.id));
        const newTitle = String(hit?.title || "").replace(/\s+/g, " ").trim();
        const newTitleZh = String(hit?.title_zh || "").replace(/\s+/g, " ").trim();
        if (!newTitle || newTitle.length < 3) continue;
        const updatePayload = newTitleZh ? { title: newTitle, title_zh: newTitleZh } : { title: newTitle };
        const { error: uErr } = await supabase
          .from("reading_passages")
          .update(updatePayload)
          .eq("id", row.id);
        if (!uErr) updated++;
      }
      console.log(`  [批次 ${bIdx + 1}/${batches.length}] 累计修复 ${updated}/${broken.length}`);
    } catch (e) {
      console.warn(`  [批次 ${bIdx + 1}/${batches.length}] 失败跳过:`, e.message);
    }
  });

  console.log(`\n🎉 初高中阅读理解标题修复完成：成功更新 ${updated} / ${broken.length} 篇！`);
}

main().catch((err) => {
  console.error("修复失败:", err.message || err);
  process.exit(1);
});
