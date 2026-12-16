export type OralTrack = "pep9" | "ielts";

export interface SpeakingPart1Topic {
  id: string;
  track: OralTrack;
  unitBadge: string;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  role: string;
  roleEn: string;
  opening: string;
  ideaKeywords: string[];
  starterFrames: string[];
}

export interface SpeakingCueCard {
  id: string;
  track: OralTrack;
  unitBadge: string;
  title: string;
  titleEn: string;
  prompt: string;
  bullets: string[];
  prepSeconds: number;
  speakTargetSeconds: number;
  ideaKeywords: string[];
  part3Questions: string[];
}

export interface ShadowingSentence {
  id: string;
  track: OralTrack;
  unitBadge: string;
  sentence: string;
  zh: string;
  tip: string;
  tipEn: string;
}

export const SPEAKING_PART1_TOPICS: SpeakingPart1Topic[] = [
  {
    id: "pep9-u1-learners",
    track: "pep9",
    unitBadge: "人教九上 Unit 1",
    title: "高效英语学习法",
    titleEn: "Becoming a Good Learner",
    description: "围绕 by + doing 句型讨论听说读写习惯与备考方法，夯实中考核心表达。",
    descriptionEn: "Discuss study habits with 'by + doing' structures from PEP Grade 9 Unit 1.",
    role: "九年级口语考官 · Study Coach",
    roleEn: "Grade 9 Examiner · Study Coach",
    opening:
      "Hi! In Grade 9, everyone is looking for smarter ways to study English. How do you usually practice your listening and speaking?",
    ideaKeywords: [
      "by listening to tapes",
      "take notes",
      "aloud",
      "pronunciation",
      "make mistakes",
      "review regularly",
    ],
    starterFrames: [
      "I usually improve my English by...",
      "At first it was hard for me to..., because...",
    ],
  },
  {
    id: "pep9-u2-festivals",
    track: "pep9",
    unitBadge: "人教九上 Unit 2",
    title: "传统节日与家庭团聚",
    titleEn: "Traditional Festivals",
    description: "练习宾语从句与感叹句，用英文向外国朋友介绍中秋节或春节习俗。",
    descriptionEn: "Introduce Mid-Autumn or Spring Festival traditions using object clauses.",
    role: "国际交流伙伴 · Cultural Friend",
    roleEn: "Exchange Friend · Cultural Chat",
    opening:
      "I heard Chinese traditional festivals are full of warm stories and delicious food! Which festival do you like best, and how does your family celebrate it?",
    ideaKeywords: [
      "admire the moon",
      "get together",
      "share mooncakes",
      "symbol of reunion",
      "traditional",
      "wonderful time",
    ],
    starterFrames: [
      "I think that my favorite festival is...",
      "What I love most about it is...",
    ],
  },
  {
    id: "pep9-u4-changes",
    track: "pep9",
    unitBadge: "人教九上 Unit 4",
    title: "成长变化与克服胆怯",
    titleEn: "How I've Changed",
    description: "运用 used to 结构对比过去与现在，非常适合中考口语与雅思个人成长类话题。",
    descriptionEn: "Compare past and present using 'used to' — great for Zhongkao and IELTS.",
    role: "成长访谈官 · Interviewer",
    roleEn: "Growth Interviewer",
    opening:
      "Middle school changes people a lot! What did you use to be like in primary school, and how have you changed since then?",
    ideaKeywords: [
      "used to be shy",
      "dare to speak",
      "in public",
      "more confident",
      "deal with",
      "be proud of",
    ],
    starterFrames: [
      "I used to be..., but now I...",
      "One big change in my life is that...",
    ],
  },
  {
    id: "pep9-u6-inventions",
    track: "pep9",
    unitBadge: "人教九上 Unit 6",
    title: "改变生活的发明",
    titleEn: "Useful Inventions",
    description: "结合被动语态（was invented by / is used for）谈论日常科技产品及其利弊。",
    descriptionEn: "Talk about everyday inventions using passive voice (be invented / be used for).",
    role: "科技展讲解员 · Tech Host",
    roleEn: "Science Fair Host",
    opening:
      "Welcome to our innovation talk! Which modern invention do you think is the most useful in your daily study or life, and why?",
    ideaKeywords: [
      "be used for",
      "convenient",
      "connect with",
      "look up information",
      "save time",
      "depend on",
    ],
    starterFrames: [
      "In my opinion, the most useful invention is...",
      "It is widely used for..., which makes...",
    ],
  },
  {
    id: "pep9-u9-music",
    track: "pep9",
    unitBadge: "人教九上 Unit 9",
    title: "我喜欢的音乐与电影",
    titleEn: "Music & Movies I Prefer",
    description: "强化定语从句（music that I can dance to / movies that cheer me up）的自然口语输出。",
    descriptionEn: "Practice relative clauses while talking about favorite music and films.",
    role: "校园广播主持 · Radio Host",
    roleEn: "Campus Radio Host",
    opening:
      "After a long week of Grade 9 classes, music and movies really help us recharge. What kind of music or movies do you prefer when you feel tired?",
    ideaKeywords: [
      "cheer me up",
      "smooth music",
      "sing along with",
      "prefer... to...",
      "make me feel relaxed",
      "inspiring story",
    ],
    starterFrames: [
      "I prefer music that...",
      "When I'm stressed, I like watching movies which...",
    ],
  },
  {
    id: "pep9-u13-earth",
    track: "pep9",
    unitBadge: "人教九全 Unit 13",
    title: "保护地球与绿色生活",
    titleEn: "Saving the Earth",
    description: "衔接中考环保热点与雅思环境话题，练习提建议与因果论证。",
    descriptionEn: "Connect Grade 9 environmental protection with IELTS green-living discussions.",
    role: "环保社团指导老师 · Eco Advisor",
    roleEn: "Eco Club Advisor",
    opening:
      "Protecting the environment starts with small daily actions. What environmental problem worries you most, and what can students do to help?",
    ideaKeywords: [
      "cut down pollution",
      "recycle",
      "reusable bags",
      "public transport",
      "turn off the lights",
      "make a difference",
    ],
    starterFrames: [
      "To protect our planet, we should...",
      "Even small habits like... can make a big difference.",
    ],
  },
  {
    id: "ielts-p1-hometown",
    track: "ielts",
    unitBadge: "IELTS Part 1",
    title: "家乡与城市变化",
    titleEn: "Hometown & City Life",
    description: "雅思口语必考开场话题：训练细节展开、时间对比与地道形容词。",
    descriptionEn: "Classic IELTS Part 1 opener: practice concrete details and past-vs-now contrasts.",
    role: "IELTS Speaking Examiner",
    roleEn: "IELTS Speaking Examiner",
    opening:
      "Good afternoon! Let's talk about your hometown. What do you like most about living there, and has it changed much in recent years?",
    ideaKeywords: [
      "vibrant atmosphere",
      "public transport",
      "green spaces",
      "convenient facilities",
      "rapid development",
      "sense of community",
    ],
    starterFrames: [
      "What I appreciate most about my hometown is...",
      "Over the past few years, it has become much more...",
    ],
  },
  {
    id: "ielts-p1-study-routine",
    track: "ielts",
    unitBadge: "IELTS Part 1",
    title: "学习节奏与专注力",
    titleEn: "Study Routine & Focus",
    description: "高频校园学习类 Part 1 题组：练习给出理由、举例与个人偏好对比。",
    descriptionEn: "High-frequency IELTS Part 1 study topic: practice reasons, examples, and preferences.",
    role: "IELTS Speaking Examiner",
    roleEn: "IELTS Speaking Examiner",
    opening:
      "Do you prefer studying in the morning or in the evening? And what helps you stay focused when you have a heavy workload?",
    ideaKeywords: [
      "early bird / night owl",
      "distraction-free",
      "short breaks",
      "productive",
      "manage my time",
      "unwind afterwards",
    ],
    starterFrames: [
      "Personally, I'm much more productive in the...",
      "To stay focused, I usually...",
    ],
  },
  {
    id: "ielts-p1-tech-reading",
    track: "ielts",
    unitBadge: "IELTS Part 1",
    title: "阅读习惯与数字屏幕",
    titleEn: "Reading & Digital Habits",
    description: "围绕纸质书与电子阅读对比，练习让步转折（Although / On the other hand）。",
    descriptionEn: "Compare paper books and e-readers while practicing natural contrast linkers.",
    role: "IELTS Speaking Examiner",
    roleEn: "IELTS Speaking Examiner",
    opening:
      "Do you enjoy reading in your free time? Do you prefer paper books or reading on a screen, and why?",
    ideaKeywords: [
      "eye strain",
      "tactile feel",
      "portable",
      "broaden my horizons",
      "immerse myself in",
      "on the other hand",
    ],
    starterFrames: [
      "Although digital screens are convenient, I still prefer...",
      "Reading helps me broaden my horizons because...",
    ],
  },
];

