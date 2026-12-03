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

// 补充陕西西安小学1-6年级（陕旅版 + 2022新课标）核心词汇，与 src/data/xiaoxue-grade-units.json 合并约 600+ 词
const EXTRA_XIAOXUE_WORDS = [
  // 代词、冠词、介词、连词、疑问词
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
  "my", "your", "his", "its", "our", "their", "this", "that", "these", "those",
  "who", "what", "where", "when", "why", "which", "whose", "how",
  "in", "on", "at", "under", "beside", "above", "over", "into", "out", "from", "to", "for", "with", "about", "after", "before", "of", "by",
  "and", "but", "or", "so", "because", "if", "than", "then", "also", "too", "very", "much", "many", "some", "any", "all", "every", "both", "other",
  // 常见高频动词（小学1-6年级必会）
  "am", "is", "are", "was", "were", "be", "have", "has", "had", "do", "does", "did",
  "go", "come", "get", "make", "take", "give", "see", "look", "find", "know", "think", "say", "tell", "ask", "answer",
  "talk", "call", "meet", "know", "open", "close", "sit", "stand", "stop", "start", "begin", "finish",
  "work", "live", "stay", "wait", "walk", "ride", "drive", "fly", "climb", "carry", "bring", "put", "keep", "hold",
  "wear", "use", "try", "show", "teach", "check", "count", "spell", "remember", "forget", "understand",
  "cook", "cut", "pick", "water", "grow", "feed", "catch", "throw", "kick", "win", "lose", "share", "send", "receive",
  "smile", "laugh", "cry", "feel", "hear", "smell", "taste", "touch", "hope", "wish", "plan", "decide", "agree",
  "enjoy", "join", "invite", "celebrate", "decorate", "prepare", "practice", "review", "move", "change", "build", "fix",
  // 常见形容词与副词
  "good", "bad", "great", "fine", "well", "better", "best", "beautiful", "pretty", "lovely", "clever", "smart", "kind", "friendly", "polite", "helpful",
  "strong", "weak", "fast", "slow", "high", "low", "heavy", "light", "clean", "dirty", "tidy", "messy", "bright", "dark",
  "loud", "quiet", "busy", "free", "easy", "difficult", "hard", "interesting", "fun", "funny", "boring", "special", "important", "useful",
  "safe", "dangerous", "careful", "lucky", "different", "same", "true", "wrong", "right", "ready", "sure", "full", "empty", "hungry", "thirsty", "sleepy",
  "sweet", "sour", "salty", "fresh", "yummy", "soft", "warm", "early", "late", "soon", "now", "here", "there", "together", "again", "already", "still", "just", "only", "really", "very",
  // 数字与序数词
  "zero", "sixty", "seventy", "eighty", "ninety", "thousand",
  "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "twelfth", "twentieth",
  // 校园、文具、家庭与生活用品
  "class", "grade", "lesson", "test", "exam", "grade", "story", "poem", "song", "game", "club", "team", "flag", "map", "globe",
  "notebook", "textbook", "dictionary", "paper", "card", "letter", "email", "postcard", "stamp", "newspaper", "magazine",
  "chalk", "glue", "scissors", "brush", "paint", "marker", "sharpener", "folder", "calendar", "diary",
  "house", "floor", "wall", "roof", "yard", "balcony", "hall", "stairs", "elevator",
  "lamp", "fan", "tv", "phone", "radio", "fridge", "mirror", "towel", "soap", "toothbrush", "comb", "blanket", "pillow",
  "bowl", "plate", "spoon", "fork", "knife", "chopsticks", "glass", "bottle", "pot", "basket",
  "gift", "balloon", "candle", "ribbon", "ticket", "passport", "wallet", "pocket", "button", "zipper", "glasses", "watch", "ring",
  // 食物、水果与饮品
  "food", "fruit", "snack", "candy", "chocolate", "cookie", "biscuit", "ice", "cream", "butter", "cheese", "honey", "sugar", "salt",
  "pie", "pizza", "hotdog", "chips", "popcorn", "porridge", "tofu", "pork", "mutton", "sausage", "seafood",
  "orange", "lemon", "mango", "cherry", "melon", "plum", "coconut", "pineapple", "onion", "cabbage", "bean", "pea", "corn", "mushroom", "cucumber",
  "coffee", "cola", "lemonade", "yogurt",
  // 动物与自然
  "pet", "puppy", "kitten", "chick", "hen", "rooster", "goose", "goat", "donkey", "fox", "wolf", "deer", "squirrel", "frog", "turtle", "snake",
  "whale", "dolphin", "shark", "seal", "penguin", "eagle", "owl", "swan", "bee", "ant", "butterfly", "spider", "insect", "wing", "tail", "fur",
  "nature", "sea", "ocean", "beach", "island", "hill", "valley", "desert", "field", "stone", "rock", "sand", "soil", "wood", "leaf", "branch", "root", "seed",
  "fire", "smoke", "fog", "storm", "thunder", "lightning", "rainbow", "shadow", "space", "planet", "sunshine",
  // 城市、场所、交通与时间
  "town", "capital", "square", "bridge", "road", "path", "corner", "crossing", "station", "airport", "harbor", "stop",
  "hotel", "office", "factory", "market", "mall", "bakery", "cafe", "post", "police", "firefighter", "palace", "temple", "tower", "gate", "wall", "theater", "stadium", "gym", "pool",
  "truck", "van", "jeep", "scooter", "motorcycle", "ferry", "rocket", "wheel", "seat", "helmet",
  "time", "second", "minute", "hour", "day", "night", "noon", "evening", "midnight", "date", "century", "past", "present", "moment",
  // 节日、文化与西安特色相关常用词
  "culture", "tradition", "lantern", "dragon", "lion", "mooncake", "firework", "parade", "concert", "show", "movie", "cartoon", "museum", "warrior", "pagoda", "silk", "bridge", "bell", "drum",
  "hobby", "chess", "kite", "stamp", "model", "robot", "puzzle", "camping", "hiking", "skating", "skiing", "boating", "fishing", "jogging", "picnic",
  "health", "tooth", "stomach", "throat", "back", "neck", "shoulder", "knee", "finger", "toe", "heart", "blood", "cold", "flu", "bandage", "clinic", "dentist",
  "rule", "sign", "line", "turn", "prize", "medal", "grade", "score", "idea", "plan", "secret", "promise", "mistake", "problem", "question", "reason", "result", "way", "part", "kind", "size", "shape", "color", "sound", "voice", "smell", "taste"
];

