import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const envText = fs.readFileSync(path.join(ROOT, ".env.local"), "utf8");
const getEnv = (k) => {
  const m = envText.match(new RegExp(`^${k}=(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
};

const SUPABASE_URL = getEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_KEY = getEnv("SUPABASE_SERVICE_ROLE_KEY") || getEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Missing Supabase URL or Key in .env.local");
  process.exit(1);
}

const HEADERS = {
  apikey: SUPABASE_KEY,
  Authorization: `Bearer ${SUPABASE_KEY}`,
  "Content-Type": "application/json",
};

async function fetchAllRows(table, select, filter = "") {
  const rows = [];
  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const qs = `select=${encodeURIComponent(select)}${filter ? `&${filter}` : ""}&limit=${pageSize}&offset=${offset}`;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${qs}`, { headers: HEADERS });
    if (!res.ok) {
      throw new Error(`GET ${table} failed: ${res.status} ${await res.text()}`);
    }
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

async function patchRowsBatch(table, updates, concurrency = 20) {
  let done = 0;
  let failed = 0;
  for (let i = 0; i < updates.length; i += concurrency) {
    const chunk = updates.slice(i, i + concurrency);
    await Promise.all(
      chunk.map(async ({ id, body }) => {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { ...HEADERS, Prefer: "return=minimal" },
          body: JSON.stringify(body),
        });
        if (res.ok) done++;
        else {
          failed++;
          if (failed <= 5) console.error(`PATCH ${table} ${id} failed:`, res.status, await res.text());
        }
      })
    );
  }
  return { done, failed };
}

function inferGradeFromUnitStr(unitStr) {
  if (!unitStr) return null;
  if (unitStr.includes("七年级")) return 7;
  if (unitStr.includes("八年级")) return 8;
  if (unitStr.includes("九年级")) return 9;
  if (unitStr.includes("高一")) return 10;
  if (unitStr.includes("高二")) return 11;
  if (unitStr.includes("高三")) return 12;
  return null;
}

const STOP_WORDS = new Set([
  "a","an","the","and","or","but","if","then","else","when","where","while","because","though","although",
  "as","at","by","for","from","in","into","of","off","on","onto","out","over","to","up","with","without",
  "about","above","after","before","under","between","through","during","around","near","until","since",
  "i","me","my","mine","myself","you","your","yours","yourself","he","him","his","himself","she","her",
  "hers","herself","it","its","itself","we","us","our","ours","ourselves","they","them","their","theirs",
  "this","that","these","those","who","whom","whose","which","what","here","there","now","then","today",
  "be","am","is","are","was","were","been","being","have","has","had","having","do","does","did","doing",
  "can","could","will","would","shall","should","may","might","must","need","want","like","love","know",
  "think","make","made","take","took","taken","give","gave","given","get","got","go","went","gone","come",
  "came","see","saw","seen","look","say","said","tell","told","ask","use","used","find","found","put",
  "keep","kept","let","begin","seem","help","talk","turn","start","show","hear","play","run","move","live",
  "hold","bring","happen","write","sit","stand","lose","pay","meet","set","learn","change","lead","watch",
  "follow","stop","read","open","walk","win","wait","send","stay","fall","cut","kill","eat","drink","sleep",
  "not","no","yes","ok","okay","very","too","also","just","only","even","still","more","most","less","much",
  "many","some","any","all","both","each","every","other","another","such","own","same","so","than","well",
  "good","better","best","bad","worse","worst","big","small","little","long","short","old","new","young",
  "high","low","great","right","left","first","last","next","early","late","hard","easy","fast","slow",
  "happy","sad","nice","fine","sure","true","real","full","free","hot","cold","warm","cool","dark","light",
  "red","blue","green","yellow","white","black","brown","pink","orange","one","two","three","four","five",
  "six","seven","eight","nine","ten","hundred","thousand","million","day","days","week","weeks","month",
  "months","year","years","time","times","hour","hours","minute","minutes","morning","afternoon","evening",
  "night","home","house","room","school","class","student","students","teacher","teachers","friend","friends",
  "family","mother","father","mom","dad","sister","brother","boy","girl","man","men","woman","women","child",
  "children","people","person","name","book","books","work","way","thing","things","place","world","life",
  "water","food","hand","eye","eyes","head","face","part","side","back","line","end","lot","lots","bit",
  "hi","hello","bye","thanks","thank","please","sorry","excuse","oh","wow","yeah","hey","mr","mrs","ms","dr",
]);

