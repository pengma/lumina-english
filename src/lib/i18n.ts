import { STAGE_CONFIG } from "@/data/seed";
import type { LearningStage, StageMeta } from "@/types/learning";
import type { StageGrade } from "@/lib/xiaoxue-grade";


export type UiLanguage = "zh" | "en";

export function normalizeUiLanguage(val: unknown, fallback: UiLanguage = "zh"): UiLanguage {
  if (val === "en" || val === "zh") return val;
  return fallback;
}

export function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

export function stripChineseAnnotations(text: string): string {
  return text
    .replace(/（[^）]*[\u4e00-\u9fff][^）]*）/g, "")
    .replace(/\([^)]*[\u4e00-\u9fff][^)]*\)/g, "")
    .replace(/[\u4e00-\u9fff，。、：！？《》【】]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STAGE_META_EN: Record<LearningStage, Omit<StageMeta, "id">> = {
  xiaoxue: {
    label: "Primary",
    subtitle: "Goal: Primary School (Grades 1-6) core vocabulary, basic grammar & skills",
    radarLabel: "Primary Standard",
    vocabBadge: "Primary Vocab",
  },
  zhongkao: {
    label: "Middle",
    subtitle: "Goal: Middle School 1,987 core words + reading detail location practice",
    radarLabel: "Middle School",
    vocabBadge: "Middle Vocab",
  },
  gaokao: {
    label: "High",
    subtitle: "Goal: High School 1,924 advanced words + complex sentence logic",
    radarLabel: "High School",
    vocabBadge: "High Vocab",
  },
  ielts: {
    label: "IELTS",
    subtitle: "Goal: IELTS academic paraphrasing + fast reading location training",
    radarLabel: "IELTS 6.5+ Band",
    vocabBadge: "IELTS Vocab",
  },
};

export function getStageMeta(stage: LearningStage, lang: UiLanguage): StageMeta {
  if (lang === "en") {
    return { id: stage, ...STAGE_META_EN[stage] };
  }
  return STAGE_CONFIG[stage];
}

export const STAGE_GRADE_LABELS_EN: Record<StageGrade, string> = {
  1: "Grade 1",
  2: "Grade 2",
  3: "Grade 3",
  4: "Grade 4",
  5: "Grade 5",
  6: "Grade 6",
  7: "Grade 7",
  8: "Grade 8",
  9: "Grade 9",
  10: "Grade 10 (Senior 1)",
  11: "Grade 11 (Senior 2)",
  12: "Grade 12 (Senior 3)",
};

export function getGradeLabel(grade: StageGrade, lang: UiLanguage): string {
  if (lang === "en") return STAGE_GRADE_LABELS_EN[grade];
  const zh: Record<StageGrade, string> = {
    1: "一年级",
    2: "二年级",
    3: "三年级",
    4: "四年级",
    5: "五年级",
    6: "六年级",
    7: "七年级",
    8: "八年级",
    9: "九年级",
    10: "高一",
    11: "高二",
    12: "高三",
  };
  return zh[grade];
}

const GRAMMAR_CATEGORY_EN: Record<string, string> = {
  全部类型: "All Topics",
  定语从句: "Attributive Clause",
  宾语从句: "Object Clause",
  状语从句: "Adverbial Clause",
  名词性从句: "Noun Clause",
  时态与语态: "Tense & Voice",
  动词时态: "Verb Tenses",
  被动语态: "Passive Voice",
  非谓语动词: "Non-finite Verbs",
  虚拟语气: "Subjunctive Mood",
  情态动词: "Modal Verbs",
  介词与连词: "Prepositions & Conjunctions",
  介词与冠词: "Prepositions & Articles",
  冠词与代词: "Articles & Pronouns",
  名词与冠词: "Nouns & Articles",
  代词与数词: "Pronouns & Numerals",
  数词与冠词: "Numerals & Articles",
  主谓一致: "Subject-Verb Agreement",
  倒装与强调: "Inversion & Emphasis",
  特殊句式: "Special Sentences",
  特殊句式与情态动词: "Special Sentences & Modals",
  情态动词与句式: "Modals & Sentence Patterns",
  情态动词与特殊句式: "Modals & Special Sentences",
  词法与固定搭配: "Word Usage & Collocations",
  形容词与副词: "Adjectives & Adverbs",
  形容词比较级: "Comparatives",
  比较级与最高级: "Comparatives & Superlatives",
  一般现在时: "Simple Present",
  一般过去时: "Simple Past",
  一般将来时: "Simple Future",
  现在进行时: "Present Continuous",
  现在完成时: "Present Perfect",
  过去进行时: "Past Continuous",
  过去完成时: "Past Perfect",
  名词单复数: "Plural Nouns",
  基础介词: "Basic Prepositions",
  基础句型: "Basic Sentences",
  Be动词与代词: "Be-Verbs & Pronouns",
  代词与be动词: "Pronouns & Be-Verbs",
  "There be 句型": "There Be Structure",
  连词与从句: "Conjunctions & Clauses",
  动词与动词短语: "Verbs & Phrasal Verbs",
  反意疑问句: "Tag Questions",
  感叹句: "Exclamations",
  祈使句: "Imperatives",
  倒装句: "Inversion",
  强调句: "Emphasis",
};

export function formatGrammarCategory(category: string, lang: UiLanguage): string {
  if (lang === "zh") return category;
  if (GRAMMAR_CATEGORY_EN[category]) return GRAMMAR_CATEGORY_EN[category];
  if (!hasChinese(category)) return category;
  return translateGrammarPhrase(category) || "Grammar Topic";
}

const GRAMMAR_PHRASE_MAP: Array<[string, string]> = [
  ["一般将来时与情态动词", "Simple Future & Modals"],
  ["现在完成进行时", "Present Perfect Continuous"],
  ["非限制性定语从句", "Non-defining Relative Clause"],
  ["整句非限制性定语从句", "Sentential Relative Clause"],
  ["省略 If 的虚拟倒装", "Inverted Conditional (Omitted If)"],
  ["独立主格与伴随结果", "Participle Clause of Result"],
  ["介词+关系代词", "Preposition + Relative Pronoun"],
  ["过去分词作状语", "Past Participle Adverbial"],
  ["现在分词作状语", "Present Participle Adverbial"],
  ["过去时间状语", "Past Time Adverbials"],
  ["第三人称单数", "3rd Person Singular"],
  ["条件状语从句", "Conditional Clause"],
  ["让步状语从句", "Concessive Clause"],
  ["时间状语从句", "Time Clause"],
  ["原因状语从句", "Reason Clause"],
  ["目的状语从句", "Purpose Clause"],
  ["结果状语从句", "Result Clause"],
  ["比较级与最高级", "Comparatives & Superlatives"],
  ["与过去事实相反", "Unreal Past Conditional"],
  ["与现在事实相反", "Unreal Present Conditional"],
  ["与将来事实相反", "Unreal Future Conditional"],
  ["动名词作宾语", "Gerund as Object"],
  ["不定式作宾语", "Infinitive as Object"],
  ["指人关系代词", "Relative Pronoun (People)"],
  ["让步与对比衔接", "Concession & Contrast"],
  ["一般疑问句", "Yes/No Questions"],
  ["特殊疑问句", "Wh-Questions"],
  ["反意疑问句", "Tag Questions"],
  ["Be动词用法", "Be-Verb Usage"],
  ["同位语从句", "Appositive Clause"],
  ["名词性从句", "Noun Clause"],
  ["主语从句", "Subject Clause"],
  ["表语从句", "Predicative Clause"],
  ["定语从句", "Attributive Clause"],
  ["宾语从句", "Object Clause"],
  ["状语从句", "Adverbial Clause"],
  ["非谓语动词", "Non-finite Verbs"],
  ["现在完成时", "Present Perfect"],
  ["一般现在时", "Simple Present"],
  ["一般过去时", "Simple Past"],
  ["一般将来时", "Simple Future"],
  ["现在进行时", "Present Continuous"],
  ["过去进行时", "Past Continuous"],
  ["过去完成时", "Past Perfect"],
  ["将来进行时", "Future Continuous"],
  ["被动与完成", "Passive & Perfect"],
  ["被动语态", "Passive Voice"],
  ["虚拟语气", "Subjunctive Mood"],
  ["情态动词", "Modal Verbs"],
  ["部分倒装", "Partial Inversion"],
  ["完全倒装", "Full Inversion"],
  ["主谓一致", "Subject-Verb Agreement"],
  ["主将从现", "Main Future, Sub Present"],
  ["延续性动词", "Durative Verbs"],
  ["短暂性动词", "Momentary Verbs"],
  ["否定推测", "Negative Deduction"],
  ["肯定推测", "Positive Deduction"],
  ["固定搭配", "Fixed Collocations"],
  ["陈述语序", "Declarative Word Order"],
  ["不定冠词", "Indefinite Articles"],
  ["定冠词", "Definite Article"],
  ["零冠词", "Zero Article"],
  ["就近原则", "Proximity Principle"],
  ["感叹句", "Exclamations"],
  ["祈使句", "Imperatives"],
  ["倒装句", "Inversion"],
  ["强调句", "Emphasis"],
  ["关系代词", "Relative Pronouns"],
  ["关系副词", "Relative Adverbs"],
  ["比较级", "Comparatives"],
  ["最高级", "Superlatives"],
  ["的标志", "Marker"],
  ["引导", "Clause"],
  ["与", " & "],
  ["的", " "],
];

function translateGrammarPhrase(raw: string): string {
  let result = raw.trim();
  for (const [zh, en] of GRAMMAR_PHRASE_MAP) {
    if (result.includes(zh)) {
      result = result.split(zh).join(en);
    }
  }
  result = stripChineseAnnotations(result).replace(/\s+/g, " ").trim();
  return result;
}

export function formatGrammarTopic(topic: string, category: string, lang: UiLanguage): string {
  if (lang === "zh") return topic;
  if (!hasChinese(topic)) return topic;

  const parts = topic
    .split("·")
    .map((p) => translateGrammarPhrase(p))
    .filter((p) => p && !hasChinese(p));

  if (parts.length > 0) {
    return parts.join(" · ");
  }
  return category ? formatGrammarCategory(category, "en") : "Grammar Practice";
}

const READING_QUESTION_TYPE_EN: Record<string, string> = {
  细节理解题: "Detail",
  细节题: "Detail",
  主旨大意题: "Main Idea",
  主旨题: "Main Idea",
  推理判断题: "Inference",
  推理题: "Inference",
  词义猜测题: "Vocabulary",
  词义题: "Vocabulary",
  标题归纳题: "Best Title",
  写作意图题: "Author's Purpose",
  态度观点题: "Attitude & Tone",
  文章出处题: "Passage Source",
  段落大意题: "Paragraph Main Idea",
  判断正误题: "True / False",
  句子还原题: "Sentence Insertion",
  指代题: "Reference",
};

export function formatReadingQuestionType(type: string, lang: UiLanguage): string {
  if (lang === "zh") return type;
  if (READING_QUESTION_TYPE_EN[type]) return READING_QUESTION_TYPE_EN[type];
  if (!hasChinese(type)) return type;
  if (type.includes("细节")) return "Detail";
  if (type.includes("主旨") || type.includes("大意")) return "Main Idea";
  if (type.includes("推理") || type.includes("推断")) return "Inference";
  if (type.includes("词义")) return "Vocabulary";
  if (type.includes("标题")) return "Best Title";
  if (type.includes("意图") || type.includes("目的")) return "Author's Purpose";
  if (type.includes("态度") || type.includes("观点")) return "Attitude & Tone";
  if (type.includes("判断")) return "True / False";
  return "Comprehension";
}

const STAGE_READING_KICKER_EN: Record<LearningStage, string> = {
  xiaoxue: "Primary Reading",
  zhongkao: "Middle School Reading",
  gaokao: "High School Reading",
  ielts: "IELTS Academic Reading",
};

export function formatReadingKicker(kicker: string, stage: LearningStage, lang: UiLanguage): string {
  if (lang === "zh") return kicker;
  if (!hasChinese(kicker)) return kicker;

  const parts = kicker.split("·").map((p) => p.trim());
  const englishParts = parts
    .map((p) => {
      if (!hasChinese(p)) return p;
      if (p.includes("雅思")) return "IELTS Academic";
      if (p.includes("高中") || p.includes("高考")) return "High School Reading";
      if (p.includes("初中") || p.includes("中考")) return "Middle School Reading";
      if (p.includes("小学")) return "Primary Reading";
      return "";
    })
    .filter(Boolean);

  if (englishParts.length > 0) {
    return Array.from(new Set(englishParts)).join(" · ");
  }
  return STAGE_READING_KICKER_EN[stage];
}

const STAGE_LISTENING_TOPIC_EN: Record<LearningStage, string> = {
  xiaoxue: "Primary Listening",
  zhongkao: "Middle School Listening",
  gaokao: "High School Listening",
  ielts: "IELTS Listening",
};

const LISTENING_SUBTOPIC_EN: Record<string, string> = {
  周末出游与计划: "Weekend Outings & Plans",
  校园学科与作息: "School Subjects & Schedule",
  天气与四季: "Weather & Four Seasons",
  校园活动与计划: "Campus Activities & Plans",
  公共服务与规则: "Public Services & Rules",
  日常饮食: "Daily Meals",
  问路与交通: "Directions & Transport",
  户外与健康: "Outdoors & Health",
  校园辩论: "School Debate",
  社会实践: "Social Practice",
  会员注册信息: "Membership Registration",
  学术讨论: "Academic Discussion",
};

export function formatListeningTopic(topic: string, stage: LearningStage, lang: UiLanguage): string {
  if (lang === "zh") return topic;
  if (!hasChinese(topic)) return topic;

  const parts = topic.split("·").map((p) => p.trim());
  const mapped = parts
    .map((p) => {
      if (!hasChinese(p)) return p;
      if (LISTENING_SUBTOPIC_EN[p]) return LISTENING_SUBTOPIC_EN[p];
      if (p.includes("雅思")) return "IELTS Listening";
      if (p.includes("高中") || p.includes("高考")) return "High School Listening";
      if (p.includes("初中") || p.includes("中考")) return "Middle School Listening";
      if (p.includes("小学")) return "Primary Listening";
      return "";
    })
    .filter(Boolean);

  if (mapped.length > 0) {
    return Array.from(new Set(mapped)).join(" · ");
  }
  return STAGE_LISTENING_TOPIC_EN[stage];
}

const GRADE_UNIT_TERM_MAP: Array<[string, string]> = [
  ["西安小学启蒙", "Primary Starter"],
  ["陕旅版", "Shaanxi Ed."],
  ["人教版", "PEP Ed."],
  ["小学一年级上册", "Grade 1 Vol. 1"],
  ["小学一年级下册", "Grade 1 Vol. 2"],
  ["小学二年级上册", "Grade 2 Vol. 1"],
  ["小学二年级下册", "Grade 2 Vol. 2"],
  ["小学三年级上册", "Grade 3 Vol. 1"],
  ["小学三年级下册", "Grade 3 Vol. 2"],
  ["小学四年级上册", "Grade 4 Vol. 1"],
  ["小学四年级下册", "Grade 4 Vol. 2"],
  ["小学五年级上册", "Grade 5 Vol. 1"],
  ["小学五年级下册", "Grade 5 Vol. 2"],
  ["小学六年级上册", "Grade 6 Vol. 1"],
  ["小学六年级下册", "Grade 6 Vol. 2"],
  ["一年级上册", "Grade 1 Vol. 1"],
  ["一年级下册", "Grade 1 Vol. 2"],
  ["二年级上册", "Grade 2 Vol. 1"],
  ["二年级下册", "Grade 2 Vol. 2"],
  ["三年级上册", "Grade 3 Vol. 1"],
  ["三年级下册", "Grade 3 Vol. 2"],
  ["四年级上册", "Grade 4 Vol. 1"],
  ["四年级下册", "Grade 4 Vol. 2"],
  ["五年级上册", "Grade 5 Vol. 1"],
  ["五年级下册", "Grade 5 Vol. 2"],
  ["六年级上册", "Grade 6 Vol. 1"],
  ["六年级下册", "Grade 6 Vol. 2"],
  ["初中七年级上册", "Grade 7 Vol. 1"],
  ["初中七年级下册", "Grade 7 Vol. 2"],
  ["初中八年级上册", "Grade 8 Vol. 1"],
  ["初中八年级下册", "Grade 8 Vol. 2"],
  ["初中九年级全一册", "Grade 9 Full Vol."],
  ["高中必修一（高一）", "Compulsory 1 (Grade 10)"],
  ["高中必修二（高一）", "Compulsory 2 (Grade 10)"],
  ["高中必修三（高一）", "Compulsory 3 (Grade 10)"],
  ["高中必修四（高二）", "Compulsory 4 (Grade 11)"],
  ["高中必修五（高二）", "Compulsory 5 (Grade 11)"],
  ["高中选修六（高二）", "Elective 6 (Grade 11)"],
  ["高中选修七（高二）", "Elective 7 (Grade 11)"],
  ["高中选修八（高三）", "Elective 8 (Grade 12)"],
  ["高中选修九（高三）", "Elective 9 (Grade 12)"],
  ["高中选修十（高三）", "Elective 10 (Grade 12)"],
  ["高中选修十一（高三）", "Elective 11 (Grade 12)"],
  ["问候", "Greetings"],
  ["数字与颜色", "Numbers & Colors"],
  ["文具与教室", "Stationery & Classroom"],
  ["水果与食物", "Fruits & Food"],
  ["动物朋友", "Animal Friends"],
  ["身体与家庭", "Body & Family"],
  ["玩具与动作", "Toys & Actions"],
  ["职业与校园", "Jobs & School"],
  ["农场与餐食", "Farm & Meals"],
  ["一日三餐", "Daily Meals"],
  ["星期与学科", "Days & Subjects"],
  ["校园与场所", "Campus & Places"],
  ["天气与四季", "Weather & Seasons"],
  ["四季与月份", "Seasons & Months"],
  ["月份与节日", "Months & Festivals"],
  ["运动与爱好", "Sports & Hobbies"],
  ["日常生活", "Daily Life"],
  ["购物与交通", "Shopping & Transport"],
  ["交通与问路", "Transport & Directions"],
  ["保护地球", "Protect the Earth"],
  ["健康生活", "Healthy Living"],
  ["情绪与感受", "Emotions & Feelings"],
  ["旅行与历史文化", "Travel & Culture"],
  ["职业与梦想", "Careers & Dreams"],
  ["时间与过去时", "Time & Past Tense"],
  ["频度副词", "Adverbs of Frequency"],
];

export function formatGradeUnitLabel(raw: string, stage: LearningStage, lang: UiLanguage): string {
  if (lang === "zh") return raw;
  if (!hasChinese(raw)) return raw;

  let text = raw;
  for (const [zh, en] of GRADE_UNIT_TERM_MAP) {
    if (text.includes(zh)) {
      text = text.split(zh).join(en);
    }
  }
  text = stripChineseAnnotations(text).replace(/\s*·\s*$/, "").trim();
  if (text && !hasChinese(text)) return text;

  return STAGE_META_EN[stage].vocabBadge;
}

const ORAL_BADGE_MAP: Array<[string, string]> = [
  ["小学一年级", "Primary Grade 1"],
  ["小学二年级", "Primary Grade 2"],
  ["小学三年级", "Primary Grade 3"],
  ["小学四年级", "Primary Grade 4"],
  ["小学五年级", "Primary Grade 5"],
  ["小学六年级", "Primary Grade 6"],
  ["信息捕捉", "Info Capture"],
  ["打招呼与朋友", "Greetings & Friends"],
  ["颜色与食物", "Colors & Food"],
  ["家庭成员", "Family Members"],
  ["玩具与运动", "Toys & Sports"],
  ["我的房间", "My Room"],
  ["天气与穿衣", "Weather & Clothes"],
  ["校园课程", "School Subjects"],
  ["周末去哪儿", "Weekend Places"],
  ["四季与月份", "Seasons & Months"],
  ["运动与爱好", "Sports & Hobbies"],
  ["环保与健康", "Earth & Health"],
  ["旅行与梦想", "Travel & Dreams"],
  ["跟读", "Shadowing"],
  ["题卡", "Cue Card"],
  ["人教九年级全一册", "PEP Grade 9"],
  ["人教九年级", "PEP Grade 9"],
  ["人教九上", "PEP Grade 9 Vol. 1"],
  ["人教九下", "PEP Grade 9 Vol. 2"],
  ["人教八上", "PEP Grade 8 Vol. 1"],
  ["人教八下", "PEP Grade 8 Vol. 2"],
  ["人教七上", "PEP Grade 7 Vol. 1"],
  ["人教七下", "PEP Grade 7 Vol. 2"],
  ["人教版", "PEP Ed."],
  ["中考高频", "Middle School Core"],
  ["中考冲刺", "Middle School Exam"],
  ["中考口语", "Middle School Speaking"],
  ["中考", "Middle School"],
  ["雅思高频", "IELTS Core"],
  ["雅思口语", "IELTS Speaking"],
  ["雅思听力", "IELTS Listening"],
  ["雅思", "IELTS"],
  ["人物介绍", "People"],
  ["校园学科", "School Subjects"],
  ["日常作息", "Daily Routine"],
  ["动物与自然", "Animals & Nature"],
  ["家庭周末", "Family & Weekend"],
  ["美食文化", "Food & Culture"],
  ["学习方法", "Study Methods"],
  ["传统节日", "Festivals"],
  ["问路礼貌", "Polite Directions"],
  ["个人成长", "Personal Growth"],
  ["中国制造", "Made in China"],
  ["科技发明", "Inventions"],
  ["家规与成长", "Rules & Growth"],
  ["推理猜测", "Deduction"],
  ["音乐与艺术", "Music & Arts"],
  ["跨文化礼仪", "Cultural Customs"],
  ["情绪与心态", "Emotions & Mindset"],
  ["意外经历", "Unexpected Events"],
  ["环境保护", "Environment"],
  ["毕业回忆", "School Memories"],
  ["校园生活", "Campus Life"],
  ["志愿服务", "Volunteering"],
  ["健康生活", "Healthy Living"],
  ["运动与健康", "Sports & Health"],
  ["旅行体验", "Travel"],
  ["科技生活", "Technology"],
  ["阅读与电影", "Books & Movies"],
  ["梦想与未来", "Future & Dreams"],
  ["社区活动", "Community"],
  ["日常对话", "Daily Dialogue"],
  ["七年级", "Grade 7"],
  ["八年级", "Grade 8"],
  ["九年级", "Grade 9"],
  ["高一", "Grade 10"],
  ["高二", "Grade 11"],
  ["高三", "Grade 12"],
  ["高中", "High School"],
  ["角色对练", "Roleplay Practice"],
  ["日常点餐", "Ordering Food"],
  ["校园学习", "Campus Study"],
  ["旅游问路", "Travel Directions"],
  ["酒店入住", "Hotel Check-in"],
  ["酒店服务", "Hotel Service"],
  ["高铁出行", "Train Travel"],
  ["日常购物", "Daily Shopping"],
  ["学习合作", "Study Teamwork"],
  ["国际机场", "International Airport"],
  ["酒店礼宾", "Hotel Concierge"],
  ["中考备考", "Exam Prep"],
  ["绿色生活", "Green Living"],
  ["动物", "Animals"],
  ["家庭", "Family"],
  ["教室", "Classroom"],
  ["数字", "Numbers"],
  ["水果", "Fruits"],
  ["玩具", "Toys"],
  ["颜色", "Colors"],
  ["食物", "Food"],
  ["天气", "Weather"],
  ["爱好", "Hobbies"],
  ["校园", "Campus"],
  ["运动", "Sports"],
  ["音乐", "Music"],
  ["购物", "Shopping"],
  ["环保", "Eco"],
  ["阅读", "Reading"],
  ["旅行", "Travel"],
  ["酒店", "Hotel"],
  ["礼貌", "Politeness"],
  ["朋友", "Friends"],
  ["健康", "Health"],
  ["商务对话", "Business"],
  ["商务出行", "Business Travel"],
  ["商务", "Business"],
  ["前台接待", "Reception"],
  ["自我介绍", "Introduction"],
  ["电话沟通", "Phone Call"],
  ["会议安排", "Meetings"],
  ["办公协作", "Office Teamwork"],
  ["产品咨询", "Product Info"],
  ["订单确认", "Order Confirm"],
  ["日常请假", "Sick Leave"],
  ["客户关怀", "Client Care"],
  ["价格沟通", "Pricing"],
  ["售后处理", "After-Sales"],
  ["进度汇报", "Progress Update"],
  ["改期沟通", "Rescheduling"],
  ["展会交流", "Trade Fair"],
  ["物流追踪", "Logistics"],
  ["求职面试", "Interview"],
  ["财务报销", "Reimbursement"],
  ["技术支持", "IT Support"],
  ["团队头脑风暴", "Brainstorming"],
  ["方案提案", "Proposal"],
  ["合同条款", "Contract Terms"],
  ["交付延期", "Delivery Delay"],
  ["客户反馈", "Client Feedback"],
  ["跨部门协作", "Cross-Team"],
  ["客户续约", "Renewal"],
  ["数据汇报", "Sales Report"],
  ["外宾接待", "Company Tour"],
  ["预算讨论", "Budget"],
  ["会议总结", "Meeting Wrap-up"],
  ["生活服务", "Daily Services"],
  ["生活技能", "Life Skills"],
  ["生活礼仪", "Etiquette"],
  ["日常生活", "Daily Life"],
  ["旅游体验", "Travel Experience"],
  ["交通出行", "Transport"],
];

export function formatOralUnitBadge(raw: string, lang: UiLanguage): string {
  if (lang === "zh") return raw;
  if (!hasChinese(raw)) return raw;
  let text = raw;
  for (const [zh, en] of ORAL_BADGE_MAP) {
    if (text.includes(zh)) {
      text = text.split(zh).join(en);
    }
  }
  text = stripChineseAnnotations(text)
    .replace(/\s*·\s*·\s*/g, " · ")
    .replace(/^\s*·\s*|\s*·\s*$/g, "")
    .trim();
  if (text && !hasChinese(text)) return text;
  return "Speaking & Listening";
}

const ADMIN_MODULE_EN: Record<string, string> = {
  单词: "Vocab",
  语法: "Grammar",
  阅读: "Reading",
  听力: "Listening",
  口语: "Speaking",
};

export function formatAdminModuleName(name: string, lang: UiLanguage): string {
  if (lang === "zh") return name;
  return ADMIN_MODULE_EN[name] ?? (hasChinese(name) ? "Module" : name);
}

const API_ERROR_EN_MAP: Array<[RegExp, string]> = [
  [/未登录/i, "Please sign in first."],
  [/无权访问管理后台|无权执行管理员操作/i, "Admin permission is required."],
  [/服务端.*Supabase.*配置|SUPABASE_SERVICE_ROLE_KEY/i, "Server authentication configuration is incomplete."],
  [/用户名长度需在/i, "Username must be between 2 and 30 characters."],
  [/用户名不能包含空格/i, "Username cannot contain spaces or '@' symbols."],
  [/已被注册/i, "This username is already taken. Please choose another."],
  [/未找到用户名/i, "Account not found. Please check your username."],
  [/未找到目标用户/i, "Target user not found."],
  [/两次输入的.*密码不一致/i, "Passwords do not match."],
  [/仅允许纯数字或字母与数字组合/i, "Password must be at least 6 letters or numbers."],
  [/不能仍为重置后的初始密码/i, "New password cannot be the default reset password (888888)."],
  [/请输入当前密码/i, "Please enter your current password."],
  [/当前密码不正确/i, "Current password is incorrect."],
  [/密保问题长度|请选择或输入.*密保问题/i, "Security question must be between 2 and 60 characters."],
  [/密保答案长度|请输入.*密保答案/i, "Security answer must be between 1 and 50 characters."],
  [/尚未设置密保问题/i, "This account does not have a security question configured."],
  [/密保答案不正确/i, "Security answer is incorrect. Please try again."],
  [/未配置\s*AI_API_KEY/i, "AI_API_KEY is not configured on the server."],
  [/AI 返回.*格式异常/i, "AI returned an unexpected format. Please try again."],
  [/AI 生成.*失败/i, "AI generation failed. Please try again."],
  [/当前翻译不可用|翻译.*失败/i, "Translation service is currently unavailable."],
];

export function localizeApiError(
  raw: string | undefined | null,
  lang: UiLanguage,
  fallbackEn: string,
  fallbackZh?: string
): string {
  const msg = (raw || "").trim();
  if (lang === "zh") return msg || fallbackZh || fallbackEn;
  if (!msg) return fallbackEn;
  for (const [pattern, enText] of API_ERROR_EN_MAP) {
    if (pattern.test(msg)) return enText;
  }
  return hasChinese(msg) ? fallbackEn : msg;
}