const GRADE_CN_MAP = [
  ["一年级", 1],
  ["二年级", 2],
  ["三年级", 3],
  ["四年级", 4],
  ["五年级", 5],
  ["六年级", 6],
];

function clampGrade(val, fallback = 3) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(6, Math.max(1, Math.round(n)));
}

function inferGradeFromUnit(word, unitsMap) {
  const label = unitsMap[String(word || "").trim().toLowerCase()];
  if (!label) return null;
  for (const [cn, num] of GRADE_CN_MAP) {
    if (label.includes(cn)) return num;
  }
  return null;
}

const GRAMMAR_CATS = [
  { category: "Be动词与代词", gradeLevel: 1, focus: "am/is/are 用法、人称代词主格宾格、物主代词(my/mine等)、指示代词(this/that/these/those)" },
  { category: "名词单复数与冠词", gradeLevel: 2, focus: "可数名词规则与常见不规则复数(child/foot/tooth/sheep等)、不可数名词、不定冠词 a/an 与定冠词 the" },
  { category: "介词与There be句型", gradeLevel: 3, focus: "方位介词(in/on/under/behind/in front of/between/near)、时间介词(in/on/at)、There be 就近原则与 some/any" },
  { category: "一般现在时", gradeLevel: 3, focus: "一般现在时动词原形与第三人称单数、频度副词(always/usually/often/sometimes/never)、do/does 疑问与否定句" },
  { category: "现在进行时", gradeLevel: 4, focus: "am/is/are + 动词-ing 形式、标志词(now/Look!/Listen!)、动词-ing 变化规则" },
  { category: "一般过去时", gradeLevel: 5, focus: "一般过去时规则变化与常见不规则动词(went/ate/saw/did/bought/had/was/were)、yesterday/last week/ago" },
  { category: "一般将来时与情态动词", gradeLevel: 5, focus: "be going to + 动词原形、will + 动词原形、can/may/should/must 基本用法与否定句" },
  { category: "比较级与特殊疑问句", gradeLevel: 6, focus: "形容词比较级(-er/more + than)、What/Where/When/Who/Whose/How many/How much/How old 特殊疑问句、祈使句" },
];