function getCandidateLemmas(word) {
  const cands = [word];
  if (word.length > 4 && word.endsWith("ies")) cands.push(word.slice(0, -3) + "y");
  if (word.length > 4 && word.endsWith("es")) cands.push(word.slice(0, -2));
  if (word.length > 3 && word.endsWith("s")) cands.push(word.slice(0, -1));
  if (word.length > 5 && word.endsWith("ied")) cands.push(word.slice(0, -3) + "y");
  if (word.length > 4 && word.endsWith("ed")) {
    cands.push(word.slice(0, -2));
    cands.push(word.slice(0, -1));
    if (word.length > 5 && word[word.length - 3] === word[word.length - 4]) {
      cands.push(word.slice(0, -3));
    }
  }
  if (word.length > 5 && word.endsWith("ing")) {
    cands.push(word.slice(0, -3));
    cands.push(word.slice(0, -3) + "e");
    if (word.length > 6 && word[word.length - 4] === word[word.length - 5]) {
      cands.push(word.slice(0, -4));
    }
  }
  if (word.length > 5 && word.endsWith("ly")) {
    cands.push(word.slice(0, -2));
  }
  return cands;
}

const STAGE_RANK = { xiaoxue: 1, zhongkao: 2, gaokao: 3, ielts: 4 };

function classifyZhongkaoGrammarGrade(row) {
  const text = `${row.category || ""} ${row.topic || ""} ${row.rule || ""}`.toLowerCase();
  if (/被动|定语从句|宾语从句|状语从句|现在完成|过去完成|虚拟|倒装|感叹句|反意疑问|九年级|中考冲刺/.test(text)) {
    return 9;
  }
  if (/比较级|最高级|过去进行|情态动词|不定式|动名词|连词|条件|将来时|八年级/.test(text)) {
    return 8;
  }
  if (/名词|代词|冠词|介词|数词|一般现在|现在进行|一般过去|there be|be动词|七年级/.test(text)) {
    return 7;
  }
  return null;
}

function classifyGaokaoGrammarGrade(row) {
  const text = `${row.category || ""} ${row.topic || ""} ${row.rule || ""}`.toLowerCase();
  if (/虚拟|倒装|强调句|独立主格|名词性从句|主语从句|同位语|长难句|高考/.test(text)) {
    return 12;
  }
  if (/非谓语|分词|定语从句|状语从句|情态动词|时态语态|被动/.test(text)) {
    return 11;
  }
  if (/词性|冠词|介词|代词|连词|基础|一般/.test(text)) {
    return 10;
  }
  return null;
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h;
}

