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
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!(k in process.env)) process.env[k] = v;
  }
}

function getArgOnly() {
  const idx = process.argv.indexOf("--only");
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1].trim() : "all";
}

function extractBlankWord(sentence) {
  const words = sentence.replace(/[^a-zA-Z\s'-]/g, " ").split(/\s+/).map((w) => w.trim()).filter((w) => w.length >= 4 && w.length <= 12 && /^[a-zA-Z]+$/.test(w));
  const stop = new Set(["that","this","with","have","from","they","will","what","when","where","your","about","there","their","would","could","should","which","these","those","because","really","please","thank","thanks","hello"]);
  const cands = words.filter((w) => !stop.has(w.toLowerCase()));
  return cands.length ? cands[Math.floor(cands.length / 2)] : (words[0] || "hello");
}

async function fetchJsonWithRetry(url, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
    }
  }
}

async function expandReading(supabase, targetCount = 200) {
  console.log(`\n[1/3] 正在从 ehovy/race (middle) 获取 ${targetCount} 篇初中阅读理解...`);
  const { data: existingRows } = await supabase.from("reading_passages").select("title").eq("stage", "zhongkao");
  const existingTitles = new Set((existingRows ?? []).map((r) => r.title));
  const collected = [];
  let offset = 120;

  while (collected.length < targetCount && offset < 6000) {
    const json = await fetchJsonWithRetry(`https://datasets-server.huggingface.co/rows?dataset=ehovy%2Frace&config=middle&split=train&offset=${offset}&length=100`);
    const rows = json.rows ?? [];
    if (rows.length === 0) break;

    const byArticle = new Map();
    for (const r of rows) {
      const row = r.row;
      if (!row?.article || !row?.question || !Array.isArray(row?.options) || row.options.length < 4) continue;
      const key = String(row.example_id || row.article.slice(0, 80));
      if (!byArticle.has(key)) byArticle.set(key, { article: String(row.article).trim(), questions: [] });
      const ansMap = { A: 0, B: 1, C: 2, D: 3 };
      byArticle.get(key).questions.push({
        prompt: String(row.question).trim(),
        options: row.options.slice(0, 4).map((o) => String(o).trim()),
        correct_index: ansMap[String(row.answer || "A").trim().toUpperCase()] ?? 0,
      });
    }

    for (const [, item] of byArticle.entries()) {
      if (collected.length >= targetCount) break;
      const paras = item.article.split(/\n+/).map((p) => p.trim()).filter((p) => p.length > 20);
      const words = item.article.split(/\s+/).filter(Boolean);
      if (!paras.length || !item.questions.length || words.length < 80 || words.length > 380) continue;
      const title = `${words.slice(0, 7).join(" ").replace(/[^a-zA-Z0-9\s,'-]/g, "").trim()}... (Middle #${offset + collected.length + 1})`;
      if (existingTitles.has(title)) continue;
      existingTitles.add(title);

      collected.push({
        passage: {
          title, kicker: "初中英语 · RACE", stage: "zhongkao", word_count: words.length,
          estimated_minutes: Math.max(4, Math.ceil(words.length / 65)),
          paragraphs: paras.map((text, idx) => ({ id: `p${idx + 1}`, text })), dictionary: {}, grammar_notes: [],
        },
        questions: item.questions.slice(0, 4).map((q, qIdx) => ({
          sort_order: qIdx + 1, question_type: "阅读理解", prompt: q.prompt, options: q.options, correct_index: q.correct_index,
          evidence_id: null, explanation: `正确答案：${["A", "B", "C", "D"][q.correct_index]}. ${q.options[q.correct_index]}（RACE 初中真题）`,
        })),
      });
    }
    offset += 100;
    process.stdout.write(`  已收集 ${collected.length}/${targetCount} 篇...\r`);
  }

  let insertedCount = 0;
  for (const item of collected) {
    const { data: inserted, error } = await supabase.from("reading_passages").insert(item.passage).select("id").single();
    if (error || !inserted) continue;
    await supabase.from("reading_questions").insert(item.questions.map((q) => ({ ...q, passage_id: inserted.id })));
    insertedCount++;
  }
  console.log(`\n✅ 阅读理解完成：新增 ${insertedCount} 篇！`);
}

