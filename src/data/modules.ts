import type { LearningStage } from "@/types/learning";

export interface GrammarQuestion {
  id: string;
  stage: LearningStage;
  category: string;
  topic: string;
  sentenceParts: { text: string; role?: "subject" | "verb" | "clause" | "blank" }[];
  options: string[];
  answer: number;
  rule: string;
  explanation: string;
  ieltsUpgrade: string;
}

export interface ListeningLine {
  id: number;
  speaker: string;
  text: string;
  zh: string;
  blankWord: string;
}

export interface ListeningItem {
  id: string;
  stage: LearningStage;
  title: string;
  topic: string;
  lines: ListeningLine[];
}

export interface SpeakingScenario {
  id: string;
  stage: LearningStage;
  title: string;
  role: string;
  description: string;
  opening: string;
  hints: string[];
}

export const GRAMMAR_QUESTIONS: GrammarQuestion[] = [
  // ================= 初中（zhongkao） =================
  {
    id: "zk-g1",
    stage: "zhongkao",
    category: "定语从句",
    topic: "定语从句 · 关系代词",
    sentenceParts: [
      { text: "The library ", role: "subject" },
      { text: "", role: "blank" },
      { text: " we visited yesterday has over ten thousand English books.", role: "clause" },
    ],
    options: ["which", "who", "where", "what"],
    answer: 0,
    rule: "先行词为物且在从句中作宾语时，用 which / that，不可用 where。",
    explanation: "从句谓语 visited 是及物动词，缺少宾语，因此选关系代词 which（也可省略），而不是关系副词 where。",
    ieltsUpgrade: "The municipal library, which houses over 10,000 volumes, serves as a vital study hub.",
  },
  {
    id: "zk-g2",
    stage: "zhongkao",
    category: "定语从句",
    topic: "定语从句 · 指人关系代词",
    sentenceParts: [
      { text: "The volunteer ", role: "subject" },
      { text: "", role: "blank" },
      { text: " helped the elderly cross the street is my neighbor.", role: "clause" },
    ],
    options: ["which", "who", "whom", "whose"],
    answer: 1,
    rule: "先行词为人且在定语从句中作主语时，用关系代词 who 或 that。",
    explanation: "先行词 The volunteer 指人，从句缺少主语，故填 who；whom 只能作宾语，whose 表所属。",
    ieltsUpgrade: "Community volunteers who dedicate their weekends to local care deserve wide recognition.",
  },
  {
    id: "zk-g3",
    stage: "zhongkao",
    category: "时态与语态",
    topic: "现在完成时 · 延续性动词",
    sentenceParts: [
      { text: "My cousin ", role: "subject" },
      { text: "", role: "blank" },
      { text: " in Singapore for three years since 2023.", role: "clause" },
    ],
    options: ["has arrived", "has lived", "lived", "is living"],
    answer: 1,
    rule: "for + 一段时间 / since + 过去时间点，需搭配现在完成时 + 延续性动词。",
    explanation: "arrive 是短暂性动词，不能与 for three years 连用；live 是延续性动词，搭配 has lived。",
    ieltsUpgrade: "I have been living in this neighborhood for roughly three years.",
  },
  {
    id: "zk-g4",
    stage: "zhongkao",
    category: "时态与语态",
    topic: "被动语态 · 一般过去时",
    sentenceParts: [
      { text: "These pocket parks ", role: "subject" },
      { text: "", role: "blank" },
      { text: " into green spaces for local families last year.", role: "clause" },
    ],
    options: ["turned", "were turned", "are turned", "have turned"],
    answer: 1,
    rule: "主语与动词为被动关系且时间状语为过去时间（last year）时，用 was/were + 过去分词。",
    explanation: "parks 与 turn into 是被动关系，且有 last year，故使用一般过去时的被动语态 were turned。",
    ieltsUpgrade: "Vacant lots were transformed into accessible community gardens.",
  },
  {
    id: "zk-g5",
    stage: "zhongkao",
    category: "非谓语动词",
    topic: "非谓语动词 · 固定搭配",
    sentenceParts: [
      { text: "Our teacher encourages us ", role: "subject" },
      { text: "", role: "blank" },
      { text: " at least one short English article every evening.", role: "clause" },
    ],
    options: ["read", "reading", "to read", "reads"],
    answer: 2,
    rule: "encourage sb. to do sth. 表示“鼓励某人做某事”，接动词不定式。",
    explanation: "中考高频句型 encourage / advise / allow + sb. + to do sth.，固定用不定式 to read。",
    ieltsUpgrade: "Students are strongly encouraged to engage with authentic reading materials daily.",
  },
  {
    id: "zk-g6",
    stage: "zhongkao",
    category: "非谓语动词",
    topic: "非谓语动词 · 动名词作宾语",
    sentenceParts: [
      { text: "Tom practices ", role: "subject" },
      { text: "", role: "blank" },
      { text: " English dialogues with his partner for twenty minutes daily.", role: "clause" },
    ],
    options: ["speak", "to speak", "speaking", "spoke"],
    answer: 2,
    rule: "practice / enjoy / finish / mind 等动词后固定接动名词（doing）作宾语。",
    explanation: "practice doing sth. 表示“练习做某事”，不能接不定式 to speak。",
    ieltsUpgrade: "Consistent oral practice is essential for building spontaneous fluency.",
  },
  {
    id: "zk-g7",
    stage: "zhongkao",
    category: "状语从句",
    topic: "条件状语从句 · 主将从现",
    sentenceParts: [
      { text: "You will make steady progress if you ", role: "subject" },
      { text: "", role: "blank" },
      { text: " fifteen minutes reviewing words daily.", role: "clause" },
    ],
    options: ["will spend", "spent", "spend", "are spending"],
    answer: 2,
    rule: "if 引导的条件状语从句遵循“主将从现”原则。",
    explanation: "主句用一般将来时 will make，if 条件从句必须用一般现在时 spend 表示将来条件。",
    ieltsUpgrade: "Should students dedicate 15 minutes daily, measurable gains will follow.",
  },
  {
    id: "zk-g8",
    stage: "zhongkao",
    category: "状语从句",
    topic: "让步状语从句 · though 与 but",
    sentenceParts: [
      { text: " ", role: "subject" },
      { text: "", role: "blank" },
      { text: " the math problem was difficult, she worked it out on her own.", role: "clause" },
    ],
    options: ["Although", "Because", "Unless", "Until"],
    answer: 0,
    rule: "although / though 引导让步状语从句，表示“虽然……”，且不可与 but 连用。",
    explanation: "前半句“题目很难”与后半句“她独立解了出来”构成转折让步关系，选 Although。",
    ieltsUpgrade: "Despite the complexity of the task, she managed to resolve it independently.",
  },
  {
    id: "zk-g9",
    stage: "zhongkao",
    category: "宾语从句",
    topic: "宾语从句 · 陈述语序",
    sentenceParts: [
      { text: "Could you tell me ", role: "subject" },
      { text: "", role: "blank" },
      { text: " for the school science fair?", role: "clause" },
    ],
    options: ["when will the bus leave", "when the bus will leave", "when did the bus leave", "the bus will leave when"],
    answer: 1,
    rule: "宾语从句必须使用“引导词 + 主语 + 谓语”的陈述语序。",
    explanation: "Could you tell me 是委婉请求（非过去时），从句描述即将发生的安排用一般将来时陈述语序。",
    ieltsUpgrade: "I was wondering if you could let me know when the shuttle departs.",
  },
  {
    id: "zk-g10",
    stage: "zhongkao",
    category: "宾语从句",
    topic: "宾语从句 · if/whether 引导",
    sentenceParts: [
      { text: "I don't know ", role: "subject" },
      { text: "", role: "blank" },
      { text: " he will join the reading club or not.", role: "clause" },
    ],
    options: ["that", "whether", "what", "which"],
    answer: 1,
    rule: "与 or not 直接搭配或在句首表示“是否”时，只能用 whether，不能用 if。",
    explanation: "句末出现 or not，表达“是否会加入”，应选 whether。",
    ieltsUpgrade: "It remains uncertain whether he will participate in the upcoming seminar.",
  },
  {
    id: "zk-g11",
    stage: "zhongkao",
    category: "特殊句式与情态动词",
    topic: "情态动词 · 否定推测",
    sentenceParts: [
      { text: "The light in the classroom is off. Mr. Wang ", role: "subject" },
      { text: "", role: "blank" },
      { text: " be inside.", role: "clause" },
    ],
    options: ["mustn't", "can't", "needn't", "shouldn't"],
    answer: 1,
    rule: "表示有把握的否定推测“不可能”，用 can't；mustn't 表示“禁止”。",
    explanation: "教室灯灭了，推测王老师“不可能”在里面，用 can't。",
    ieltsUpgrade: "Given that the lights are switched off, he cannot possibly be in the office.",
  },
  {
    id: "zk-g12",
    stage: "zhongkao",
    category: "特殊句式与情态动词",
    topic: "感叹句 · What 与 How",
    sentenceParts: [
      { text: " ", role: "subject" },
      { text: "", role: "blank" },
      { text: " useful advice our English teacher gave us yesterday!", role: "clause" },
    ],
    options: ["How", "What", "What a", "How a"],
    answer: 1,
    rule: "advice 为不可数名词，感叹句中心词是不可数名词时用 What + 形容词 + 不可数名词。",
    explanation: "advice 不可数，不能加不定冠词 a，故用 What。",
    ieltsUpgrade: "How remarkably practical her recommendations turned out to be!",
  },

  // ================= 高中（gaokao） =================
  {
    id: "gk-g1",
    stage: "gaokao",
    category: "定语从句",
    topic: "非限制性定语从句 · 介词+关系代词",
    sentenceParts: [
      { text: "The research team built a solar model, ", role: "subject" },
      { text: "", role: "blank" },
      { text: " efficiency amazed every judge at the fair.", role: "clause" },
    ],
    options: ["which", "whose", "that", "where"],
    answer: 1,
    rule: "关系代词在从句中作定语修饰名词（efficiency）时，无论指人或指物均用 whose。",
    explanation: "whose efficiency = the model's efficiency，表示所属关系，that 不能用于非限制性定语从句。",
    ieltsUpgrade: "The team engineered a photovoltaic prototype whose conversion rate exceeded expectations.",
  },
  {
    id: "gk-g2",
    stage: "gaokao",
    category: "非谓语动词",
    topic: "过去分词作状语 · 被动与完成",
    sentenceParts: [
      { text: " ", role: "subject" },
      { text: "", role: "blank" },
      { text: " in deep thought, he didn't notice the bell ringing.", role: "clause" },
    ],
    options: ["Losing", "Lost", "To lose", "Having lost"],
    answer: 1,
    rule: "be lost in thought（陷入沉思）作状语时省略 be 动词，直接用过去分词 Lost。",
    explanation: "主语 he 与 lose 构成固定状态短语 be lost in，作原因/伴随状语用过去分词 Lost。",
    ieltsUpgrade: "Absorbed in solving the equation, he completely overlooked the passing time.",
  },
  {
    id: "gk-g3",
    stage: "gaokao",
    category: "特殊句式与情态动词",
    topic: "部分倒装 · Only + 状语",
    sentenceParts: [
      { text: "Only by practicing consistently ", role: "subject" },
      { text: "", role: "blank" },
      { text: " overcome stage fright when speaking English.", role: "clause" },
    ],
    options: ["you can", "can you", "did you", "you will"],
    answer: 1,
    rule: "Only + 状语（介词短语/副词/状语从句）置于句首时，主句需部分倒装。",
    explanation: "Only by practicing consistently 位于句首，主句将情态动词 can 提到主语 you 之前。",
    ieltsUpgrade: "Only through sustained exposure can learners internalize natural collocations.",
  },
  {
    id: "gk-g4",
    stage: "gaokao",
    category: "特殊句式与情态动词",
    topic: "虚拟语气 · 与过去事实相反",
    sentenceParts: [
      { text: "If she had checked the timetable earlier, she ", role: "subject" },
      { text: "", role: "blank" },
      { text: " the morning train.", role: "clause" },
    ],
    options: ["wouldn't miss", "didn't miss", "wouldn't have missed", "hadn't missed"],
    answer: 2,
    rule: "与过去事实相反的条件句：从句用 had done，主句用 would/could have done。",
    explanation: "从句是 had checked（过去完成时），主句对应使用 wouldn't have missed。",
    ieltsUpgrade: "Had she consulted the updated schedule, the delay would have been avoided.",
  },
  {
    id: "gk-g5",
    stage: "gaokao",
    category: "宾语从句",
    topic: "名词性从句 · 同位语从句",
    sentenceParts: [
      { text: "The news ", role: "subject" },
      { text: "", role: "blank" },
      { text: " our school won the national debate inspired everyone.", role: "clause" },
    ],
    options: ["which", "what", "that", "whether"],
    answer: 2,
    rule: "同位语从句解释说明抽象名词（news / fact / idea）的具体内容且成分完整时，用 that（不可省略）。",
    explanation: "our school won the national debate 句意完整，不缺成分，故用只起连接作用的 that。",
    ieltsUpgrade: "The announcement that the campus would expand its library sparked widespread enthusiasm.",
  },
  {
    id: "gk-g6",
    stage: "gaokao",
    category: "时态与语态",
    topic: "现在完成进行时",
    sentenceParts: [
      { text: "Scientists ", role: "subject" },
      { text: "", role: "blank" },
      { text: " ways to store clean energy more efficiently for decades.", role: "clause" },
    ],
    options: ["explored", "have been exploring", "will explore", "had explored"],
    answer: 1,
    rule: "for decades 强调动作从过去持续到现在并仍在进行，用现在完成进行时 have been doing。",
    explanation: "科学家数十年来一直在探索，且研究仍在继续，选 have been exploring。",
    ieltsUpgrade: "Researchers have been investigating scalable battery storage solutions for decades.",
  },

  // ================= 雅思（ielts） =================
  {
    id: "ie-g1",
    stage: "ielts",
    category: "定语从句",
    topic: "IELTS GRA · 整句非限制性定语从句",
    sentenceParts: [
      { text: "Public libraries provide free digital access, ", role: "subject" },
      { text: "", role: "blank" },
      { text: " bridges the gap between urban and rural students.", role: "clause" },
    ],
    options: ["that", "which", "what", "where"],
    answer: 1,
    rule: "逗号后用 which 指代前面整件事，是雅思 Task 2 冲击 GRA 7+ 的高频加分结构。",
    explanation: "先行词为前面整个主句所述事实，只能用 which，不可用 that 或 what。",
    ieltsUpgrade: "Public libraries democratize information, which significantly narrows educational disparities.",
  },
  {
    id: "ie-g2",
    stage: "ielts",
    category: "特殊句式与情态动词",
    topic: "IELTS GRA · 省略 If 的虚拟倒装",
    sentenceParts: [
      { text: " ", role: "subject" },
      { text: "", role: "blank" },
      { text: " to invest more in green transit, traffic congestion would ease noticeably.", role: "clause" },
    ],
    options: ["If the city were", "Were the city", "Should the city", "Was the city"],
    answer: 1,
    rule: "与现在/将来事实相反的虚拟条件句中，可省略 if 并将 were / should / had 提前构成倒装。",
    explanation: "空格后紧跟不定式 to invest，Were the city to invest... 是标准的虚拟倒装表达。",
    ieltsUpgrade: "Were municipal authorities to prioritize rail transit, emissions would decline markedly.",
  },
  {
    id: "ie-g3",
    stage: "ielts",
    category: "非谓语动词",
    topic: "IELTS GRA · 独立主格与伴随结果",
    sentenceParts: [
      { text: "Remote work has become widespread, ", role: "subject" },
      { text: "", role: "blank" },
      { text: " employees greater flexibility in balancing family life.", role: "clause" },
    ],
    options: ["offered", "to offer", "offering", "offers"],
    answer: 2,
    rule: "逗号后用现在分词短语作自然结果状语，是雅思大作文论证段的常用高分句型。",
    explanation: "主句带来的自然结果（主动发出 offer），用现在分词 offering。",
    ieltsUpgrade: "Flexible working arrangements have proliferated, thereby affording staff greater autonomy.",
  },
  {
    id: "ie-g4",
    stage: "ielts",
    category: "状语从句",
    topic: "IELTS GRA · 让步与对比衔接",
    sentenceParts: [
      { text: " ", role: "subject" },
      { text: "", role: "blank" },
      { text: " automation boosts factory productivity, it also demands workforce retraining.", role: "clause" },
    ],
    options: ["Despite", "While", "However", "In spite of"],
    answer: 1,
    rule: "While 置于句首引导让步状语从句（意为“尽管”），后面接完整句子；Despite 后只能接名词短语。",
    explanation: "automation boosts... 是完整从句，不能用介词 Despite / In spite of，也不能用副词 However。",
    ieltsUpgrade: "While automation enhances industrial efficiency, it simultaneously necessitates reskilling.",
  },
];