export const SPEAKING_CUE_CARDS: SpeakingCueCard[] = [
  {
    id: "pep9-cue-study-challenge",
    track: "pep9",
    unitBadge: "人教九全 · 中考短文陈述",
    title: "一次克服学习困难的经历",
    titleEn: "A Study Challenge You Overcame",
    prompt: "Describe a difficulty you met in your study and how you overcame it.",
    bullets: [
      "What the difficulty was and when it happened",
      "How you felt about it at first",
      "What methods you used to solve it",
      "And explain what you learned from this experience",
    ],
    prepSeconds: 60,
    speakTargetSeconds: 60,
    ideaKeywords: [
      "used to struggle with",
      "asked my teacher for advice",
      "practiced step by step",
      "made steady progress",
      "never give up",
    ],
    part3Questions: [
      "Why do some students feel afraid of making mistakes when speaking English?",
      "Do you think studying with a partner is more effective than studying alone?",
      "How can schools help students reduce exam pressure before big tests?",
    ],
  },
  {
    id: "pep9-cue-helpful-invention",
    track: "pep9",
    unitBadge: "人教九全 · Unit 6 拓展",
    title: "一项对学生最有帮助的发明",
    titleEn: "A Useful Invention for Students",
    prompt: "Describe a modern invention that has helped you a lot in your daily life.",
    bullets: [
      "What the invention is and when you started using it",
      "What it is mainly used for",
      "How it makes your study or life easier",
      "And explain whether it has any disadvantages",
    ],
    prepSeconds: 60,
    speakTargetSeconds: 60,
    ideaKeywords: [
      "is widely used for",
      "save a lot of time",
      "instant feedback",
      "on the other hand",
      "use it wisely",
    ],
    part3Questions: [
      "Do teenagers rely too much on smartphones and tablets nowadays?",
      "Which traditional learning tools do you think will never be replaced?",
      "What kind of invention would you like to see in schools in the next ten years?",
    ],
  },
  {
    id: "pep9-cue-green-action",
    track: "pep9",
    unitBadge: "人教九全 · Unit 13 拓展",
    title: "一次环保或志愿行动",
    titleEn: "An Activity to Protect the Environment",
    prompt: "Describe something you did (or plan to do) to help protect the environment.",
    bullets: [
      "What the activity was",
      "Who you did it with",
      "What specific actions you took",
      "And explain why you think this action is meaningful",
    ],
    prepSeconds: 60,
    speakTargetSeconds: 60,
    ideaKeywords: [
      "sort the rubbish",
      "reusable bottle",
      "raise awareness",
      "take public transport",
      "small steps add up",
    ],
    part3Questions: [
      "Who should take more responsibility for protecting the environment: governments or individuals?",
      "How can young people encourage their families to live a greener lifestyle?",
      "Will technology alone be enough to solve climate change in the future?",
    ],
  },
  {
    id: "ielts-cue-skill",
    track: "ielts",
    unitBadge: "IELTS Part 2 & 3",
    title: "一项你想掌握的实用技能",
    titleEn: "A Practical Skill You Learned or Want to Learn",
    prompt: "Describe a practical skill that you learned recently or would like to learn.",
    bullets: [
      "What the skill is",
      "How you learned it (or plan to learn it)",
      "How difficult it was (or might be) to master",
      "And explain why this skill is valuable for your future",
    ],
    prepSeconds: 60,
    speakTargetSeconds: 90,
    ideaKeywords: [
      "hands-on experience",
      "steep learning curve",
      "consistent practice",
      "boost my confidence",
      "in the long run",
    ],
    part3Questions: [
      "What practical skills do you think are most important for teenagers to learn outside the classroom?",
      "Do you think people learn new skills faster through online videos or face-to-face teachers?",
      "Why do some adults find it harder to pick up a new skill compared to children?",
    ],
  },
  {
    id: "ielts-cue-quiet-place",
    track: "ielts",
    unitBadge: "IELTS Part 2 & 3",
    title: "一个让你专注或放松的地方",
    titleEn: "A Quiet Place You Like to Spend Time",
    prompt: "Describe a quiet place you like to go when you want to relax or focus.",
    bullets: [
      "Where this place is",
      "How often you go there",
      "What you usually do while you are there",
      "And explain why you enjoy spending time in this place",
    ],
    prepSeconds: 60,
    speakTargetSeconds: 90,
    ideaKeywords: [
      "peaceful atmosphere",
      "escape the hustle and bustle",
      "recharge my batteries",
      "clear my mind",
      "sense of calm",
    ],
    part3Questions: [
      "Why is it becoming harder to find quiet spaces in modern cities?",
      "Do you think public libraries are still important in the digital age?",
      "How does noise pollution affect people's daily efficiency and well-being?",
    ],
  },
];

