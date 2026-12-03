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

async function translateBatch(texts, stage) {
  const baseUrl = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY || "";
  const model = process.env.AI_MODEL || "";
  if (!baseUrl || !apiKey || !model) {
    throw new Error("请在 .env.local 中配置 AI_BASE_URL、AI_API_KEY、AI_MODEL");
  }

  const isDoubaoSeed = baseUrl.includes("volces.com") && model.toLowerCase().includes("doubao-seed");
  const stageHint =
    stage === "xiaoxue"
      ? "面向小学1-6年级学生，译文通俗自然。"
      : stage === "zhongkao"
      ? "面向初中生，译文准确流畅。"
      : stage === "gaokao"
      ? "面向高中生，译文准确书面。"
      : "面向雅思学习者，译文地道精准。";

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      ...(isDoubaoSeed ? { thinking: { type: "disabled" } } : {}),
      messages: [
        {
          role: "system",
          content: `你是专业英汉双语翻译老师。${stageHint}请将 JSON 数组 texts 中的每项英文翻译为中文，严格保持长度和顺序一一对应，返回合法 JSON：{"translations": ["..."]}`,
        },
        {
          role: "user",
          content: JSON.stringify({ texts }),
        },
      ],
    }),
    signal: AbortSignal.timeout(70000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API ${res.status}: ${errText.slice(0, 120)}`);
  }
  const data = await res.json();
  const parsed = extractJson(data.choices?.[0]?.message?.content || "");
  if (!Array.isArray(parsed.translations)) {
    throw new Error("模型返回格式异常，缺少 translations 数组");
  }
  return texts.map((_, idx) => String(parsed.translations[idx] || "").trim());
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

async function backfillGrammar(supabase, stageFilter) {
  console.log("\n=== [1/3] 补全语法题中文翻译 (grammar_questions.sentence_zh) ===");
  let query = supabase
    .from("grammar_questions")
    .select("id, stage, sentence_parts, options, answer, sentence_zh")
    .order("id", { ascending: true })
    .range(0, 2000);
  if (stageFilter !== "all") query = query.eq("stage", stageFilter);

  const { data: rows, error } = await query;
  if (error) {
    throw new Error(
      `查询 grammar_questions 失败：${error.message}\n请确认已在 Supabase SQL Editor 执行 supabase/migrations/008_add_static_translations.sql！`
    );
  }

  const missing = (rows || []).filter((r) => !String(r.sentence_zh || "").trim());
  console.log(`语法题总计 ${rows?.length || 0} 条，待补全 ${missing.length} 条...`);
  if (missing.length === 0) return;

  const batchSize = 15;
  const batches = [];
  for (let i = 0; i < missing.length; i += batchSize) {
    batches.push(missing.slice(i, i + batchSize));
  }

  let updated = 0;
  await runPool(batches, 3, async (batch, bIdx) => {
    const sentences = batch.map((q) => {
      const parts = Array.isArray(q.sentence_parts) ? q.sentence_parts : [];
      const opts = Array.isArray(q.options) ? q.options : [];
      const rawAns = String(opts[q.answer] || "______");
      const ans = rawAns.replace(/^[A-Da-d][.、:：\s]\s*/, "").trim() || rawAns;
      const nonBlank = parts.filter((p) => p.role !== "blank" && p.role !== "zh");
      if (nonBlank.some((p) => /_{2,}/.test(p.text || ""))) {
        let replaced = false;
        return nonBlank
          .map((p) => String(p.text || ""))
          .join("")
          .replace(/_{2,}/g, () => {
            if (!replaced) {
              replaced = true;
              return ans;
            }
            return "";
          });
      }
      return parts.filter((p) => p.role !== "zh").map((p) => (p.role === "blank" ? ans : p.text || "")).join("");
    });
    try {
      const translations = await translateBatch(sentences, batch[0]?.stage || "zhongkao");
      for (let i = 0; i < batch.length; i++) {
        const zh = translations[i];
        if (!zh) continue;
        const { error: uErr } = await supabase
          .from("grammar_questions")
          .update({ sentence_zh: zh })
          .eq("id", batch[i].id);
        if (!uErr) updated++;
      }
      console.log(`  [语法 ${bIdx + 1}/${batches.length}] 已补全累计 ${updated}/${missing.length}`);
    } catch (e) {
      console.warn(`  [语法 ${bIdx + 1}/${batches.length}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 语法翻译补全完成：本次更新 ${updated} 条。`);
}

async function backfillReading(supabase, stageFilter) {
  console.log("\n=== [2/3] 补全阅读理解中文翻译 (reading_passages.title_zh & paragraphs[].zh) ===");
  let query = supabase
    .from("reading_passages")
    .select("id, stage, title, title_zh, paragraphs")
    .order("created_at", { ascending: true })
    .range(0, 1000);
  if (stageFilter !== "all") query = query.eq("stage", stageFilter);

  const { data: rows, error } = await query;
  if (error) {
    throw new Error(
      `查询 reading_passages 失败：${error.message}\n请确认已在 Supabase SQL Editor 执行 supabase/migrations/008_add_static_translations.sql！`
    );
  }

  const missing = (rows || []).filter((r) => {
    const paras = Array.isArray(r.paragraphs) ? r.paragraphs : [];
    const lackTitle = !String(r.title_zh || "").trim();
    const lackPara = paras.some((p) => !String(p.zh || "").trim());
    return lackTitle || lackPara;
  });

  console.log(`阅读篇目总计 ${rows?.length || 0} 篇，待补全 ${missing.length} 篇...`);
  if (missing.length === 0) return;

  let updated = 0;
  await runPool(missing, 3, async (p, idx) => {
    const paras = Array.isArray(p.paragraphs) ? p.paragraphs : [];
    const texts = [String(p.title || ""), ...paras.map((para) => String(para.text || ""))];
    try {
      const translations = await translateBatch(texts, p.stage || "zhongkao");
      const titleZh = translations[0] || p.title_zh || "";
      const nextParas = paras.map((para, pi) => ({
        ...para,
        zh: String(para.zh || "").trim() || translations[pi + 1] || "",
      }));
      const { error: uErr } = await supabase
        .from("reading_passages")
        .update({ title_zh: titleZh, paragraphs: nextParas })
        .eq("id", p.id);
      if (!uErr) {
        updated++;
        console.log(`  [阅读 ${idx + 1}/${missing.length}] 「${p.title}」已补全 (${updated}/${missing.length})`);
      }
    } catch (e) {
      console.warn(`  [阅读 ${idx + 1}/${missing.length}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 阅读翻译补全完成：本次更新 ${updated} 篇。`);
}

async function backfillListening(supabase, stageFilter) {
  console.log("\n=== [3/3] 检查并补全听力缺失译文 (listening_dialogues.lines[].zh) ===");
  let query = supabase
    .from("listening_dialogues")
    .select("id, stage, title, lines")
    .order("id", { ascending: true })
    .range(0, 1000);
  if (stageFilter !== "all") query = query.eq("stage", stageFilter);

  const { data: rows, error } = await query;
  if (error) {
    console.warn(`查询 listening_dialogues 失败：${error.message}`);
    return;
  }

  const missing = (rows || []).filter((r) => {
    const lines = Array.isArray(r.lines) ? r.lines : [];
    return lines.some((l) => !String(l.zh || "").trim());
  });

  console.log(`听力素材总计 ${rows?.length || 0} 组，缺少译文 ${missing.length} 组...`);
  if (missing.length === 0) return;

  let updated = 0;
  await runPool(missing, 3, async (item, idx) => {
    const lines = Array.isArray(item.lines) ? item.lines : [];
    const lackIdx = [];
    const texts = [];
    lines.forEach((l, li) => {
      if (!String(l.zh || "").trim()) {
        lackIdx.push(li);
        texts.push(String(l.text || ""));
      }
    });
    if (texts.length === 0) return;
    try {
      const translations = await translateBatch(texts, item.stage || "zhongkao");
      const nextLines = lines.map((l) => ({ ...l }));
      lackIdx.forEach((li, ti) => {
        if (translations[ti]) nextLines[li].zh = translations[ti];
      });
      const { error: uErr } = await supabase
        .from("listening_dialogues")
        .update({ lines: nextLines })
        .eq("id", item.id);
      if (!uErr) {
        updated++;
        console.log(`  [听力 ${idx + 1}/${missing.length}] 「${item.title}」已补全`);
      }
    } catch (e) {
      console.warn(`  [听力 ${idx + 1}/${missing.length}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 听力翻译补全完成：本次更新 ${updated} 组。`);
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("请在 .env.local 中配置 NEXT_PUBLIC_SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY");
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const stageFilter = (process.argv[2] || "all").toLowerCase();
  console.log(`🚀 开始为 Supabase 存量题库静态补全中文翻译（范围: ${stageFilter}）...`);
  await backfillGrammar(supabase, stageFilter);
  await backfillReading(supabase, stageFilter);
  await backfillListening(supabase, stageFilter);
  console.log("\n🎉 静态翻译补全完成！网页端查看已补全题库将实现 0 Token 秒开。");
}

main().catch((err) => {
  console.error("补全失败:", err.message || err);
  process.exit(1);
});
