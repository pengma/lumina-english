import type { LearningStage, ReadingPassage, SavedWord, StageMeta, VocabWord } from "@/types/learning";

export const STAGE_CONFIG: Record<LearningStage, StageMeta> = {
  zhongkao: {
    id: "zhongkao",
    label: "初中（中考）",
    subtitle: "当前目标：初中 1987 核心词巩固 + 阅读细节定位训练",
    radarLabel: "中考标准",
    vocabBadge: "初中词汇",
  },
  gaokao: {
    id: "gaokao",
    label: "高中（高考）",
    subtitle: "当前目标：高中进阶 1924 词熟词生义 + 长难句语篇逻辑训练",
    radarLabel: "高中课标",
    vocabBadge: "高中词汇",
  },
  ielts: {
    id: "ielts",
    label: "雅思备考",
    subtitle: "当前目标：雅思学术同义替换（Paraphrasing）+ 速读定位训练",
    radarLabel: "雅思 6.5+ 基准",
    vocabBadge: "雅思词汇",
  },
};

export const SEED_VOCAB: VocabWord[] = [
  {
    id: "v1",
    word: "encourage",
    ipa: "/ɪnˈkɜːrɪdʒ/",
    pos: "v.",
    meaning: "鼓励；激励；促进",
    exampleEn: "Our English teacher always encourages us to speak up in class.",
    exampleZh: "我们的英语老师总是鼓励我们在课堂上大胆发言。",
    collocation: "encourage sb. to do sth. / encourage confidence",
    ieltsSynonyms: ["motivate", "inspire", "foster"],
    stage: "zhongkao",
  },
  {
    id: "v2",
    word: "environment",
    ipa: "/ɪnˈvaɪrənmənt/",
    pos: "n.",
    meaning: "环境；周围状况",
    exampleEn: "A quiet study environment helps students concentrate better.",
    exampleZh: "安静的学习环境有助于学生更好地集中注意力。",
    collocation: "protect the environment / learning environment",
    ieltsSynonyms: ["surroundings", "ecosystem", "atmosphere"],
    stage: "zhongkao",
  },
  {
    id: "v3",
    word: "independent",
    ipa: "/ˌɪndɪˈpendənt/",
    pos: "adj.",
    meaning: "独立的；自主的",
    exampleEn: "Middle school is a key stage for becoming an independent learner.",
    exampleZh: "初中是成为一名自主学习者的关键阶段。",
    collocation: "be independent of / independent thinking",
    ieltsSynonyms: ["autonomous", "self-reliant"],
    stage: "zhongkao",
  },
  {
    id: "v4",
    word: "challenge",
    ipa: "/ˈtʃælɪndʒ/",
    pos: "n. / v.",
    meaning: "挑战；向……提出挑战",
    exampleEn: "Learning a new language is a challenge, but it brings great rewards.",
    exampleZh: "学习一门新语言是一项挑战，但也会带来丰厚的回报。",
    collocation: "face a challenge / take on a challenge",
    ieltsSynonyms: ["obstacle", "hurdle", "demanding task"],
    stage: "zhongkao",
  },
  {
    id: "v5",
    word: "opportunity",
    ipa: "/ˌɑːpərˈtuːnəti/",
    pos: "n.",
    meaning: "机会；时机",
    exampleEn: "Reading daily gives you the opportunity to see words in real contexts.",
    exampleZh: "每天阅读能让你有机会在真实语境中见到单词。",
    collocation: "take the opportunity to / miss an opportunity",
    ieltsSynonyms: ["prospect", "chance", "opening"],
    stage: "zhongkao",
  },
  {
    id: "v6",
    word: "improve",
    ipa: "/ɪmˈpruːv/",
    pos: "v.",
    meaning: "提高；改善；增进",
    exampleEn: "Short daily listening sessions can steadily improve your accent.",
    exampleZh: "每天短时间的听力练习能稳步改善你的口音。",
    collocation: "improve one's ability / room to improve",
    ieltsSynonyms: ["enhance", "refine", "upgrade"],
    stage: "zhongkao",
  },
];

export const INITIAL_SAVED_WORDS: SavedWord[] = [
  { word: "concentrate", ipa: "/ˈkɑːnsntreɪt/", meaning: "v. 集中注意力；专心于" },
  { word: "paraphrase", ipa: "/ˈpærəfreɪz/", meaning: "v. / n. 同义转述（雅思阅读核心能力）" },
];