async function expandListening(supabase, targetCount = 100) {
  console.log(`\n[2/3] 正在从 knkarthick/dialogsum 获取 ${targetCount} 组初中日常听力对话...`);
  const { data: existingRows } = await supabase.from("listening_dialogues").select("id").eq("stage", "zhongkao");
  const existingIds = new Set((existingRows ?? []).map((r) => r.id));
  const items = [];
  let offset = 200;

  while (items.length < targetCount && offset < 5000) {
    const json = await fetchJsonWithRetry(`https://datasets-server.huggingface.co/rows?dataset=knkarthick%2Fdialogsum&config=default&split=train&offset=${offset}&length=100`);
    const rows = json.rows ?? [];
    if (rows.length === 0) break;

    for (const r of rows) {
      if (items.length >= targetCount) break;
      const row = r.row;
      if (!row?.dialogue) continue;
      const rawLines = String(row.dialogue).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (rawLines.length < 4 || rawLines.length > 10) continue;

      const parsedLines = [];
      for (const line of rawLines) {
        const m = line.match(/^#?Person(\d+)#?:\s*(.+)$/i);
        if (!m) continue;
        const text = m[2].trim();
        if (text.length < 8 || text.length > 140) continue;
        parsedLines.push({
          speaker: m[1] === "1" ? "Alex" : "Emma",
          text,
          zh: row.summary ? `对话背景：${String(row.summary).slice(0, 60)}` : "日常情景对话",
          blankWord: extractBlankWord(text),
        });
      }
      if (parsedLines.length < 4) continue;
      const id = `zk-ds-${row.id || offset + items.length}`;
      if (existingIds.has(id)) continue;
      existingIds.add(id);
      const topicLabel = row.topic ? String(row.topic).trim() : "Daily Conversation";
      items.push({ id, stage: "zhongkao", title: `日常对话 · ${topicLabel.slice(0, 36)}`, topic: topicLabel, lines: parsedLines.slice(0, 8) });
    }
    offset += 100;
    process.stdout.write(`  已收集 ${items.length}/${targetCount} 组...\r`);
  }

  for (let i = 0; i < items.length; i += 50) {
    await supabase.from("listening_dialogues").upsert(items.slice(i, i + 50), { onConflict: "id" });
  }
  console.log(`\n✅ 听力精听完成：新增 ${items.length} 组！`);
}

const GRAMMAR_CATS = [
  { category: "时态与语态", focus: "一般现在时、一般过去时、现在完成时、过去进行时与被动语态" },
  { category: "宾语从句", focus: "引导词(that/if/whether/疑问词)、陈述语序与时态呼应" },
  { category: "状语从句", focus: "时间、条件(主将从现)、原因、让步、结果状语从句" },
  { category: "定语从句", focus: "关系代词 who/whom/whose/which/that 核心用法" },
  { category: "非谓语动词", focus: "不定式 to do 作宾语/目的状语及动名词 doing 搭配" },
  { category: "情态动词与特殊句式", focus: "can/must/may/should 猜测与否定，感叹句与反意疑问句" },
  { category: "词法与固定搭配", focus: "初中高频介词、冠词、代词、形容词与副词比较级最高级" },
];

async function generateGrammarBatch(cat, count, batchIdx) {
  const baseUrl = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY || "";
  const model = process.env.AI_MODEL || "";
  const isDoubaoSeed = baseUrl.includes("volces.com") && model.toLowerCase().includes("doubao-seed");
  const systemPrompt = `你是中国初中英语中考命题专家。围绕「${cat.category}（${cat.focus}）」编写 ${count} 道不重复的初中单项选择语法题，输出合法 JSON（无代码块）：{"questions":[{"topic":"${cat.category} · 考点","beforeBlank":"空格前英文","afterBlank":"空格后英文含标点","options":["A","B","C","D"],"answer":0,"rule":"1句中文规则","explanation":"中文解析","ieltsUpgrade":"1句高阶英文表达"}]}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model, temperature: 0.8, response_format: { type: "json_object" },
      ...(isDoubaoSeed ? { thinking: { type: "disabled" } } : {}),
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: `第 ${batchIdx + 1} 批：生成 ${count} 题。` }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`API ${res.status}`);
  const data = await res.json();
  const parsed = JSON.parse((data.choices?.[0]?.message?.content || "").replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
  const ts = Date.now();
  return (parsed.questions || []).filter((q) => Array.isArray(q.options) && q.options.length >= 4).map((q, i) => ({
    id: `zk-exp-${ts}-${batchIdx}-${i}`, stage: "zhongkao", category: cat.category,
    topic: String(q.topic || cat.category).trim(),
    sentence_parts: [
      { text: String(q.beforeBlank || "").trim() ? `${String(q.beforeBlank).trim()} ` : "", role: "subject" },
      { text: "", role: "blank" },
      { text: String(q.afterBlank || "").trim() ? ` ${String(q.afterBlank).trim()}` : "", role: "clause" },
    ],
    options: q.options.slice(0, 4).map((o) => String(o).trim()),
    answer: typeof q.answer === "number" && q.answer >= 0 && q.answer < 4 ? q.answer : 0,
    rule: String(q.rule || "").trim(), explanation: String(q.explanation || "").trim(), ielts_upgrade: String(q.ieltsUpgrade || "").trim(),
  }));
}

async function expandGrammar(supabase, targetCount = 500) {
  console.log(`\n[3/3] 正在生成并写入 ${targetCount} 道初中语法题...`);
  const batchSize = 20, totalBatches = Math.ceil(targetCount / batchSize);
  let total = 0;
  for (let b = 0; b < totalBatches; b++) {
    const cat = GRAMMAR_CATS[b % GRAMMAR_CATS.length];
    const need = Math.min(batchSize, targetCount - total);
    if (need <= 0) break;
    try {
      const rows = await generateGrammarBatch(cat, need, b);
      if (rows.length > 0) {
        const { error } = await supabase.from("grammar_questions").upsert(rows, { onConflict: "id" });
        if (!error) total += rows.length;
      }
      console.log(`  第 ${b + 1}/${totalBatches} 批（${cat.category}）完成，累计 ${total}/${targetCount} 题`);
    } catch (e) { console.warn(`  第 ${b + 1} 批跳过:`, e.message); }
  }
  console.log(`✅ 语法练习完成：新增 ${total} 题！`);
}

async function main() {
  loadEnvLocal();
  const only = getArgOnly();
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  if (only === "all" || only === "reading") await expandReading(supabase, 200);
  if (only === "all" || only === "listening") await expandListening(supabase, 100);
  if (only === "all" || only === "grammar") await expandGrammar(supabase, 500);
  console.log("\n🎉 初中题库扩充全部完成！");
}
main().catch((e) => { console.error(e); process.exit(1); });
