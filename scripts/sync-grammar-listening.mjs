#!/usr/bin/env node
/**
 * 同步语法题库与听力精听素材到 Supabase（需先运行 004_grammar_and_listening_tables.sql）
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

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("缺少 Supabase 配置");

  // 动态加载编译或源文件数据：直接用正则/TS剥离读取或通过 JSON 导入
  const modPath = path.resolve(process.cwd(), "src/data/modules.ts");
  const modText = fs.readFileSync(modPath, "utf8");

  const extractArray = (exportName) => {
    const startIdx = modText.indexOf(`export const ${exportName}`);
    if (startIdx === -1) throw new Error(`找不到 ${exportName}`);
    const eqIdx = modText.indexOf("= [", startIdx);
    const endIdx = modText.indexOf("];", eqIdx);
    const arrLiteral = modText.slice(eqIdx + 2, endIdx + 1);
    return new Function(`return ${arrLiteral}`)();
  };

  const grammar = extractArray("GRAMMAR_QUESTIONS").map((g) => ({
    id: g.id,
    stage: g.stage,
    category: g.category,
    topic: g.topic,
    sentence_parts: g.sentenceParts,
    options: g.options,
    answer: g.answer,
    rule: g.rule,
    explanation: g.explanation,
    ielts_upgrade: g.ieltsUpgrade,
  }));

  const listening = extractArray("LISTENING_DIALOGUES").map((l) => ({
    id: l.id,
    stage: l.stage,
    title: l.title,
    topic: l.topic,
    lines: l.lines,
  }));

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const gRes = await supabase.from("grammar_questions").upsert(grammar, { onConflict: "id" });
  if (gRes.error) {
    console.error("同步 grammar_questions 失败（请确认已运行 004_grammar_and_listening_tables.sql）:", gRes.error.message);
  } else {
    console.log(`已同步 ${grammar.length} 道语法题到 grammar_questions。`);
  }

  const lRes = await supabase.from("listening_dialogues").upsert(listening, { onConflict: "id" });
  if (lRes.error) {
    console.error("同步 listening_dialogues 失败（请确认已运行 004_grammar_and_listening_tables.sql）:", lRes.error.message);
  } else {
    console.log(`已同步 ${listening.length} 篇听力素材到 listening_dialogues。`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