export const SHADOWING_SENTENCES: ShadowingSentence[] = [
  {
    id: "sh-pep9-1",
    track: "pep9",
    unitBadge: "人教九上 Unit 1",
    sentence: "I improve my pronunciation by listening to English conversations and repeating them aloud.",
    zh: "我通过听英语对话并大声跟读来提高发音。",
    tip: "注意 improve my 连读轻重音，listening to 中 to 弱读为 /tə/，aloud 尾音清晰。",
    tipEn: "Keep 'to' weak (/tə/) and stress 'pronunciation' and 'aloud'.",
  },
  {
    id: "sh-pep9-2",
    track: "pep9",
    unitBadge: "人教九上 Unit 4",
    sentence: "I used to be afraid of speaking in public, but now I feel much more confident.",
    zh: "我过去害怕在公众面前讲话，但现在自信多了。",
    tip: "used to 读作 /ˈjuːst tə/（不是 /juːzd/），speaking in 连读顺滑。",
    tipEn: "Pronounce 'used to' as /ˈjuːst tə/ and link 'speaking in' smoothly.",
  },
  {
    id: "sh-pep9-3",
    track: "pep9",
    unitBadge: "人教九上 Unit 6",
    sentence: "Although the smartphone was invented only decades ago, it has completely changed how we learn.",
    zh: "尽管智能手机发明才几十年，但它已经彻底改变了我们的学习方式。",
    tip: "Although 引导从句前半句尾音微升，completely 重读突出强调。",
    tipEn: "Use slight rising intonation before the comma and stress 'completely'.",
  },
  {
    id: "sh-pep9-4",
    track: "pep9",
    unitBadge: "人教九上 Unit 9",
    sentence: "When I feel down after an exam, I prefer music that has smooth melodies and cheers me up.",
    zh: "考完试情绪低落时，我更喜欢旋律舒缓、能让我振作起来的音乐。",
    tip: "feel down / cheers me up 保持自然停顿节奏，prefer 重音在第二音节。",
    tipEn: "Stress the second syllable of 'prefer' and pause lightly at the comma.",
  },
  {
    id: "sh-pep9-5",
    track: "pep9",
    unitBadge: "人教九全 Unit 13",
    sentence: "Every small habit, like turning off the lights and using reusable bags, can make a real difference.",
    zh: "每一个小习惯，比如随手关灯和使用环保袋，都能带来真正的改变。",
    tip: "turning off 连读为 turning-off，make a real difference 放慢收尾更有说服力。",
    tipEn: "Link 'turning off' and 'make a', then land firmly on 'real difference'.",
  },
  {
    id: "sh-ielts-1",
    track: "ielts",
    unitBadge: "IELTS Band 7+ Fluency",
    sentence: "To be honest, taking a short walk after dinner is the best way for me to unwind and clear my mind.",
    zh: "说实话，晚饭后散一小会儿步是我放松和放空大脑的最好方式。",
    tip: "To be honest 作为自然口语缓冲词轻快带出，unwind 和 clear my mind 清晰重读。",
    tipEn: "Deliver 'To be honest' briskly as a natural filler, then emphasize 'unwind'.",
  },
  {
    id: "sh-ielts-2",
    track: "ielts",
    unitBadge: "IELTS Band 7+ Contrast",
    sentence: "While online resources are undeniably convenient, nothing beats having a real conversation face to face.",
    zh: "虽然线上资源确实非常方便，但没有什么比面对面真实交流更有价值。",
    tip: "While 引导让步从句语调上扬，undeniably 五音节节奏均匀，nothing beats 降调收尾。",
    tipEn: "Rise slightly at 'convenient' and punch 'nothing beats' for clear contrast.",
  },
  {
    id: "sh-ielts-3",
    track: "ielts",
    unitBadge: "IELTS Band 7+ Opinion",
    sentence: "In the long run, developing consistent daily habits matters far more than cramming before a test.",
    zh: "从长远来看，养成持续的日常习惯比考前临时抱佛脚重要得多。",
    tip: "In the long run 停顿半拍，far more 强调比较级语气。",
    tipEn: "Pause briefly after 'In the long run' and stress 'far more'.",
  },
  {
    id: "sh-ielts-4",
    track: "ielts",
    unitBadge: "IELTS Band 7+ Example",
    sentence: "For instance, recording my own voice helped me notice small pronunciation mistakes I had missed for years.",
    zh: "例如，录下自己的声音让我发现了很多年来一直忽略的发音小错误。",
    tip: "For instance 清晰切分，had missed 弱读 had 为 /həd/。",
    tipEn: "Reduce 'had' to /həd/ and keep steady pacing across the relative clause.",
  },
];