export const SEED_READING_PASSAGE: ReadingPassage = {
  id: "seed-pocket-parks",
  title: "Urban Pocket Parks: Small Green Spaces Making a Big Difference",
  kicker: "中考阅读精练 · 城市与生活",
  stage: "zhongkao",
  wordCount: 215,
  estimatedMinutes: 8,
  paragraphs: [
    {
      id: "p1",
      text: 'In many crowded cities, finding enough land to build a large public park is nearly impossible. To solve this problem, urban planners have started to transform small, vacant lots between buildings into "pocket parks." Though usually smaller than a quarter of a football field, these mini green spaces provide trees, benches, and quiet corners for busy residents.',
      evidence_spans: [
        {
          id: "ev-1",
          text: "Though usually smaller than a quarter of a football field, these mini green spaces provide trees, benches, and quiet corners for busy residents.",
        },
      ],
    },
    {
      id: "p2",
      text: "Research shows that spending even fifteen minutes in a pocket park can greatly improve mental health. Office workers who eat lunch under green trees report lower stress levels than those who stay indoors. In addition, these parks help reduce urban heat during hot summers and absorb rainwater after heavy storms, making neighborhoods safer and cooler.",
      evidence_spans: [
        {
          id: "ev-2",
          text: "Office workers who eat lunch under green trees report lower stress levels than those who stay indoors.",
        },
      ],
    },
    {
      id: "p3",
      text: "Perhaps the greatest value of pocket parks is how they bring people together. Because they are easily accessible on foot, children, elderly neighbors, and young professionals naturally meet and chat there. By turning forgotten corners into welcoming spaces, pocket parks prove that a healthier, friendlier city does not always require huge projects.",
      evidence_spans: [
        {
          id: "ev-3",
          text: "By turning forgotten corners into welcoming spaces, pocket parks prove that a healthier, friendlier city does not always require huge projects.",
        },
      ],
    },
  ],
  dictionary: {
    transform: { ipa: "/trænsˈfɔːrm/", meaning: "v. 使彻底改变；改造（常与 into 连用）" },
    vacant: { ipa: "/ˈveɪkənt/", meaning: "adj. 空置的；未被占用的" },
    mental: { ipa: "/ˈmentl/", meaning: "adj. 心理的；精神的（mental health 心理健康）" },
    reduce: { ipa: "/rɪˈduːs/", meaning: "v. 减少；降低（雅思高频词：alleviate / mitigate）" },
    accessible: { ipa: "/əkˈsesəbl/", meaning: "adj. 容易到达的；可进入的；易获取的" },
  },
  grammarNotes: [
    {
      sentence: "Office workers who eat lunch under green trees report lower stress levels than those who stay indoors.",
      note: "who eat lunch under green trees 为 who 引导的限制性定语从句，修饰主语 Office workers。",
    },
    {
      sentence: "By turning forgotten corners into welcoming spaces, pocket parks prove that a healthier, friendlier city does not always require huge projects.",
      note: "By turning ... into ... 为方式状语，主句谓语 prove 后接 that 引导的宾语从句。",
    },
  ],
  questions: [
    {
      id: 1,
      type: "细节理解题",
      question: "1. What is a typical feature of a pocket park according to Paragraph 1?",
      options: [
        "It is usually built outside crowded cities.",
        "It is smaller than a quarter of a football field.",
        "It requires a huge piece of open land.",
        "It is only open to office workers.",
      ],
      answer: 1,
      evidenceId: "ev-1",
      explanation:
        "第一段末句明确提到：Though usually smaller than a quarter of a football field... 说明口袋公园通常小于四分之一个足球场。",
    },
    {
      id: 2,
      type: "推理判断题",
      question: "2. How do pocket parks benefit office workers during lunchtime?",
      options: [
        "By offering free meals and drinks.",
        "By helping them feel less stressed.",
        "By providing indoor meeting rooms.",
        "By shortening their travel time to work.",
      ],
      answer: 1,
      evidenceId: "ev-2",
      explanation:
        "第二段指出在树荫下吃午饭的上班族比待在室内的人压力更低（report lower stress levels），与 B 项同义替换。",
    },
    {
      id: 3,
      type: "主旨大意题",
      question: "3. What is the main message the writer wants to share in the last paragraph?",
      options: [
        "Big urban projects are always a waste of money.",
        "Only elderly people enjoy visiting neighborhood parks.",
        "Small, accessible green spaces can make cities healthier and friendlier.",
        "Cities should replace all buildings with football fields.",
      ],
      answer: 2,
      evidenceId: "ev-3",
      explanation:
        "尾段通过总结句强调：把被遗忘的角落改造成友好空间，证明更健康、更友好的城市并不一定需要庞大的工程。",
    },
  ],
};
