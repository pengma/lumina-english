import type { OralTrack } from "./speaking-ielts";

export interface Section1Field {
  id: string;
  label: string;
  labelZh: string;
  placeholder: string;
  acceptedAnswers: string[];
  displayAnswer: string;
  trapNote: string;
  trapNoteEn: string;
}

export interface Section1Line {
  speaker: string;
  text: string;
  zh: string;
}

export interface ListeningSection1Task {
  id: string;
  track: OralTrack;
  gradeLevel?: number;
  unitBadge: string;
  title: string;
  titleEn: string;
  context: string;
  contextEn: string;
  accent: "en-US" | "en-GB";
  lines: Section1Line[];
  fields: Section1Field[];
}

export const LISTENING_SECTION1_TASKS: ListeningSection1Task[] = [
  // ================= 小学 1-6 年级信息捕捉填表 =================
  {
    id: "s1-xx-g1-pet-card",
    track: "xiaoxue",
    gradeLevel: 1,
    unitBadge: "小学一年级 · 信息捕捉",
    title: "我的宠物小档案",
    titleEn: "My Little Pet Card",
    context: "听一段一年级简短对话，捕捉宠物种类、颜色和名字。",
    contextEn: "Listen to a Grade 1 dialogue and catch the pet type, color, and name.",
    accent: "en-US",
    lines: [
      {
        speaker: "Teacher",
        text: "Hello, Tom! Do you have a pet at home?",
        zh: "你好，汤姆！你家里有宠物吗？",
      },
      {
        speaker: "Tom",
        text: "Yes! I have a cute cat. Her name is Mimi. That is M-I-M-I.",
        zh: "有的！我有一只可爱的猫。她的名字叫咪咪，拼作 M-I-M-I。",
      },
      {
        speaker: "Teacher",
        text: "What color is Mimi?",
        zh: "咪咪是什么颜色的？",
      },
      {
        speaker: "Tom",
        text: "She is white. She likes fish and milk.",
        zh: "她是白色的。她喜欢鱼和牛奶。",
      },
    ],
    fields: [
      {
        id: "animal",
        label: "Pet Animal",
        labelZh: "宠物种类",
        placeholder: "e.g. cat",
        acceptedAnswers: ["cat", "a cat"],
        displayAnswer: "cat",
        trapNote: "听清关键名词：a cute cat。",
        trapNoteEn: "Listen for the animal word: cat.",
      },
      {
        id: "name",
        label: "Pet Name",
        labelZh: "宠物名字",
        placeholder: "e.g. Mimi",
        acceptedAnswers: ["mimi"],
        displayAnswer: "Mimi",
        trapNote: "注意字母拼读：M-I-M-I。",
        trapNoteEn: "Spelled letter by letter: M-I-M-I.",
      },
      {
        id: "color",
        label: "Color",
        labelZh: "颜色",
        placeholder: "e.g. white",
        acceptedAnswers: ["white"],
        displayAnswer: "white",
        trapNote: "听清颜色词：She is white。",
        trapNoteEn: "Listen for the color: white.",
      },
    ],
  },
  {
    id: "s1-xx-g2-toy-box",
    track: "xiaoxue",
    gradeLevel: 2,
    unitBadge: "小学二年级 · 信息捕捉",
    title: "我的玩具清单",
    titleEn: "My Toy Box List",
    context: "听一段二年级对话，捕捉玩具名称、颜色和数量。",
    contextEn: "Listen to a Grade 2 dialogue and catch the toy name, color, and number.",
    accent: "en-US",
    lines: [
      {
        speaker: "Mom",
        text: "Ben, what toys do you want to take to the park?",
        zh: "本，你想带什么玩具去公园？",
      },
      {
        speaker: "Ben",
        text: "I want to take my blue kite and two small balls.",
        zh: "我想带我的蓝色风筝和两个小球。",
      },
      {
        speaker: "Mom",
        text: "How about your red toy car?",
        zh: "那你的红色玩具车呢？",
      },
      {
        speaker: "Ben",
        text: "No, let us leave the car at home. My sister Amy will bring her pink bike.",
        zh: "不了，车放家里吧。妹妹艾米会带她的粉色自行车。",
      },
    ],
    fields: [
      {
        id: "kiteColor",
        label: "Kite Color",
        labelZh: "风筝颜色",
        placeholder: "e.g. blue",
        acceptedAnswers: ["blue"],
        displayAnswer: "blue",
        trapNote: "听清修饰词：my blue kite。",
        trapNoteEn: "Listen for the color before kite: blue.",
      },
      {
        id: "ballCount",
        label: "Number of Balls",
        labelZh: "球的数量",
        placeholder: "e.g. 2",
        acceptedAnswers: ["2", "two"],
        displayAnswer: "2",
        trapNote: "注意数量词：two small balls（写 2 或 two 均可）。",
        trapNoteEn: "Listen for the number: two (2).",
      },
      {
        id: "sisterToy",
        label: "Amy's Toy",
        labelZh: "妹妹带的玩具",
        placeholder: "e.g. bike",
        acceptedAnswers: ["bike", "pink bike", "a bike", "a pink bike"],
        displayAnswer: "pink bike",
        trapNote: "干扰提示：toy car 留在家，妹妹带的是 pink bike。",
        trapNoteEn: "Toy car stays home; Amy brings her pink bike.",
      },
    ],
  },
  {
    id: "s1-xx-g3-room-tidy",
    track: "xiaoxue",
    gradeLevel: 3,
    unitBadge: "小学三年级 · 信息捕捉",
    title: "寻找房间里的物品",
    titleEn: "Finding Things in the Room",
    context: "听一段三年级居家对话，捕捉物品颜色、位置和天气信息。",
    contextEn: "Listen to a Grade 3 dialogue and catch item colors, locations, and weather.",
    accent: "en-US",
    lines: [
      {
        speaker: "Lucy",
        text: "Dad, it is rainy outside! Where is my yellow umbrella?",
        zh: "爸爸，外面下雨了！我的黄色雨伞在哪儿？",
      },
      {
        speaker: "Dad",
        text: "Is it on the sofa in the living room?",
        zh: "在客厅沙发上吗？",
      },
      {
        speaker: "Lucy",
        text: "No, only my green sweater is on the sofa. Oh, I see the umbrella behind the door!",
        zh: "不在，沙发上只有我的绿毛衣。哦，我看见雨伞在门后面！",
      },
      {
        speaker: "Dad",
        text: "Great! Put on your brown boots, too. We will leave at eight.",
        zh: "太好了！把你的棕色靴子也穿上。我们八点出发。",
      },
    ],
    fields: [
      {
        id: "weather",
        label: "Weather Today",
        labelZh: "今天天气",
        placeholder: "e.g. rainy",
        acceptedAnswers: ["rainy", "rain"],
        displayAnswer: "rainy",
        trapNote: "开头提到 it is rainy outside。",
        trapNoteEn: "Mentioned at the start: rainy.",
      },
      {
        id: "umbrellaPlace",
        label: "Where is the Umbrella?",
        labelZh: "雨伞的位置",
        placeholder: "e.g. behind the door",
        acceptedAnswers: ["behind the door", "door"],
        displayAnswer: "behind the door",
        trapNote: "干扰排除：不在沙发上，而是在 behind the door。",
        trapNoteEn: "Not on the sofa — it is behind the door.",
      },
      {
        id: "time",
        label: "Leaving Time",
        labelZh: "出发时间",
        placeholder: "e.g. 8:00",
        acceptedAnswers: ["8", "8:00", "eight", "8 am", "8:00 am"],
        displayAnswer: "8:00",
        trapNote: "最后一句提到 We will leave at eight。",
        trapNoteEn: "They leave at eight (8:00).",
      },
    ],
  },
  {
    id: "s1-xx-g4-library-card",
    track: "xiaoxue",
    gradeLevel: 4,
    unitBadge: "小学四年级 · 信息捕捉",
    title: "校园图书馆借书登记",
    titleEn: "School Library Borrowing Note",
    context: "听一段四年级校园对话，捕捉借书地点、开放星期、可借数量和姓名拼写。",
    contextEn: "Listen to a Grade 4 dialogue and catch location, day, book limit, and name spelling.",
    accent: "en-US",
    lines: [
      {
        speaker: "Librarian",
        text: "Welcome to our school library! What is your name, please?",
        zh: "欢迎来到学校图书馆！请问你叫什么名字？",
      },
      {
        speaker: "Student",
        text: "My name is Nora. That is N-O-R-A. I am in Class Four.",
        zh: "我叫诺拉，拼作 N-O-R-A。我在四班。",
      },
      {
        speaker: "Librarian",
        text: "Nice to meet you, Nora. The storybook shelf is on the second floor.",
        zh: "很高兴认识你，诺拉。故事书架在二楼。",
      },
      {
        speaker: "Student",
        text: "How many books can I borrow today? Three?",
        zh: "我今天可以借几本书？三本吗？",
      },
      {
        speaker: "Librarian",
        text: "You can borrow two books at a time, and please return them next Friday.",
        zh: "每次可以借两本书，请在下周五归还。",
      },
    ],
    fields: [
      {
        id: "name",
        label: "Student Name",
        labelZh: "学生姓名",
        placeholder: "e.g. Nora",
        acceptedAnswers: ["nora"],
        displayAnswer: "Nora",
        trapNote: "注意字母拼读：N-O-R-A。",
        trapNoteEn: "Spelled N-O-R-A.",
      },
      {
        id: "floor",
        label: "Storybook Floor",
        labelZh: "故事书楼层",
        placeholder: "e.g. second floor",
        acceptedAnswers: ["second", "second floor", "2", "2nd", "2nd floor"],
        displayAnswer: "second floor",
        trapNote: "听清序数词：on the second floor。",
        trapNoteEn: "On the second floor.",
      },
      {
        id: "limit",
        label: "Books Allowed",
        labelZh: "每次可借本数",
        placeholder: "e.g. 2",
        acceptedAnswers: ["2", "two", "two books", "2 books"],
        displayAnswer: "2",
        trapNote: "干扰陷阱：学生猜了 Three，管理员纠正为 two books。",
        trapNoteEn: "Student guessed three; corrected to two books.",
      },
      {
        id: "returnDay",
        label: "Return Day",
        labelZh: "归还星期",
        placeholder: "e.g. Friday",
        acceptedAnswers: ["friday", "next friday"],
        displayAnswer: "Friday",
        trapNote: "最后一句提到 return them next Friday。",
        trapNoteEn: "Return them next Friday.",
      },
    ],
  },
  {
    id: "s1-xx-g5-sports-day",
    track: "xiaoxue",
    gradeLevel: 5,
    unitBadge: "小学五年级 · 信息捕捉",
    title: "校园运动会报名表",
    titleEn: "School Sports Day Sign-Up",
    context: "听一段五年级运动会报名对话，捕捉月份、项目变更、集合时间与需要携带的物品。",
    contextEn: "Listen to a Grade 5 sign-up dialogue and catch the month, event change, time, and item to bring.",
    accent: "en-US",
    lines: [
      {
        speaker: "Coach",
        text: "Hi, Leo! Are you ready for our School Sports Day in October?",
        zh: "嗨，利奥！准备好参加十月的校园运动会了吗？",
      },
      {
        speaker: "Leo",
        text: "Yes! I wanted to join football at first, but now I want to play badminton.",
        zh: "准备好了！我一开始想报足球，但现在想报羽毛球。",
      },
      {
        speaker: "Coach",
        text: "Great choice! The badminton match starts at nine thirty on the playground.",
        zh: "好选择！羽毛球赛九点半在操场开始。",
      },
      {
        speaker: "Leo",
        text: "What should I bring with me?",
        zh: "我需要带什么东西？",
      },
      {
        speaker: "Coach",
        text: "Please wear your sports shoes and bring a bottle of water.",
        zh: "请穿运动鞋，并带一瓶水。",
      },
    ],
    fields: [
      {
        id: "month",
        label: "Month of Sports Day",
        labelZh: "运动会月份",
        placeholder: "e.g. October",
        acceptedAnswers: ["october", "oct"],
        displayAnswer: "October",
        trapNote: "开头提到 School Sports Day in October。",
        trapNoteEn: "Held in October.",
      },
      {
        id: "sport",
        label: "Final Sport Event",
        labelZh: "最终报名项目",
        placeholder: "e.g. badminton",
        acceptedAnswers: ["badminton"],
        displayAnswer: "badminton",
        trapNote: "干扰陷阱：at first 想报 football，but now 改报 badminton。",
        trapNoteEn: "Changed from football to badminton.",
      },
      {
        id: "startTime",
        label: "Start Time",
        labelZh: "开始时间",
        placeholder: "e.g. 9:30",
        acceptedAnswers: ["9:30", "9:30 am", "nine thirty"],
        displayAnswer: "9:30",
        trapNote: "听清时间表达：nine thirty（9:30）。",
        trapNoteEn: "Starts at nine thirty (9:30).",
      },
      {
        id: "drink",
        label: "Drink to Bring",
        labelZh: "需要带的饮品",
        placeholder: "e.g. water",
        acceptedAnswers: ["water", "a bottle of water", "bottle of water"],
        displayAnswer: "water",
        trapNote: "教练提醒带 a bottle of water。",
        trapNoteEn: "Bring a bottle of water.",
      },
    ],
  },
  {
    id: "s1-xx-g6-science-day",
    track: "xiaoxue",
    gradeLevel: 6,
    unitBadge: "小学六年级 · 信息捕捉",
    title: "环保志愿日活动记录",
    titleEn: "Green Earth Volunteer Day",
    context: "听一段六年级校园环保广播，捕捉活动日期、交通方式、集合地点与自带物品。",
    contextEn: "Listen to a Grade 6 notice and catch the day, transport, meeting place, and item to bring.",
    accent: "en-US",
    lines: [
      {
        speaker: "Teacher",
        text: "Good morning, Grade 6! This Saturday is our Green Earth Volunteer Day.",
        zh: "早上好，六年级的同学们！本周六是我们的绿色地球志愿日。",
      },
      {
        speaker: "Teacher",
        text: "We will go to Green Park to plant young trees and pick up plastic bottles.",
        zh: "我们将去绿色公园种小树并捡拾塑料瓶。",
      },
      {
        speaker: "Teacher",
        text: "We planned to take a bus, but Green Park is very close, so we will walk there together.",
        zh: "我们原计划坐公交车，但绿色公园很近，所以我们一起步行去。",
      },
      {
        speaker: "Teacher",
        text: "Please meet at the East Gate at 8:15, and remember to bring a cloth bag and a sun hat.",
        zh: "请在 8:15 到东门集合，记得带一个布袋和一顶遮阳帽。",
      },
    ],
    fields: [
      {
        id: "day",
        label: "Activity Day",
        labelZh: "活动星期",
        placeholder: "e.g. Saturday",
        acceptedAnswers: ["saturday", "this saturday"],
        displayAnswer: "Saturday",
        trapNote: "开头明确说明 This Saturday。",
        trapNoteEn: "This Saturday.",
      },
      {
        id: "transport",
        label: "How to Go",
        labelZh: "出行方式",
        placeholder: "e.g. walk",
        acceptedAnswers: ["walk", "on foot", "walk there"],
        displayAnswer: "walk",
        trapNote: "干扰陷阱：planned to take a bus，但最后决定 walk（步行）。",
        trapNoteEn: "Distractor: planned bus, decided to walk.",
      },
      {
        id: "gate",
        label: "Meeting Gate",
        labelZh: "集合校门",
        placeholder: "e.g. East Gate",
        acceptedAnswers: ["east", "east gate"],
        displayAnswer: "East Gate",
        trapNote: "注意地点：at the East Gate。",
        trapNoteEn: "Meet at the East Gate.",
      },
      {
        id: "bag",
        label: "Bag to Bring",
        labelZh: "自带袋子类型",
        placeholder: "e.g. cloth bag",
        acceptedAnswers: ["cloth bag", "a cloth bag", "cloth"],
        displayAnswer: "cloth bag",
        trapNote: "注意环保短语：a cloth bag。",
        trapNoteEn: "Bring a cloth bag.",
      },
    ],
  },
  {
    id: "s1-pep9-english-club",
    track: "pep9",
    unitBadge: "人教九全 · 中考信息捕捉",
    title: "校园英语社团报名表",
    titleEn: "School English Club Registration",
    context: "听一段社团报名对话，注意听清拼写、时间和地点更正（常见干扰项）。",
    contextEn: "Listen to a school club registration and catch spelling, time, and room corrections.",
    accent: "en-US",
    lines: [
      {
        speaker: "Teacher",
        text: "Good afternoon! Are you here to sign up for the Grade 9 Speaking Club?",
        zh: "下午好！你是来报名九年级英语口语社团的吗？",
      },
      {
        speaker: "Student",
        text: "Yes! My last name is Chen, and my English name is Lucas — that's L-U-C-A-S.",
        zh: "是的！我姓陈，英文名是 Lucas，拼作 L-U-C-A-S。",
      },
      {
        speaker: "Teacher",
        text: "Got it, Lucas. We used to meet on Tuesday afternoons, oh sorry, we moved it to Thursday at 4:30.",
        zh: "记下了，Lucas。我们以前是周二下午活动，哦抱歉，现在改到周四下午 4:30 了。",
      },
      {
        speaker: "Student",
        text: "Thursday at 4:30 works great. Is it still in Room 204?",
        zh: "周四 4:30 很合适。还是在 204 教室吗？",
      },
      {
        speaker: "Teacher",
        text: "Room 204 is being painted this month, so we'll use Room 308 instead. And please bring a notebook; the club is completely free, though the handbook costs 15 yuan.",
        zh: "204 教室这个月在粉刷，所以我们改用 308 教室。请带一本笔记本；社团本身免费，不过手册费是 15 元。",
      },
    ],
    fields: [
      {
        id: "name",
        label: "Student's English Name",
        labelZh: "学生英文名（拼写）",
        placeholder: "e.g. Lucas",
        acceptedAnswers: ["lucas"],
        displayAnswer: "Lucas",
        trapNote: "注意字母逐个拼读 L-U-C-A-S，不要写成 Lukas。",
        trapNoteEn: "Spelled letter by letter as L-U-C-A-S.",
      },
      {
        id: "day",
        label: "Meeting Day",
        labelZh: "活动星期",
        placeholder: "e.g. Thursday",
        acceptedAnswers: ["thursday", "thurs"],
        displayAnswer: "Thursday",
        trapNote: "干扰陷阱：先说了 Tuesday（以前的时间），紧接着用 oh sorry 修正为 Thursday。",
        trapNoteEn: "Distractor: Tuesday was the old schedule; corrected to Thursday.",
      },
      {
        id: "time",
        label: "Start Time",
        labelZh: "开始时间",
        placeholder: "e.g. 4:30",
        acceptedAnswers: ["4:30", "4:30 pm", "4:30pm", "16:30"],
        displayAnswer: "4:30",
        trapNote: "抓核心数字 4:30，写作 4:30 或 4:30 pm 均正确。",
        trapNoteEn: "Key time is 4:30 (pm).",
      },
      {
        id: "room",
        label: "Room Number",
        labelZh: "教室编号",
        placeholder: "e.g. 308",
        acceptedAnswers: ["308", "room 308"],
        displayAnswer: "308",
        trapNote: "干扰陷阱：学生先问 204，老师说正在粉刷，改为 308。",
        trapNoteEn: "Distractor: Room 204 is being painted; moved to Room 308.",
      },
      {
        id: "fee",
        label: "Handbook Cost (yuan)",
        labelZh: "手册费用（元）",
        placeholder: "e.g. 15",
        acceptedAnswers: ["15", "15 yuan", "¥15"],
        displayAnswer: "15",
        trapNote: "干扰陷阱：先听到 completely free（社团免费），但题目问的是手册费 15 yuan。",
        trapNoteEn: "Distractor: club is free, but the handbook costs 15 yuan.",
      },
    ],
  },
  {
    id: "s1-pep9-science-trip",
    track: "pep9",
    unitBadge: "人教九全 · 中考研学通知",
    title: "科技馆周末研学记录",
    titleEn: "Science Museum Field Trip Notes",
    context: "模拟中考听力独白填表题：注意出发时间变更、集合大门与联系电话。",
    contextEn: "Zhongkao-style monologue form: watch for time changes, gate name, and phone number.",
    accent: "en-US",
    lines: [
      {
        speaker: "Guide",
        text: "Attention please, Grade 9 students! Here is the updated plan for Saturday's Science Museum trip.",
        zh: "九年级的同学们请注意！这是周六科技馆研学的最新安排。",
      },
      {
        speaker: "Guide",
        text: "Our school bus was planned to leave at 8:00, but because of heavy morning traffic, we will depart at 7:45 sharp.",
        zh: "校车原计划 8:00 出发，但考虑到早高峰堵车，我们将准时在 7:45 发车。",
      },
      {
        speaker: "Guide",
        text: "Please gather at the West Gate, not the South Gate. Our main exhibition is about Green Energy.",
        zh: "请在西门集合，不是南门。我们的主展区主题是绿色能源。",
      },
      {
        speaker: "Guide",
        text: "If you are running late, call Mr. Wang at 852-6419. Remember to wear comfortable shoes!",
        zh: "如果你快迟到了，请拨打王老师电话 852-6419。记得穿舒适的鞋子！",
      },
    ],
    fields: [
      {
        id: "depart",
        label: "New Departure Time",
        labelZh: "最新出发时间",
        placeholder: "e.g. 7:45",
        acceptedAnswers: ["7:45", "7:45 am", "7:45am", "07:45"],
        displayAnswer: "7:45",
        trapNote: "干扰陷阱：8:00 是原计划，but 后面的 7:45 才是最终出发时间。",
        trapNoteEn: "Distractor: 8:00 was original; updated to 7:45.",
      },
      {
        id: "gate",
        label: "Meeting Gate",
        labelZh: "集合校门",
        placeholder: "e.g. West Gate",
        acceptedAnswers: ["west", "west gate"],
        displayAnswer: "West Gate",
        trapNote: "否定排除：明确说了 not the South Gate，正确地点是 West Gate。",
        trapNoteEn: "Explicit negation: not the South Gate -> West Gate.",
      },
      {
        id: "topic",
        label: "Main Exhibition Topic",
        labelZh: "主展区主题",
        placeholder: "two words",
        acceptedAnswers: ["green energy"],
        displayAnswer: "Green Energy",
        trapNote: "注意两词短语拼写：Green Energy。",
        trapNoteEn: "Two-word noun phrase: Green Energy.",
      },
      {
        id: "phone",
        label: "Mr. Wang's Phone",
        labelZh: "王老师联系电话",
        placeholder: "e.g. 852-6419",
        acceptedAnswers: ["852-6419", "8526419"],
        displayAnswer: "852-6419",
        trapNote: "数字听辨训练：852-6419（带或不带连字符均可）。",
        trapNoteEn: "Number dictation: 852-6419.",
      },
    ],
  },
  {
    id: "s1-ielts-sports-centre",
    track: "ielts",
    unitBadge: "IELTS Section 1",
    title: "城市运动中心会员登记",
    titleEn: "Riverside Sports Centre Membership",
    context: "地道雅思 Section 1 英音对话：重点训练姓氏拼读、价格更正、邮编与日期捕捉。",
    contextEn: "Authentic IELTS Section 1 UK dialogue: surname spelling, fee correction, postcode, and date.",
    accent: "en-GB",
    lines: [
      {
        speaker: "Receptionist",
        text: "Good morning, Riverside Sports Centre. How can I help you today?",
        zh: "早上好，河滨运动中心。请问有什么可以帮您？",
      },
      {
        speaker: "Caller",
        text: "Hi, I'd like to sign up for a student swimming pass. My surname is Parker — sorry, with a B, Barker. That's B-A-R-K-E-R.",
        zh: "你好，我想办理一张学生游泳卡。我姓 Parker——抱歉，是 B 开头，Barker，拼作 B-A-R-K-E-R。",
      },
      {
        speaker: "Receptionist",
        text: "Thank you, Barker. And could I take your postcode for our records?",
        zh: "谢谢，Barker。能告诉我您的邮编以便登记吗？",
      },
      {
        speaker: "Caller",
        text: "Sure, it's N-W-4, 7-K-L.",
        zh: "当然，是 NW4 7KL。",
      },
      {
        speaker: "Receptionist",
        text: "Lovely. A standard monthly pass is 42 pounds, but with a valid student card it's only 28 pounds. Would you like to start on the 14th of October?",
        zh: "好的。标准月卡是 42 英镑，但凭有效学生证只要 28 英镑。您想从 10 月 14 日开始吗？",
      },
      {
        speaker: "Caller",
        text: "Actually, I have exams until then, so let's make it the 19th of October instead.",
        zh: "其实我那之前都有考试，还是改成 10 月 19 日吧。",
      },
    ],
    fields: [
      {
        id: "surname",
        label: "Applicant Surname",
        labelZh: "申请人姓氏",
        placeholder: "Surname",
        acceptedAnswers: ["barker"],
        displayAnswer: "Barker",
        trapNote: "典型雅思自我纠正：先误读/听成 Parker，随后纠正为 B-A-R-K-E-R。",
        trapNoteEn: "Classic IELTS self-correction: Parker -> B-A-R-K-E-R.",
      },
      {
        id: "postcode",
        label: "Postcode",
        labelZh: "英国邮编",
        placeholder: "e.g. NW4 7KL",
        acceptedAnswers: ["nw4 7kl", "nw47kl"],
        displayAnswer: "NW4 7KL",
        trapNote: "字母+数字混合拼读：NW4 7KL，空格可省略。",
        trapNoteEn: "Alphanumeric postcode: NW4 7KL.",
      },
      {
        id: "price",
        label: "Student Monthly Fee (£)",
        labelZh: "学生月卡费用（英镑）",
        placeholder: "e.g. 28",
        acceptedAnswers: ["28", "£28", "28 pounds"],
        displayAnswer: "28",
        trapNote: "价格干扰：42 pounds 是标准价，学生卡优惠价才是 28 pounds。",
        trapNoteEn: "Price distractor: £42 is standard; student rate is £28.",
      },
      {
        id: "startDate",
        label: "Start Date",
        labelZh: "生效日期",
        placeholder: "e.g. 19 October",
        acceptedAnswers: ["19 october", "october 19", "19th october", "october 19th", "19th of october", "oct 19", "19 oct"],
        displayAnswer: "19 October",
        trapNote: "日期干扰：接待员提议 14th of October，说话人用 Actually 改为 19th of October。",
        trapNoteEn: "Date distractor: 14 October rejected -> changed to 19 October.",
      },
    ],
  },
  {
    id: "s1-ielts-bike-rental",
    track: "ielts",
    unitBadge: "IELTS Section 1",
    title: "校园共享单车租赁咨询",
    titleEn: "Campus Bike Rental Booking",
    context: "雅思高频租借场景：捕捉车型选择、押金数额、取车地点与电子邮箱拼写。",
    contextEn: "IELTS rental scenario: catch bike type, deposit amount, pickup spot, and contact detail.",
    accent: "en-GB",
    lines: [
      {
        speaker: "Staff",
        text: "Hello, Greenfield Campus Bikes. Would you like to book a city bike or an electric bike?",
        zh: "你好，绿野校园单车。您想预订城市自行车还是电动助力车？",
      },
      {
        speaker: "Student",
        text: "I thought about an electric one, but the hills aren't too steep, so a city bike is fine.",
        zh: "我原本考虑电动车，不过坡不算太陡，所以城市自行车就行。",
      },
      {
        speaker: "Staff",
        text: "Great choice. The weekly rent is 18 pounds, and we also ask for a refundable deposit of 35 pounds.",
        zh: "好选择。周租金是 18 英镑，我们还需要 35 英镑的可退押金。",
      },
      {
        speaker: "Student",
        text: "No problem. Where should I pick it up? Outside the main library?",
        zh: "没问题。我在哪取车？主图书馆外面吗？",
      },
      {
        speaker: "Staff",
        text: "We moved our pickup rack last week. You'll find it right behind the Student Union. And could you confirm your booking code? It's G-R-2-0-9.",
        zh: "我们上周把取车架搬走了，现在就在学生会大楼后面。请记好您的预订码：GR209。",
      },
    ],
    fields: [
      {
        id: "bikeType",
        label: "Selected Bike Type",
        labelZh: "最终所选车型",
        placeholder: "e.g. city bike",
        acceptedAnswers: ["city", "city bike"],
        displayAnswer: "city bike",
        trapNote: "心理转折干扰：先说 thought about an electric one，但最后选了 city bike。",
        trapNoteEn: "Distractor: considered electric bike, chose city bike.",
      },
      {
        id: "deposit",
        label: "Refundable Deposit (£)",
        labelZh: "可退押金（英镑）",
        placeholder: "e.g. 35",
        acceptedAnswers: ["35", "£35", "35 pounds"],
        displayAnswer: "35",
        trapNote: "区分租金与押金：18 是周租金，35 才是 refundable deposit。",
        trapNoteEn: "Distinguish rent (£18) from refundable deposit (£35).",
      },
      {
        id: "pickup",
        label: "Pickup Location",
        labelZh: "取车地点",
        placeholder: "e.g. Student Union",
        acceptedAnswers: ["student union", "behind the student union", "behind student union"],
        displayAnswer: "Student Union",
        trapNote: "地点更正：排除了 main library，改为 behind the Student Union。",
        trapNoteEn: "Location change: moved from main library to behind the Student Union.",
      },
      {
        id: "code",
        label: "Booking Code",
        labelZh: "预订编码",
        placeholder: "e.g. GR209",
        acceptedAnswers: ["gr209", "gr-209", "gr 209"],
        displayAnswer: "GR209",
        trapNote: "字母数字组合：G-R-2-0-9。",
        trapNoteEn: "Booking reference: GR209.",
      },
    ],
  },
];

function normalizeAnswer(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/[£¥$,]/g, "")
    .replace(/\s+/g, " ");
}

export function checkSection1Answer(userInput: string, acceptedAnswers: string[]): boolean {
  const norm = normalizeAnswer(userInput);
  if (!norm) return false;
  const compact = norm.replace(/[\s-]/g, "");
  return acceptedAnswers.some((ans) => {
    const target = normalizeAnswer(ans);
    return norm === target || compact === target.replace(/[\s-]/g, "");
  });
}