export const LISTENING_DIALOGUES: ListeningItem[] = [
  {
    id: "zk-l1",
    stage: "zhongkao",
    title: "Preparing for the School Science Fair",
    topic: "初中听力精听 · 校园活动与计划",
    lines: [
      {
        id: 1,
        speaker: "Emma",
        text: "Hey Leo, have you decided what project to build for next Friday's science fair?",
        zh: "嘿 Leo，你决定好下周五科技节做什么项目了吗？",
        blankWord: "decided",
      },
      {
        id: 2,
        speaker: "Leo",
        text: "Not yet. I want to design a solar-powered water filter, but I need some recycled bottles first.",
        zh: "还没有。我想设计一个太阳能净水器，但得先找些可回收塑料瓶。",
        blankWord: "recycled",
      },
      {
        id: 3,
        speaker: "Emma",
        text: "That sounds brilliant! Our class collected plenty of clean bottles after the sports meeting.",
        zh: "听起来太棒了！运动会之后我们班收集了好多干净的瓶子。",
        blankWord: "collected",
      },
      {
        id: 4,
        speaker: "Leo",
        text: "Really? Could we meet in the lab at four thirty tomorrow afternoon to test the filter together?",
        zh: "真的吗？我们明天下午四点半在实验室见面一起测试净水器好吗？",
        blankWord: "together",
      },
    ],
  },
  {
    id: "zk-l2",
    stage: "zhongkao",
    title: "Borrowing Books at the City Library",
    topic: "初中听力精听 · 公共服务与规则",
    lines: [
      {
        id: 1,
        speaker: "Librarian",
        text: "Good afternoon! How may I help you today?",
        zh: "下午好！今天有什么可以帮你的吗？",
        blankWord: "afternoon",
      },
      {
        id: 2,
        speaker: "Student",
        text: "I'd like to borrow these two novels, but I forgot to bring my student card.",
        zh: "我想借这两本小说，但我忘带学生证了。",
        blankWord: "forgot",
      },
      {
        id: 3,
        speaker: "Librarian",
        text: "No problem. You can log in with your phone number and keep them for three weeks.",
        zh: "没关系。你可以用手机号登录，借期为三周。",
        blankWord: "weeks",
      },
    ],
  },
  {
    id: "zk-l3",
    stage: "zhongkao",
    title: "Ordering Lunch at the School Canteen",
    topic: "初中听力精听 · 日常饮食",
    lines: [
      {
        id: 1,
        speaker: "Staff",
        text: "Next, please! What would you like for lunch today?",
        zh: "下一位！今天午饭你想吃点什么？",
        blankWord: "lunch",
      },
      {
        id: 2,
        speaker: "Amy",
        text: "I'd like a bowl of beef noodles and a small cup of orange juice, please.",
        zh: "请给我一碗牛肉面和一小杯橙汁。",
        blankWord: "noodles",
      },
    ],
  },
  {
    id: "zk-l4",
    stage: "zhongkao",
    title: "Asking Directions to the Museum",
    topic: "初中听力精听 · 问路与交通",
    lines: [
      {
        id: 1,
        speaker: "Tourist",
        text: "Excuse me, could you tell me how to get to the History Museum?",
        zh: "打扰一下，能告诉我怎么去历史博物馆吗？",
        blankWord: "museum",
      },
      {
        id: 2,
        speaker: "Local",
        text: "Walk straight along this street and turn left at the second traffic light.",
        zh: "沿着这条街直走，在第二个红绿灯处左转。",
        blankWord: "straight",
      },
    ],
  },
  {
    id: "gk-l1",
    stage: "gaokao",
    title: "Weekend Cycling Route Discussion",
    topic: "高中听力精听 · 户外与健康",
    lines: [
      {
        id: 1,
        speaker: "Mia",
        text: "The weather forecast says Saturday will be sunny and breezy, perfect for cycling along the river.",
        zh: "天气预报说周六晴朗微风，非常适合沿着河边骑行。",
        blankWord: "forecast",
      },
      {
        id: 2,
        speaker: "Noah",
        text: "Great idea! Let's check our tires tonight and pack enough water before we set off early.",
        zh: "好主意！我们今晚检查一下车胎，早出发前带足水。",
        blankWord: "enough",
      },
    ],
  },
  {
    id: "gk-l2",
    stage: "gaokao",
    title: "Preparing a Debate Speech",
    topic: "高中听力精听 · 校园辩论",
    lines: [
      {
        id: 1,
        speaker: "Lucas",
        text: "Our debate topic is whether artificial intelligence can replace classroom teachers.",
        zh: "我们的辩论题目是人工智能能否取代课堂教师。",
        blankWord: "replace",
      },
      {
        id: 2,
        speaker: "Chloe",
        text: "While technology helps personalize exercises, emotional encouragement only comes from human mentors.",
        zh: "虽然科技有助于个性化练习，但情感鼓励只能来自人类导师。",
        blankWord: "encouragement",
      },
    ],
  },
  {
    id: "gk-l3",
    stage: "gaokao",
    title: "Volunteer Signup for Beach Cleanup",
    topic: "高中听力精听 · 社会实践",
    lines: [
      {
        id: 1,
        speaker: "Organizer",
        text: "All volunteers should gather at the east gate before eight o'clock to collect gloves and bags.",
        zh: "所有志愿者请在八点前到东门集合领取手套和垃圾袋。",
        blankWord: "gather",
      },
      {
        id: 2,
        speaker: "Student",
        text: "Got it. Should we also sort plastic bottles from other waste on site?",
        zh: "明白了。我们现场也需要把塑料瓶和其他垃圾分类吗？",
        blankWord: "plastic",
      },
    ],
  },
  {
    id: "ie-l1",
    stage: "ielts",
    title: "IELTS Section 1 · Sports Center Membership",
    topic: "雅思听力精听 · 会员注册信息",
    lines: [
      {
        id: 1,
        speaker: "Receptionist",
        text: "Our student membership offers unlimited access to the swimming pool and fitness studio.",
        zh: "我们的学生会员可无限次使用游泳池和健身房。",
        blankWord: "unlimited",
      },
      {
        id: 2,
        speaker: "Applicant",
        text: "That sounds reasonable. Does the monthly fee include a complimentary induction session?",
        zh: "听起来很合理。月费里包含一次免费的入门指导课吗？",
        blankWord: "reasonable",
      },
    ],
  },
  {
    id: "ie-l2",
    stage: "ielts",
    title: "IELTS Section 3 · University Research Tutorial",
    topic: "雅思听力精听 · 学术讨论",
    lines: [
      {
        id: 1,
        speaker: "Tutor",
        text: "Before distributing your questionnaire, make sure your sample size represents diverse age groups.",
        zh: "在发放问卷之前，请确保样本量能代表不同的年龄群体。",
        blankWord: "diverse",
      },
      {
        id: 2,
        speaker: "Researcher",
        text: "Right, I'll pilot the survey with twenty participants first to identify any ambiguous questions.",
        zh: "好的，我会先找二十位参与者试测问卷，排查有歧义的问题。",
        blankWord: "ambiguous",
      },
    ],
  },
];

