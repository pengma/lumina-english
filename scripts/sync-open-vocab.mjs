#!/usr/bin/env node
/**
 * 从开源词库 (KyleBing/english-vocabulary) 同步初中、高中、雅思词库到 Supabase vocab_words
 */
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

function formatIpa(raw) {
  const s = String(raw || "").trim();
  if (!s) return "/.../";
  return s.startsWith("/") ? s : `/${s}/`;
}

function mapEntry(obj, stage) {
  const word = String(obj.word || "").trim();
  if (!word) return null;

  const translations = Array.isArray(obj.translations) ? obj.translations : [];
  const firstPos = translations[0]?.type ? String(translations[0].type).replace(/\.$/, "") + "." : "n.";
  const meaning = translations
    .slice(0, 2)
    .map((t) => String(t.translation || "").trim())
    .filter(Boolean)
    .join("；");

  if (!meaning) return null;

  const sentences = Array.isArray(obj.sentences) ? obj.sentences : [];
  const exampleEn = String(sentences[0]?.sentence || "").trim() || `We often use "${word}" in daily English.`;
  const exampleZh = String(sentences[0]?.translation || "").trim() || "";

  const phrases = Array.isArray(obj.phrases) ? obj.phrases : [];
  const collocation =
    phrases
      .slice(0, 2)
      .map((p) => String(p.phrase || "").trim())
      .filter(Boolean)
      .join(" / ") || null;

  return {
    word,
    ipa: formatIpa(obj.us || obj.uk),
    pos: firstPos,
    meaning,
    example_en: exampleEn,
    example_zh: exampleZh,
    collocation,
    ielts_synonyms: [],
    stage,
  };
}

function readJsonl(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const list = [];
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      list.push(JSON.parse(trimmed));
    } catch {
      // skip malformed line
    }
  }
  return list;
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("缺少 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY");
  }

  const baseDir = "/tmp/english-vocabulary/full_line_jsonl/sentence/正序";
  const sources = [
    { file: path.join(baseDir, "初中.jsonl"), stage: "zhongkao" },
    { file: path.join(baseDir, "高中.jsonl"), stage: "gaokao" },
    { file: path.join(baseDir, "雅思.jsonl"), stage: "ielts" },
  ];

  const seenWords = new Set();
  const allRows = [];

  for (const src of sources) {
    if (!fs.existsSync(src.file)) {
      throw new Error(`未找到词库文件: ${src.file}`);
    }
    const rawItems = readJsonl(src.file);
    let added = 0;
    for (const item of rawItems) {
      const mapped = mapEntry(item, src.stage);
      if (!mapped) continue;
      const key = mapped.word.toLowerCase();
      if (seenWords.has(key)) continue;
      seenWords.add(key);
      allRows.push(mapped);
      added++;
    }
    console.log(`解析 ${src.stage} (${path.basename(src.file)}): 新增去重词条 ${added} 条`);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const batchSize = 300;
  for (let i = 0; i < allRows.length; i += batchSize) {
    const batch = allRows.slice(i, i + batchSize);
    const { error } = await supabase.from("vocab_words").upsert(batch, { onConflict: "word" });
    if (error) {
      throw new Error(`写入第 ${i + 1}-${i + batch.length} 条失败: ${error.message}`);
    }
    if ((i / batchSize) % 5 === 0 || i + batchSize >= allRows.length) {
      console.log(`已同步 ${Math.min(i + batchSize, allRows.length)} / ${allRows.length} 条...`);
    }
  }

  console.log("\n同步完成，正在统计数据库各阶段最终词条数：");
  for (const stage of ["zhongkao", "gaokao", "ielts"]) {
    const { count } = await supabase
      .from("vocab_words")
      .select("id", { count: "exact", head: true })
      .eq("stage", stage);
    console.log(`  - ${stage}: ${count} 词`);
  }
}

main().catch((err) => {
  console.error("同步失败:", err.message);
  process.exit(1);
});