const READING_TOPICS = [
  { grade: 2, topic: "我的好朋友与小动物（My Best Friend and Cute Pets）" },
  { grade: 3, topic: "陕旅版校园生活与最喜欢的课程（My School Day and Favorite Subject）" },
  { grade: 3, topic: "我的幸福家庭与职业介绍（My Family and Their Jobs）" },
  { grade: 4, topic: "一年四季的西安天气与活动（Four Seasons in Xi'an）" },
  { grade: 4, topic: "秦岭野生动物园看大熊猫（A Trip to Qinling Wildlife Park）" },
  { grade: 4, topic: "周末大扫除与帮父母做家务（Helping Parents at Home）" },
  { grade: 5, topic: "西安大雁塔周末游玩（Visiting the Big Wild Goose Pagoda）" },
  { grade: 5, topic: "西安古城墙骑行记（Riding Bikes on the Xi'an City Wall）" },
  { grade: 5, topic: "图书馆借书与阅读习惯（Reading in the School Library）" },
  { grade: 5, topic: "健康饮食与每日运动习惯（Healthy Food and Exercise）" },
  { grade: 6, topic: "保护地球从节约水电做起（Care for the Earth）" },
  { grade: 6, topic: "愉快的春节与元宵灯会（Spring Festival and Lantern Show）" },
  { grade: 6, topic: "参观兵马俑博物馆（A Visit to the Terracotta Warriors）" },
  { grade: 6, topic: "暑期旅行计划（My Summer Holiday Plan）" },
  { grade: 6, topic: "校园运动会与团队合作（Our School Sports Meeting）" },
];

const LISTENING_TOPICS = [
  { grade: 1, topic: "校园问候与新同学自我介绍（一年级-二年级）" },
  { grade: 2, topic: "动物园看熊猫与大象（动物与形容词描述）" },
  { grade: 3, topic: "文具借用与教室物品位置（There be 与方位介词）" },
  { grade: 3, topic: "食堂点餐与健康饮食（面条、饺子、水果与饮品）" },
  { grade: 4, topic: "谈论星期几与最喜欢的学科（陕旅版四年级）" },
  { grade: 4, topic: "询问西安四季天气与穿衣建议（天气与服装）" },
  { grade: 5, topic: "西安周末去大雁塔/城墙游玩计划（be going to 将来时）" },
  { grade: 5, topic: "家庭成员职业与梦想（doctor/teacher/pilot/scientist）" },
  { grade: 5, topic: "问路去图书馆/书店/地铁站（go straight / turn left）" },
  { grade: 6, topic: "生病看医生与健康建议（headache / fever / take medicine）" },
  { grade: 6, topic: "谈论上周末去了哪里（一般过去时问答）" },
  { grade: 6, topic: "保护地球与垃圾分类（plant trees / save water）" },
];