export const LISTENING_DIALOGUE = LISTENING_DIALOGUES[0];

export const SPEAKING_SCENARIOS: SpeakingScenario[] = [
  {
    id: "zk-weekend",
    stage: "zhongkao",
    title: "周末计划与兴趣爱好",
    role: "中考英语口语考官",
    description: "练习用完整句描述周末安排、原因和感受，注重时态一致与高频连接词。",
    opening: "Hi! What do you usually like to do on weekends to relax after a busy week at school?",
    hints: [
      "I usually spend Saturday morning reading or playing badminton with my friends.",
      "It helps me relax and stay energetic for the coming week.",
      "This weekend, I plan to visit the city library.",
    ],
  },
  {
    id: "zk-study",
    stage: "zhongkao",
    title: "分享你的英语学习方法",
    role: "国际交流营学伴",
    description: "训练用 first / besides / as a result 等逻辑词清晰表达观点。",
    opening: "Your English is getting really good! Could you share one habit that helps you remember new words?",
    hints: [
      "I review flashcards for ten minutes every evening before bed.",
      "Reading short English stories also helps me see words in real contexts.",
    ],
  },
  {
    id: "ielts-hometown",
    stage: "ielts",
    title: "IELTS Part 1 · Hometown & Green Spaces",
    role: "IELTS Speaking Examiner",
    description: "按雅思四维标准（流利度、词汇、语法、发音）练习自然拓展回答。",
    opening: "Let's talk about your hometown. Are there many parks or green spaces where you live, and do you visit them often?",
    hints: [
      "Yes, there are several pocket parks within walking distance of my apartment.",
      "Whenever I feel overwhelmed by homework, taking a short stroll there helps me unwind.",
    ],
  },
];
