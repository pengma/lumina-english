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

const CATS = [
  { category: "时态与语态", focus: "一般现在时、一般过去时、现在完成时、过去进行时与被动语态" },
  { category: "宾语从句", focus: "引导词(that/if/whether/疑问词)、陈述语序与时态呼应" },
  { category: "状语从句", focus: "时间、条件(主将从现)、原因、让步、结果状语从句" },
  { category: "定语从句", focus: "关系代词 who/whom/whose/which/that 核心用法" },
  { category: "非谓语动词", focus: "不定式 to do 作宾语/目的状语及动名词 doing 搭配" },
  { category: "情态动词与特殊句式", focus: "can/must/may/should 猜测与否定，感叹句与反意疑问句" },
  { category: "词法与固定搭配", focus: "初中高频介词、冠词、代词、形容词与副词比较级最高级" },
];

async function genBatch(cat, count, batchIdx) {
  const baseUrl = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY || "";
  const model = process.env.AI_MODEL || "";
  const isDoubaoSeed = baseUrl.includes("volces.com") && model.toLowerCase().includes("doubao-seed");
  const systemPrompt = `你是中国初中英语中考命题专家。围绕「${cat.category}（${cat.focus}）」编写 ${count} 道不重复的初中单项选择语法题，输出合法 JSON（无代码块）：{"questions":[{"topic":"${cat.category} · 考点","beforeBlank":"空格前英文","afterBlank":"空格后英文含标点","options":["A","B","C","D"],"answer":0,"rule":"1句中文规则","explanation":"中文解析","ieltsUpgrade":"1句高阶英文表达"}]}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model, temperature: 0.85, response_format: { type: "json_object" },
      ...(isDoubaoSeed ? { thinking: { type: "disabled" } } : {}),
      messages: [{ role: "system", content: systemPrompt }, { role: "user", content: `第 ${batchIdx + 1} 批：生成 ${count} 题。` }],
    }),
    signal: AbortSignal.timeout(60000),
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

async function main() {
  loadEnvLocal();
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { count: existingExp } = await supabase.from("grammar_questions").select("id", { count: "exact", head: true }).like("id", "zk-exp-%");
  const already = existingExp || 0;
  const target = Math.max(0, 500 - already);
  console.log(`检测到已扩充 ${already} 题，本次只需再补齐 ${target} 题（3路并发，每批10题）...`);
  if (target === 0) return;

  const batchSize = 10;
  const totalBatches = Math.ceil(target / batchSize);
  let done = 0, nextBatch = 0;

  async function worker() {
    while (nextBatch < totalBatches) {
      const b = nextBatch++;
      const cat = CATS[b % CATS.length];
      try {
        const rows = await genBatch(cat, batchSize, b);
        if (rows.length > 0) {
          const { error } = await supabase.from("grammar_questions").upsert(rows, { onConflict: "id" });
          if (!error) done += rows.length;
        }
        console.log(`  [${b + 1}/${totalBatches}] ${cat.category} +${rows.length} 题，本次累计 ${done}/${target} 题`);
      } catch (e) {
        console.warn(`  [${b + 1}/${totalBatches}] 跳过:`, e.message);
      }
    }
  }

  await Promise.all([worker(), worker(), worker()]);
  console.log(`\n✅ 初中语法扩充完成！本次新增 ${done} 题，总计已扩充 ${already + done} 题。`);
}
main().catch((e) => { console.error(e); process.exit(1); });