async function callLLMJson(systemPrompt, userPrompt, temperature = 0.7) {
  const baseUrl = (process.env.AI_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = process.env.AI_API_KEY || "";
  const model = process.env.AI_MODEL || "";
  if (!baseUrl || !apiKey || !model) {
    throw new Error("请在 .env.local 中配置 AI_BASE_URL、AI_API_KEY、AI_MODEL");
  }
  const isDoubaoSeed = baseUrl.includes("volces.com") && model.toLowerCase().includes("doubao-seed");

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: "json_object" },
      ...(isDoubaoSeed ? { thinking: { type: "disabled" } } : {}),
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(70000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API ${res.status}: ${errText.slice(0, 120)}`);
  }
  const data = await res.json();
  const raw = (data.choices?.[0]?.message?.content || "")
    .replace(/^```json\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(raw);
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

async function importVocab(supabase) {
  console.log("\n=== [1/4] 正在导入西安小学 1-6 年级核心单词 ===");
  const unitsPath = path.resolve(process.cwd(), "src/data/xiaoxue-grade-units.json");
  const unitsMap = JSON.parse(fs.readFileSync(unitsPath, "utf8"));
  const allWords = Array.from(
    new Set([...Object.keys(unitsMap), ...EXTRA_XIAOXUE_WORDS].map((w) => w.trim().toLowerCase()).filter(Boolean))
  );

  const { data: existingRows, error: exErr } = await supabase
    .from("vocab_words")
    .select("word")
    .eq("stage", "xiaoxue")
    .range(0, 2000);
  if (exErr) {
    throw new Error(
      `查询 vocab_words(stage='xiaoxue') 失败：${exErr.message}\n请先在 Supabase SQL Editor 执行 supabase/migrations/006_add_xiaoxue_stage.sql！`
    );
  }
  const existingSet = new Set((existingRows || []).map((r) => String(r.word).toLowerCase()));
  const missing = allWords.filter((w) => !existingSet.has(w));
  console.log(`小学词表总计 ${allWords.length} 词，库内已有 ${existingSet.size} 词，本次需补充 ${missing.length} 词...`);
  if (missing.length === 0) return;

  const batchSize = 25;
  const batches = [];
  for (let i = 0; i < missing.length; i += batchSize) {
    batches.push(missing.slice(i, i + batchSize));
  }

  let added = 0;
  await runPool(batches, 3, async (batch, bIdx) => {
    const sys = `你是陕西西安小学（陕旅版 1-6 年级）英语教研员。请为给定英文单词生成适合小学生学习的词汇卡片数据，输出严格 JSON（无 Markdown 代码块）：
{
  "words": [
    {
      "word": "原单词（保持小写）",
      "grade_level": 3,
      "ipa": "/美式音标/",
      "pos": "词性如 n. / v. / adj.",
      "meaning": "简洁准确的小学课标中文释义",
      "example_en": "1句小学生易懂的简短自然英文例句（8-14词）",
      "example_zh": "例句中文翻译",
      "collocation": "2个小学高频短语搭配，用 / 分隔",
      "ielts_synonyms": ["2-3个小学阶段关联词或近义/反义拓展词"]
    }
  ]
}
注意：grade_level 必须是 1 到 6 的整数，对应陕旅版小学最常出现该词的年级。`;
    try {
      const parsed = await callLLMJson(sys, `请为以下 ${batch.length} 个小学单词生成词卡：${batch.join(", ")}`, 0.4);
      const list = Array.isArray(parsed.words) ? parsed.words : [];
      const rows = list
        .filter((w) => w && w.word && w.meaning)
        .map((w) => {
          const normalizedWord = String(w.word).trim().toLowerCase();
          return {
            word: normalizedWord,
            ipa: String(w.ipa || "").trim(),
            pos: String(w.pos || "n.").trim(),
            meaning: String(w.meaning).trim(),
            example_en: String(w.example_en || "").trim(),
            example_zh: String(w.example_zh || "").trim(),
            collocation: String(w.collocation || "").trim(),
            ielts_synonyms: Array.isArray(w.ielts_synonyms)
              ? w.ielts_synonyms.map((s) => String(s).trim()).filter(Boolean).slice(0, 4)
              : [],
            stage: "xiaoxue",
            grade_level: inferGradeFromUnit(normalizedWord, unitsMap) ?? clampGrade(w.grade_level, 3),
          };
        });

      if (rows.length > 0) {
        const { error } = await supabase.from("vocab_words").upsert(rows, { onConflict: "word,stage" });
        if (error) {
          console.warn(`  [词库 ${bIdx + 1}/${batches.length}] 写入失败:`, error.message);
        } else {
          added += rows.length;
          console.log(`  [词库 ${bIdx + 1}/${batches.length}] +${rows.length} 词，累计新增 ${added}/${missing.length}`);
        }
      }
    } catch (e) {
      console.warn(`  [词库 ${bIdx + 1}/${batches.length}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 小学词汇完成：本次新增 ${added} 词，总计约 ${existingSet.size + added} 词。`);
}

async function importGrammar(supabase, targetTotal = 200) {
  console.log(`\n=== [2/4] 正在导入西安小学 1-6 年级语法题（目标 ${targetTotal} 题）===`);
  const { count: existingCount } = await supabase
    .from("grammar_questions")
    .select("id", { count: "exact", head: true })
    .eq("stage", "xiaoxue");
  const already = existingCount || 0;
  const need = Math.max(0, targetTotal - already);
  console.log(`库内已有小学语法题 ${already} 题，本次需补充 ${need} 题...`);
  if (need === 0) return;

  const batchSize = 10;
  const totalBatches = Math.ceil(need / batchSize);
  const jobs = Array.from({ length: totalBatches }, (_, i) => ({
    batchIdx: i,
    cat: GRAMMAR_CATS[i % GRAMMAR_CATS.length],
    count: Math.min(batchSize, need - i * batchSize),
  }));

  let added = 0;
  await runPool(jobs, 3, async (job) => {
    const sys = `你是陕西西安小学英语（陕旅版 1-6 年级）命题教研员。请围绕「${job.cat.category}（${job.cat.focus}）」编写 ${job.count} 道适合小学 1-6 年级学生的单项选择语法题，可自然融入校园生活或西安日常场景。严格输出合法 JSON（无代码块）：
{
  "questions": [
    {
      "topic": "${job.cat.category} · 具体考点",
      "beforeBlank": "空格前英文（空格在句首则空字符串）",
      "afterBlank": "空格后英文（含标点）",
      "options": ["A", "B", "C", "D"],
      "answer": 0,
      "rule": "1句小学生易背的中文语法口诀",
      "explanation": "简洁温暖的中文解析",
      "ieltsUpgrade": "1句同类句型的小学拓展好句"
    }
  ]
}`;
    try {
      const parsed = await callLLMJson(sys, `第 ${job.batchIdx + 1} 批：生成 ${job.count} 道不重复小学语法题。`, 0.8);
      const ts = Date.now();
      const rows = (parsed.questions || [])
        .filter((q) => Array.isArray(q.options) && q.options.length >= 4)
        .map((q, i) => ({
          id: `xx-exp-${ts}-${job.batchIdx}-${i}`,
          stage: "xiaoxue",
          grade_level: clampGrade(q.grade_level, job.cat.gradeLevel),
          category: job.cat.category,
          topic: String(q.topic || job.cat.category).trim(),
          sentence_parts: [
            { text: String(q.beforeBlank || "").trim() ? `${String(q.beforeBlank).trim()} ` : "", role: "subject" },
            { text: "", role: "blank" },
            { text: String(q.afterBlank || "").trim() ? ` ${String(q.afterBlank).trim()}` : "", role: "clause" },
          ],
          options: q.options.slice(0, 4).map((o) => String(o).trim()),
          answer: typeof q.answer === "number" && q.answer >= 0 && q.answer < 4 ? q.answer : 0,
          rule: String(q.rule || "").trim(),
          explanation: String(q.explanation || "").trim(),
          ielts_upgrade: String(q.ieltsUpgrade || "").trim(),
        }));

      if (rows.length > 0) {
        const { error } = await supabase.from("grammar_questions").upsert(rows, { onConflict: "id" });
        if (!error) added += rows.length;
        console.log(`  [语法 ${job.batchIdx + 1}/${totalBatches}] ${job.cat.category} +${rows.length} 题，累计 ${added}/${need}`);
      }
    } catch (e) {
      console.warn(`  [语法 ${job.batchIdx + 1}/${totalBatches}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 小学语法完成：本次新增 ${added} 题，总计 ${already + added} 题。`);
}

async function importReading(supabase, targetTotal = 60) {
  console.log(`\n=== [3/4] 正在导入西安小学 1-6 年级阅读理解（目标 ${targetTotal} 篇）===`);
  const { count: existingCount } = await supabase
    .from("reading_passages")
    .select("id", { count: "exact", head: true })
    .eq("stage", "xiaoxue");
  const already = existingCount || 0;
  const need = Math.max(0, targetTotal - already);
  console.log(`库内已有小学阅读 ${already} 篇，本次需补充 ${need} 篇...`);
  if (need === 0) return;

  const jobs = Array.from({ length: need }, (_, i) => {
    const item = READING_TOPICS[(already + i) % READING_TOPICS.length];
    return {
      idx: i,
      grade: item.grade,
      topic: item.topic,
    };
  });

  let added = 0;
  await runPool(jobs, 3, async (job) => {
    const sys = `你是陕西西安小学英语（陕旅版 ${job.grade} 年级水平）阅读命题老师。请围绕主题「${job.topic}」编写 1 篇适合小学 ${job.grade} 年级学生阅读的短文（约 70-120 词，2-3 段，用词简单生动）并配 3 道四选一阅读理解题。严格输出合法 JSON（无代码块）：
{
  "title": "英文标题",
  "kicker": "西安小学阅读 · 简短中文主题",
  "paragraphs": [
    { "id": "p1", "text": "第一段英文", "evidence_spans": [{ "id": "ev-1", "text": "原文完整依据句" }] },
    { "id": "p2", "text": "第二段英文", "evidence_spans": [{ "id": "ev-2", "text": "原文完整依据句" }] }
  ],
  "dictionary": {
    "word1": { "ipa": "/.../", "meaning": "词性+简明中文释义" }
  },
  "grammar_notes": [
    { "sentence": "文中的重点简单句", "note": "小学生易懂的中文句型点拨" }
  ],
  "questions": [
    {
      "question_type": "细节理解题",
      "prompt": "1. 英文题干",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "correct_index": 0,
      "evidence_id": "ev-1",
      "explanation": "简洁中文解析"
    }
  ]
}`;
    try {
      const p = await callLLMJson(sys, `生成第 ${job.idx + 1} 篇小学英语阅读理解（主题：${job.topic}）。`, 0.8);
      if (!p.title || !Array.isArray(p.paragraphs) || !Array.isArray(p.questions) || p.questions.length === 0) {
        return;
      }
      const wordCount = p.paragraphs
        .map((para) => String(para.text || ""))
        .join(" ")
        .split(/\s+/)
        .filter(Boolean).length;

      const { data: insertedPassage, error: pErr } = await supabase
        .from("reading_passages")
        .insert({
          title: String(p.title).trim(),
          kicker: String(p.kicker || "西安小学阅读 · 精练").trim(),
          stage: "xiaoxue",
          grade_level: job.grade,
          word_count: wordCount || 100,
          estimated_minutes: 4,
          paragraphs: p.paragraphs,
          dictionary: p.dictionary || {},
          grammar_notes: Array.isArray(p.grammar_notes) ? p.grammar_notes : [],
        })
        .select("id")
        .single();

      if (pErr || !insertedPassage) {
        console.warn(`  [阅读 ${job.idx + 1}/${need}] 写入篇目失败:`, pErr?.message);
        return;
      }

      const qRows = p.questions
        .filter((q) => Array.isArray(q.options) && q.options.length >= 4)
        .map((q, qi) => ({
          passage_id: insertedPassage.id,
          sort_order: qi + 1,
          question_type: String(q.question_type || "细节理解题").trim(),
          prompt: String(q.prompt || "").trim(),
          options: q.options.slice(0, 4).map((o) => String(o).trim()),
          correct_index: typeof q.correct_index === "number" && q.correct_index >= 0 && q.correct_index < 4 ? q.correct_index : 0,
          evidence_id: String(q.evidence_id || "ev-1").trim(),
          explanation: String(q.explanation || "").trim(),
        }));

      if (qRows.length > 0) {
        const { error: qErr } = await supabase.from("reading_questions").insert(qRows);
        if (!qErr) {
          added++;
          console.log(`  [阅读 ${job.idx + 1}/${need}] 「${p.title}」+1 篇，累计 ${added}/${need}`);
        }
      }
    } catch (e) {
      console.warn(`  [阅读 ${job.idx + 1}/${need}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 小学阅读完成：本次新增 ${added} 篇，总计 ${already + added} 篇。`);
}

async function importListening(supabase, targetTotal = 60) {
  console.log(`\n=== [4/4] 正在导入西安小学 1-6 年级听力精听（目标 ${targetTotal} 组）===`);
  const { count: existingCount } = await supabase
    .from("listening_dialogues")
    .select("id", { count: "exact", head: true })
    .eq("stage", "xiaoxue");
  const already = existingCount || 0;
  const need = Math.max(0, targetTotal - already);
  console.log(`库内已有小学听力 ${already} 组，本次需补充 ${need} 组...`);
  if (need === 0) return;

  const batchSize = 3;
  const totalBatches = Math.ceil(need / batchSize);
  const jobs = Array.from({ length: totalBatches }, (_, i) => {
    const item = LISTENING_TOPICS[i % LISTENING_TOPICS.length];
    return {
      batchIdx: i,
      grade: item.grade,
      topic: item.topic,
      count: Math.min(batchSize, need - i * batchSize),
    };
  });

  let added = 0;
  await runPool(jobs, 3, async (job) => {
    const sys = `你是陕西西安小学英语（陕旅版 ${job.grade} 年级水平）听力教研员。请围绕「${job.topic}」编写 ${job.count} 组适合小学 ${job.grade} 年级学生的日常英语精听对话（每组 4 句，每句 6-14 词，可使用陕旅版常见人名如 Su Nan, Kitty, Colin, Alice, Wu Chen, Kevin, Li Shan, Miss White）。每句必须挑选 1 个在 text 中原样出现的小学核心实词作为 blankWord。严格输出合法 JSON（无代码块）：
{
  "dialogues": [
    {
      "title": "英文对话标题",
      "topic": "小学听力精听 · 中文主题",
      "lines": [
        { "id": 1, "speaker": "Su Nan", "text": "英文句子", "zh": "中文翻译", "blankWord": "句子中的1个核心英文单词" }
      ]
    }
  ]
}`;
    try {
      const parsed = await callLLMJson(sys, `第 ${job.batchIdx + 1} 批：生成 ${job.count} 组小学听力对话。`, 0.8);
      const ts = Date.now();
      const rows = (parsed.dialogues || [])
        .filter((d) => d && d.title && Array.isArray(d.lines) && d.lines.length >= 2)
        .map((d, di) => ({
          id: `xx-exp-${ts}-${job.batchIdx}-${di}`,
          stage: "xiaoxue",
          grade_level: job.grade,
          title: String(d.title).trim(),
          topic: String(d.topic || "小学听力精听").trim(),
          lines: d.lines.map((l, li) => ({
            id: li + 1,
            speaker: String(l.speaker || "Student").trim(),
            text: String(l.text || "").trim(),
            zh: String(l.zh || "").trim(),
            blankWord: String(l.blankWord || "").trim(),
          })),
        }));

      if (rows.length > 0) {
        const { error } = await supabase.from("listening_dialogues").upsert(rows, { onConflict: "id" });
        if (!error) {
          added += rows.length;
          console.log(`  [听力 ${job.batchIdx + 1}/${totalBatches}] +${rows.length} 组，累计 ${added}/${need}`);
        }
      }
    } catch (e) {
      console.warn(`  [听力 ${job.batchIdx + 1}/${totalBatches}] 跳过:`, e.message);
    }
  });
  console.log(`✅ 小学听力完成：本次新增 ${added} 组，总计 ${already + added} 组。`);
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("请在 .env.local 中配置 NEXT_PUBLIC_SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY");
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const only = (process.argv[2] || "all").toLowerCase();
  console.log(`🚀 开始导入陕西西安小学 1-6 年级学习资源（模式: ${only}）...`);
  if (only === "all" || only === "vocab") await importVocab(supabase);
  if (only === "all" || only === "grammar") await importGrammar(supabase, 200);
  if (only === "all" || only === "reading") await importReading(supabase, 60);
  if (only === "all" || only === "listening") await importListening(supabase, 60);
  console.log("\n🎉 西安小学 1-6 年级全部资源导入流程结束！（如因网络超时有少量跳过，直接重新运行即可断点续传补齐）");
}

main().catch((err) => {
  console.error("导入失败:", err.message || err);
  process.exit(1);
});
