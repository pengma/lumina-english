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