async function main() {
  console.log("Loading grade-units.json...");
  const gradeUnits = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/grade-units.json"), "utf8"));
  const wordToTextbookGrade = new Map();
  for (const [w, unitStr] of Object.entries(gradeUnits)) {
    const g = inferGradeFromUnitStr(String(unitStr));
    if (g !== null) {
      const clean = w.toLowerCase().replace(/[^a-z'-]/g, "").trim();
      if (clean && !wordToTextbookGrade.has(clean)) {
        wordToTextbookGrade.set(clean, g);
      }
    }
  }
  console.log("Mapped textbook words:", wordToTextbookGrade.size);

  // 1. Fetch all vocab_words from Supabase
  console.log("Fetching all vocab_words from Supabase...");
  const allVocab = await fetchAllRows("vocab_words", "id,word,ipa,pos,meaning,stage,grade_level");
  console.log("Total vocab_words:", allVocab.length);

  // Build authoritative dictionary lookup (word -> { ipa, meaning, stage, stageRank })
  const dictLookup = new Map();
  for (const v of allVocab) {
    const key = String(v.word || "").trim().toLowerCase();
    if (!key || !/^[a-z][a-z'-]{2,24}$/.test(key)) continue;
    const meaning = String(v.meaning || "").trim();
    if (!meaning) continue;
    const ipa = String(v.ipa || "").trim();
    const pos = String(v.pos || "").trim();
    const fullMeaning = pos && !meaning.startsWith(pos) ? `${pos} ${meaning}` : meaning;
    const rank = STAGE_RANK[v.stage] || 2;
    const existing = dictLookup.get(key);
    // Prefer entry with IPA and cleaner meaning
    if (!existing || (!existing.ipa && ipa) || (existing.stageRank < rank && v.stage !== "ielts")) {
      dictLookup.set(key, { ipa, meaning: fullMeaning, stage: v.stage, stageRank: rank });
    }
  }
  console.log("Authoritative dictionary size:", dictLookup.size);

  // 2. Backfill grade_level for vocab_words (zhongkao: 7-9, gaokao: 10-12)
  const vocabUpdates = [];
  for (const v of allVocab) {
    if (v.stage !== "zhongkao" && v.stage !== "gaokao") continue;
    if (v.grade_level !== null && v.grade_level !== undefined) continue;
    const w = String(v.word || "").trim().toLowerCase();
    const tbGrade = wordToTextbookGrade.get(w);
    let assigned;
    if (v.stage === "zhongkao") {
      if (tbGrade && tbGrade >= 7 && tbGrade <= 9) assigned = tbGrade;
      else assigned = w.length <= 5 ? 7 : w.length <= 7 ? 8 : 9;
    } else {
      if (tbGrade && tbGrade >= 10 && tbGrade <= 12) assigned = tbGrade;
      else assigned = w.length <= 6 ? 10 : w.length <= 8 ? 11 : 12;
    }
    vocabUpdates.push({ id: v.id, body: { grade_level: assigned } });
  }
  if (vocabUpdates.length > 0) {
    console.log(`Patching grade_level for ${vocabUpdates.length} vocab_words...`);
    const res = await patchRowsBatch("vocab_words", vocabUpdates, 30);
    console.log("vocab_words patched:", res);
  }

  // 3. Backfill grade_level for grammar_questions (zhongkao: 7-9, gaokao: 10-12)
  const grammarRows = await fetchAllRows("grammar_questions", "id,stage,category,topic,rule,grade_level", "stage=in.(zhongkao,gaokao)");
  const grammarUpdates = [];
  for (const g of grammarRows) {
    if (g.grade_level !== null && g.grade_level !== undefined) continue;
    let assigned = g.stage === "zhongkao" ? classifyZhongkaoGrammarGrade(g) : classifyGaokaoGrammarGrade(g);
    if (!assigned) {
      const mod = hashStr(String(g.id)) % 3;
      assigned = g.stage === "zhongkao" ? 7 + mod : 10 + mod;
    }
    grammarUpdates.push({ id: g.id, body: { grade_level: assigned } });
  }
  if (grammarUpdates.length > 0) {
    console.log(`Patching grade_level for ${grammarUpdates.length} grammar_questions...`);
    const res = await patchRowsBatch("grammar_questions", grammarUpdates, 25);
    console.log("grammar_questions patched:", res);
  }

  // 4. Backfill grade_level for listening_dialogues (zhongkao: 7-9, gaokao: 10-12)
  const listeningRows = await fetchAllRows("listening_dialogues", "id,stage,title,topic,lines,grade_level", "stage=in.(zhongkao,gaokao)");
  const listeningUpdates = [];
  for (const st of ["zhongkao", "gaokao"]) {
    const items = listeningRows
      .filter((r) => r.stage === st && (r.grade_level === null || r.grade_level === undefined))
      .map((r) => {
        const totalChars = Array.isArray(r.lines)
          ? r.lines.reduce((s, l) => s + String(l.text || "").length, 0)
          : 0;
        return { id: r.id, score: totalChars };
      })
      .sort((a, b) => a.score - b.score);
    const baseGrade = st === "zhongkao" ? 7 : 10;
    items.forEach((item, idx) => {
      const bucket = Math.min(2, Math.floor((idx * 3) / Math.max(1, items.length)));
      listeningUpdates.push({ id: item.id, body: { grade_level: baseGrade + bucket } });
    });
  }
  if (listeningUpdates.length > 0) {
    console.log(`Patching grade_level for ${listeningUpdates.length} listening_dialogues...`);
    const res = await patchRowsBatch("listening_dialogues", listeningUpdates, 25);
    console.log("listening_dialogues patched:", res);
  }

  // 5. Backfill grade_level (zhongkao/gaokao) AND dictionary (ALL stages!) for reading_passages
  console.log("Fetching all reading_passages...");
  const readingRows = await fetchAllRows(
    "reading_passages",
    "id,stage,title,word_count,paragraphs,dictionary,grade_level"
  );
  console.log("Total reading_passages:", readingRows.length);

  // Compute grade_level tertiles for zhongkao & gaokao by word_count + vocabulary complexity
  const readingGradeMap = new Map();
  for (const st of ["zhongkao", "gaokao"]) {
    const items = readingRows
      .filter((r) => r.stage === st && (r.grade_level === null || r.grade_level === undefined))
      .map((r) => {
        const text = Array.isArray(r.paragraphs) ? r.paragraphs.map((p) => p.text || "").join(" ") : "";
        const wc = r.word_count || text.split(/\s+/).length;
        const words = text.toLowerCase().match(/[a-z]{4,}/g) || [];
        let gSum = 0;
        let gCnt = 0;
        for (const w of words) {
          const g = wordToTextbookGrade.get(w);
          if (g) {
            gSum += g;
            gCnt++;
          }
        }
        const avgG = gCnt > 0 ? gSum / gCnt : st === "zhongkao" ? 8 : 11;
        return { id: r.id, score: avgG * 100 + wc * 0.25 };
      })
      .sort((a, b) => a.score - b.score);
    const baseGrade = st === "zhongkao" ? 7 : 10;
    items.forEach((item, idx) => {
      const bucket = Math.min(2, Math.floor((idx * 3) / Math.max(1, items.length)));
      readingGradeMap.set(item.id, baseGrade + bucket);
    });
  }

  const readingUpdates = [];
  let dictEnrichedCount = 0;
  for (const p of readingRows) {
    const body = {};
    if (readingGradeMap.has(p.id)) {
      body.grade_level = readingGradeMap.get(p.id);
    }

    const existingDict = p.dictionary && typeof p.dictionary === "object" ? { ...p.dictionary } : {};
    const existingKeys = new Set(Object.keys(existingDict).map((k) => k.toLowerCase()));

    if (existingKeys.size < 6) {
      const fullText = Array.isArray(p.paragraphs) ? p.paragraphs.map((para) => para.text || "").join(" ") : "";
      const rawTokens = fullText.match(/\b[A-Za-z][a-z'-]{2,22}\b/g) || [];
      const seenSurface = new Set();
      const candidates = [];
      const targetRank = STAGE_RANK[p.stage] || 2;
      const minLen = p.stage === "xiaoxue" ? 4 : 5;

      for (const raw of rawTokens) {
        const lower = raw.toLowerCase();
        if (lower.length < minLen || STOP_WORDS.has(lower) || seenSurface.has(lower) || existingKeys.has(lower)) {
          continue;
        }
        seenSurface.add(lower);
        const lemmas = getCandidateLemmas(lower);
        let matched = null;
        for (const lem of lemmas) {
          if (STOP_WORDS.has(lem)) {
            matched = null;
            break;
          }
          const hit = dictLookup.get(lem);
          if (hit) {
            matched = hit;
            break;
          }
        }
        if (matched) {
          // Score higher if stage matches or is challenging, and longer words
          let priority = lower.length;
          if (matched.stageRank === targetRank) priority += 6;
          else if (matched.stageRank > targetRank) priority += 4;
          if (matched.ipa) priority += 2;
          candidates.push({ word: lower, ipa: matched.ipa, meaning: matched.meaning, priority });
        }
      }

      candidates.sort((a, b) => b.priority - a.priority);
      const needed = Math.max(0, 10 - existingKeys.size);
      const picked = candidates.slice(0, needed);
      if (picked.length > 0) {
        for (const item of picked) {
          existingDict[item.word] = { ipa: item.ipa, meaning: item.meaning };
        }
        body.dictionary = existingDict;
        dictEnrichedCount++;
      }
    }

    if (Object.keys(body).length > 0) {
      readingUpdates.push({ id: p.id, body });
    }
  }

  if (readingUpdates.length > 0) {
    console.log(`Patching ${readingUpdates.length} reading_passages (${dictEnrichedCount} dictionaries enriched)...`);
    const res = await patchRowsBatch("reading_passages", readingUpdates, 20);
    console.log("reading_passages patched:", res);
  }

  // 6. Generate src/data/shadowing-glossary.ts covering ALL key words in all Shadowing files!
  console.log("Generating src/data/shadowing-glossary.ts from shadowing data files...");
  const shadowFiles = [
    "src/data/speaking-ielts.ts",
    "src/data/speaking-g9-shadow-pack.ts",
    "src/data/speaking-xiaoxue-pack.ts",
    "src/data/speaking-junior-dialogues.ts",
  ];
  const shadowCorpus = shadowFiles
    .map((f) => fs.readFileSync(path.join(ROOT, f), "utf8"))
    .join("\n");

  // Extract English strings inside sentence: "..." or text: "..."
  const sentenceMatches = [
    ...shadowCorpus.matchAll(/(?:sentence|text):\s*"([^"]+)"/g),
  ].map((m) => m[1]);

  const glossary = {};
  for (const sent of sentenceMatches) {
    const tokens = sent.match(/\b[A-Za-z][a-z'-]{3,22}\b/g) || [];
    for (const raw of tokens) {
      const lower = raw.toLowerCase();
      if (lower.length < 4 || STOP_WORDS.has(lower) || glossary[lower]) continue;
      const lemmas = getCandidateLemmas(lower);
      let matched = null;
      for (const lem of lemmas) {
        if (STOP_WORDS.has(lem)) {
          matched = null;
          break;
        }
        const hit = dictLookup.get(lem);
        if (hit) {
          matched = hit;
          break;
        }
      }
      if (matched) {
        // Keep words length >= 5, or length 4 if not super basic
        if (lower.length >= 5 || matched.stageRank >= 2) {
          glossary[lower] = { ipa: matched.ipa, meaning: matched.meaning };
        }
      }
    }
  }

  const sortedGlossary = {};
  for (const k of Object.keys(glossary).sort()) {
    sortedGlossary[k] = glossary[k];
  }

  const tsContent = `// Auto-generated from authoritative Lumina vocabulary bank for Shadowing clickable dashed-underline annotations
export interface ShadowingGlossaryEntry {
  ipa: string;
  meaning: string;
}

export const SHADOWING_GLOSSARY: Record<string, ShadowingGlossaryEntry> = ${JSON.stringify(
    sortedGlossary,
    null,
    2
  )};
`;
  fs.writeFileSync(path.join(ROOT, "src/data/shadowing-glossary.ts"), tsContent, "utf8");
  console.log(`Wrote src/data/shadowing-glossary.ts with ${Object.keys(sortedGlossary).length} key words!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
