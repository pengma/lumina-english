#!/usr/bin/env node
/**
 * Lumina English 词库与阅读题批量导入脚本
 *
 * 用法示例：
 *   node scripts/import-content.mjs --dry-run --vocab data-templates/zhongkao-vocab.sample.json --reading data-templates/zhongkao-reading.sample.json
 *   node scripts/import-content.mjs --vocab data-templates/zhongkao-vocab.sample.csv
 *   node scripts/import-content.mjs --vocab my-words.json --reading my-readings.json
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const VALID_STAGES = new Set(["zhongkao", "gaokao", "ielts"]);

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const args = { dryRun: false, vocab: null, reading: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--vocab" && argv[i + 1]) args.vocab = argv[++i];
    else if (arg === "--reading" && argv[i + 1]) args.reading = argv[++i];
  }
  return args;
}

function parseCsvLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseVocabFile(filePath) {
  const absPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`找不到词库文件: ${absPath}`);
  }
  const ext = path.extname(absPath).toLowerCase();
  const raw = fs.readFileSync(absPath, "utf8");

  let rows = [];
  if (ext === ".json") {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("词库 JSON 必须是数组格式");
    rows = parsed;
  } else if (ext === ".csv") {
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) throw new Error("CSV 文件至少需要表头和一行数据");
    const headers = parseCsvLine(lines[0]);
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = cols[idx] ?? "";
      });
      rows.push(obj);
    }
  } else {
    throw new Error(`不支持的词库文件格式 ${ext}，请使用 .json 或 .csv`);
  }

  return rows.map((row, index) => {
    const word = String(row.word || "").trim();
    const ipa = String(row.ipa || "").trim();
    const pos = String(row.pos || "").trim();
    const meaning = String(row.meaning || "").trim();
    const exampleEn = String(row.example_en || row.exampleEn || "").trim();
    const exampleZh = String(row.example_zh || row.exampleZh || "").trim();
    const collocation = String(row.collocation || "").trim() || null;
    const stage = String(row.stage || "zhongkao").trim();

    if (!word || !meaning || !exampleEn) {
      throw new Error(`词库第 ${index + 1} 条缺少必填字段 (word / meaning / example_en)`);
    }
    if (!VALID_STAGES.has(stage)) {
      throw new Error(`词库 "${word}" 的 stage="${stage}" 无效，必须为 zhongkao / gaokao / ielts`);
    }

    let ieltsSynonyms = [];
    if (Array.isArray(row.ielts_synonyms)) {
      ieltsSynonyms = row.ielts_synonyms.map((s) => String(s).trim()).filter(Boolean);
    } else if (Array.isArray(row.ieltsSynonyms)) {
      ieltsSynonyms = row.ieltsSynonyms.map((s) => String(s).trim()).filter(Boolean);
    } else if (typeof row.ielts_synonyms === "string" && row.ielts_synonyms.trim()) {
      ieltsSynonyms = row.ielts_synonyms
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean);
    }

    return {
      word,
      ipa: ipa || "/.../",
      pos: pos || "n.",
      meaning,
      example_en: exampleEn,
      example_zh: exampleZh || "",
      collocation,
      ielts_synonyms: ieltsSynonyms,
      stage,
    };
  });
}

function parseReadingFile(filePath) {
  const absPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`找不到阅读题文件: ${absPath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(absPath, "utf8"));
  if (!Array.isArray(parsed)) throw new Error("阅读题 JSON 必须是数组格式");

  return parsed.map((item, idx) => {
    const title = String(item.title || "").trim();
    const kicker = String(item.kicker || "阅读理解").trim();
    const stage = String(item.stage || "zhongkao").trim();
    if (!title || !Array.isArray(item.paragraphs) || !Array.isArray(item.questions)) {
      throw new Error(`阅读第 ${idx + 1} 篇缺少 title / paragraphs / questions`);
    }
    if (!VALID_STAGES.has(stage)) {
      throw new Error(`阅读 "${title}" 的 stage="${stage}" 无效`);
    }

    return {
      passage: {
        title,
        kicker,
        stage,
        word_count: Number(item.word_count) || 200,
        estimated_minutes: Number(item.estimated_minutes) || 8,
        paragraphs: item.paragraphs,
        dictionary: item.dictionary || {},
        grammar_notes: item.grammar_notes || [],
      },
      questions: item.questions.map((q, qIdx) => ({
        sort_order: Number(q.sort_order) || qIdx + 1,
        question_type: String(q.question_type || "细节理解题"),
        prompt: String(q.prompt || "").trim(),
        options: q.options,
        correct_index: Number(q.correct_index),
        evidence_id: q.evidence_id ? String(q.evidence_id) : null,
        explanation: String(q.explanation || "").trim(),
      })),
    };
  });
}

async function main() {
  loadEnvLocal();
  const args = parseArgs(process.argv.slice(2));

  if (!args.vocab && !args.reading) {
    console.log("请至少指定 --vocab 或 --reading 参数，例如：");
    console.log("  npm run import:check");
    process.exit(1);
  }

  const vocabRows = args.vocab ? parseVocabFile(args.vocab) : [];
  const readingItems = args.reading ? parseReadingFile(args.reading) : [];

  console.log(`校验通过：`);
  if (args.vocab) console.log(`  - 词库记录：${vocabRows.length} 条 (${args.vocab})`);
  if (args.reading) {
    const totalQ = readingItems.reduce((sum, item) => sum + item.questions.length, 0);
    console.log(`  - 阅读文章：${readingItems.length} 篇，共 ${totalQ} 道题 (${args.reading})`);
  }

  if (args.dryRun) {
    console.log("\n[dry-run] 仅校验格式，未写入数据库。");
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("\n错误：缺少环境变量 NEXT_PUBLIC_SUPABASE_URL 或 SUPABASE_SERVICE_ROLE_KEY。");
    console.error("请在 .env.local 中配置后重试（批量导入需要 Service Role Key 以绕过只读 RLS）。");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. 批量 upsert 词库（每批 200 条）
  if (vocabRows.length > 0) {
    const batchSize = 200;
    for (let i = 0; i < vocabRows.length; i += batchSize) {
      const batch = vocabRows.slice(i, i + batchSize);
      const { error } = await supabase.from("vocab_words").upsert(batch, { onConflict: "word" });
      if (error) throw new Error(`导入词库第 ${i + 1}-${i + batch.length} 条失败: ${error.message}`);
    }
    console.log(`已成功导入/更新 ${vocabRows.length} 条词汇到 vocab_words。`);
  }

  // 2. 逐篇导入阅读文章与题目（按 title 去重覆盖）
  for (const item of readingItems) {
    const { data: existing } = await supabase
      .from("reading_passages")
      .select("id")
      .eq("title", item.passage.title)
      .maybeSingle();

    let passageId = existing?.id;
    if (passageId) {
      const { error: updateErr } = await supabase
        .from("reading_passages")
        .update(item.passage)
        .eq("id", passageId);
      if (updateErr) throw new Error(`更新文章 "${item.passage.title}" 失败: ${updateErr.message}`);
      await supabase.from("reading_questions").delete().eq("passage_id", passageId);
    } else {
      const { data: inserted, error: insertErr } = await supabase
        .from("reading_passages")
        .insert(item.passage)
        .select("id")
        .single();
      if (insertErr) throw new Error(`插入文章 "${item.passage.title}" 失败: ${insertErr.message}`);
      passageId = inserted.id;
    }

    const qRows = item.questions.map((q) => ({ ...q, passage_id: passageId }));
    const { error: qErr } = await supabase.from("reading_questions").insert(qRows);
    if (qErr) throw new Error(`导入文章 "${item.passage.title}" 的题目失败: ${qErr.message}`);
    console.log(`已导入阅读《${item.passage.title}》（${qRows.length} 题）。`);
  }
}

main().catch((err) => {
  console.error("\n导入失败：", err.message);
  process.exit(1);
});
