import fs from "node:fs";
import path from "node:path";

const envPath = path.join(process.cwd(), ".env.local");
const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
}
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const HEADERS = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
};

// 40 Primary School Reading Passages (Grades 1-6: G1:7, G2:7, G3:7, G4:7, G5:6, G6:6)
// Strictly matched to each grade's vocabulary and sentence complexity!
const READING_SEEDS = [
  // ================= GRADE 1 (7 passages) =================
  {
    grade: 1,
    title: "My Little Red Apple",
    titleZh: "我的小红苹果",
    kicker: "一年级阅读 · 水果与颜色",
    paragraphs: [
      {
        id: "p1",
        text: "Hello! My name is Tom. I am six years old. I have a big red apple. It is very sweet. I like apples and pears.",
        zh: "你好！我叫汤姆。我六岁了。我有一个大大的红苹果。它很甜。我喜欢苹果和梨。",
        ev: "I have a big red apple.",
      },
      {
        id: "p2",
        text: "Mom gives me a cup of milk too. I eat my apple and drink my milk every morning. I am very happy!",
        zh: "妈妈也给了我一杯牛奶。我每天早上吃苹果喝牛奶。我很开心！",
        ev: "I eat my apple and drink my milk every morning.",
      },
    ],
    questions: [
      ["1. What color is Tom's apple?", ["Green", "Red", "Yellow", "Blue"], 1, "ev-1", "文中提到 Tom 有一个大红苹果（a big red apple）。"],
      ["2. What does Tom drink every morning?", ["Juice", "Water", "Milk", "Tea"], 2, "ev-2", "文中第二段提到 Tom 每天早上喝牛奶（drink my milk）。"],
      ["3. How old is Tom?", ["Five", "Six", "Seven", "Eight"], 1, "ev-1", "第一段说 I am six years old，Tom 六岁了。"],
    ],
  },
  {
    grade: 1,
    title: "Mimi the White Cat",
    titleZh: "小白猫咪咪",
    kicker: "一年级阅读 · 可爱宠物",
    paragraphs: [
      {
        id: "p1",
        text: "I have a cute cat. Her name is Mimi. Mimi is white. She has two small ears and a pink nose.",
        zh: "我有一只可爱的猫。她的名字叫咪咪。咪咪是白色的。她有两只小耳朵和一个粉红鼻子。",
        ev: "Mimi is white.",
      },
      {
        id: "p2",
        text: "Mimi likes fish very much. She does not like bananas. Every day, she plays with a red ball.",
        zh: "咪咪非常喜欢吃鱼。她不喜欢香蕉。每天她都玩一个红球。",
        ev: "Mimi likes fish very much.",
      },
    ],
    questions: [
      ["1. What animal is Mimi?", ["A dog", "A bird", "A cat", "A duck"], 2, "ev-1", "第一句提到 I have a cute cat. Her name is Mimi."],
      ["2. What food does Mimi like?", ["Fish", "Bananas", "Bread", "Cake"], 0, "ev-2", "第二段提到 Mimi likes fish very much."],
      ["3. What color is Mimi's ball?", ["Blue", "Green", "Yellow", "Red"], 3, "ev-2", "第二段最后一句提到 she plays with a red ball。"],
    ],
  },
  {
    grade: 1,
    title: "My Schoolbag",
    titleZh: "我的书包",
    kicker: "一年级阅读 · 校园文具",
    paragraphs: [
      {
        id: "p1",
        text: "Look at my new schoolbag! It is blue and yellow. In my bag, I have three books and one green ruler.",
        zh: "看我的新书包！它是蓝黄相间的。在我的书包里，我有三本书和一把绿尺子。",
        ev: "In my bag, I have three books and one green ruler.",
      },
      {
        id: "p2",
        text: "I also have two red pencils. I love my schoolbag. I take it to school every day.",
        zh: "我还有两支红铅笔。我喜欢我的书包。我每天带它去上学。",
        ev: "I also have two red pencils.",
      },
    ],
    questions: [
      ["1. How many books are in the bag?", ["Two", "Three", "Four", "Five"], 1, "ev-1", "第一段提到 I have three books。"],
      ["2. What color is the ruler?", ["Red", "Blue", "Green", "White"], 2, "ev-1", "文中提到一把绿尺子（one green ruler）。"],
      ["3. How many pencils are in the bag?", ["One", "Two", "Three", "Six"], 1, "ev-2", "第二段说 I also have two red pencils。"],
    ],
  },
  {
    grade: 1,
    title: "Animals on Grandpa's Farm",
    titleZh: "爷爷农场上的动物",
    kicker: "一年级阅读 · 农场动物",
    paragraphs: [
      {
        id: "p1",
        text: "Grandpa has a big farm. On the farm, I see two yellow ducks and one black dog. The dog is friendly.",
        zh: "爷爷有一个大农场。在农场上，我看见两只黄鸭子和一只黑狗。小狗很友好。",
        ev: "On the farm, I see two yellow ducks and one black dog.",
      },
      {
        id: "p2",
        text: "I also see a white sheep and a pink pig. The pig likes to eat and sleep. I love Grandpa's farm!",
        zh: "我还看见一只白绵羊和一头粉红猪。小猪喜欢吃和睡。我爱爷爷的农场！",
        ev: "I also see a white sheep and a pink pig.",
      },
    ],
    questions: [
      ["1. What color is the dog?", ["White", "Yellow", "Black", "Pink"], 2, "ev-1", "第一段提到 one black dog。"],
      ["2. How many ducks are on the farm?", ["One", "Two", "Three", "Four"], 1, "ev-1", "文中说 two yellow ducks。"],
      ["3. Which animal is pink?", ["The sheep", "The duck", "The dog", "The pig"], 3, "ev-2", "第二段提到 a pink pig。"],
    ],
  },
  {
    grade: 1,
    title: "Good Morning, Miss Wang",
    titleZh: "早上好，王老师",
    kicker: "一年级阅读 · 礼貌问候",
    paragraphs: [
      {
        id: "p1",
        text: "It is morning. Lily goes to school. She meets Miss Wang at the school gate. Lily says, 'Good morning, Miss Wang!'",
        zh: "现在是早上。莉莉去上学。她在校门口遇见了王老师。莉莉说：“早上好，王老师！”",
        ev: "She meets Miss Wang at the school gate.",
      },
      {
        id: "p2",
        text: "Miss Wang smiles and says, 'Good morning, Lily!' Lily is a polite student. Everyone likes her.",
        zh: "王老师笑着说：“早上好，莉莉！”莉莉是个有礼貌的学生。大家都喜欢她。",
        ev: "Lily is a polite student.",
      },
    ],
    questions: [
      ["1. Who is Miss Wang?", ["Lily's mom", "Lily's teacher", "Lily's sister", "A doctor"], 1, "ev-1", "在校门口问候 Miss Wang，且第二段说 Lily is a polite student，可知王老师是老师。"],
      ["2. When does Lily meet Miss Wang?", ["In the morning", "At night", "In the afternoon", "At noon"], 0, "ev-1", "第一句提到 It is morning。"],
      ["3. Where do they meet?", ["In the park", "At home", "At the school gate", "On a bus"], 2, "ev-1", "文中明确提到 at the school gate。"],
    ],
  },
  {
    grade: 1,
    title: "Yummy Lunch Time",
    titleZh: "美味的午餐时间",
    kicker: "一年级阅读 · 食物饮品",
    paragraphs: [
      {
        id: "p1",
        text: "It is twelve o'clock. It is time for lunch! Ben has rice and chicken today. Chicken is his favorite food.",
        zh: "现在十二点了。该吃午饭了！本今天吃米饭和鸡肉。鸡肉是他最喜欢的食物。",
        ev: "Ben has rice and chicken today.",
      },
      {
        id: "p2",
        text: "Ben also drinks some orange juice. After lunch, he eats a sweet grape. What a nice lunch!",
        zh: "本还喝了一些橙汁。午饭后，他吃了一颗甜葡萄。多美味的午餐啊！",
        ev: "Ben also drinks some orange juice.",
      },
    ],
    questions: [
      ["1. What time is it?", ["Ten o'clock", "Eleven o'clock", "Twelve o'clock", "Two o'clock"], 2, "ev-1", "第一句说 It is twelve o'clock。"],
      ["2. What is Ben's favorite food?", ["Bread", "Chicken", "Noodles", "Cake"], 1, "ev-1", "文中说 Chicken is his favorite food。"],
      ["3. What does Ben drink?", ["Milk", "Water", "Orange juice", "Tea"], 2, "ev-2", "第二段提到 Ben also drinks some orange juice。"],
    ],
  },
  {
    grade: 1,
    title: "Five Little Birds",
    titleZh: "五只小鸟",
    kicker: "一年级阅读 · 数字与自然",
    paragraphs: [
      {
        id: "p1",
        text: "Look at the big green tree! One, two, three, four, five! There are five little birds in the tree.",
        zh: "看那棵绿色的大树！一、二、三、四、五！树上有五只小鸟。",
        ev: "There are five little birds in the tree.",
      },
      {
        id: "p2",
        text: "Two birds are blue and three birds are yellow. They sing a happy song together in the sun.",
        zh: "两只小鸟是蓝色的，三只小鸟是黄色的。它们在阳光下一起唱着欢快的歌。",
        ev: "Two birds are blue and three birds are yellow.",
      },
    ],
    questions: [
      ["1. How many birds are in the tree?", ["Three", "Four", "Five", "Six"], 2, "ev-1", "文中说 There are five little birds in the tree。"],
      ["2. How many birds are yellow?", ["Two", "Three", "Four", "Five"], 1, "ev-2", "第二段提到 three birds are yellow。"],
      ["3. What are the birds doing?", ["Sleeping", "Eating", "Singing", "Swimming"], 2, "ev-2", "第二段说 They sing a happy song together。"],
    ],
  },

  // ================= GRADE 2 (7 passages) =================
  {
    grade: 2,
    title: "My Happy Family",
    titleZh: "我幸福的家庭",
    kicker: "二年级阅读 · 家庭成员",
    paragraphs: [
      {
        id: "p1",
        text: "Hi! I am Sam. There are four people in my family: my dad, my mom, my little sister, and me. My dad is tall and strong. My mom is kind.",
        zh: "嗨！我是山姆。我家有四口人：爸爸、妈妈、妹妹和我。我爸爸又高又壮。我妈妈很善良。",
        ev: "There are four people in my family: my dad, my mom, my little sister, and me.",
      },
      {
        id: "p2",
        text: "My little sister is four years old. She can sing and dance well. On Sundays, we often go to the park together.",
        zh: "我妹妹四岁了。她唱歌跳舞都很棒。每周日，我们经常一起去公园。",
        ev: "She can sing and dance well.",
      },
    ],
    questions: [
      ["1. How many people are in Sam's family?", ["Three", "Four", "Five", "Six"], 1, "ev-1", "第一段提到 There are four people in my family。"],
      ["2. What can Sam's sister do well?", ["Swim", "Ride a bike", "Sing and dance", "Cook"], 2, "ev-2", "第二段提到 She can sing and dance well。"],
      ["3. Where do they often go on Sundays?", ["To the zoo", "To the park", "To school", "To a shop"], 1, "ev-2", "文中最后一句提到 we often go to the park together。"],
    ],
  },
  {
    grade: 2,
    title: "Flying a Bird Kite",
    titleZh: "放小鸟风筝",
    kicker: "二年级阅读 · 玩具与户外",
    paragraphs: [
      {
        id: "p1",
        text: "Today is a nice day. Mia and her brother Leo go to the park. Leo has a red ball, and Mia has a big blue kite. The kite looks like a bird.",
        zh: "今天天气真好。米娅和弟弟利奥去公园。利奥有一个红球，米娅有一个大蓝风筝。风筝像一只小鸟。",
        ev: "Mia has a big blue kite. The kite looks like a bird.",
      },
      {
        id: "p2",
        text: "Mia runs fast on the grass, and her kite flies high in the sky! Leo jumps and claps his hands. They have so much fun.",
        zh: "米娅在草地上快跑，她的风筝高高飞上了天空！利奥跳起来拍手。他们玩得太开心了。",
        ev: "Mia runs fast on the grass, and her kite flies high in the sky!",
      },
    ],
    questions: [
      ["1. Who goes to the park with Mia?", ["Her sister", "Her brother Leo", "Her uncle", "Her teacher"], 1, "ev-1", "第一段提到 Mia and her brother Leo go to the park。"],
      ["2. What does Mia's kite look like?", ["A fish", "A plane", "A bird", "A cat"], 2, "ev-1", "文中说 The kite looks like a bird。"],
      ["3. What toy does Leo have?", ["A red ball", "A toy car", "A bike", "A boat"], 0, "ev-1", "第一段提到 Leo has a red ball。"],
    ],
  },
  {
    grade: 2,
    title: "Going to Grandma's House",
    titleZh: "去奶奶家",
    kicker: "二年级阅读 · 交通工具",
    paragraphs: [
      {
        id: "p1",
        text: "Grandpa and Grandma live in a small town. This weekend, Jack and his parents go to visit them by train. The train is long and fast.",
        zh: "爷爷奶奶住在一个小镇上。这个周末，杰克和父母坐火车去看望他们。火车又长又快。",
        ev: "This weekend, Jack and his parents go to visit them by train.",
      },
      {
        id: "p2",
        text: "On the train, Jack looks out the window. He sees green hills, little boats on a river, and a white plane in the sky!",
        zh: "在火车上，杰克看向窗外。他看见青山、河上的小船，还有天上的一架白飞机！",
        ev: "He sees green hills, little boats on a river, and a white plane in the sky!",
      },
    ],
    questions: [
      ["1. How does Jack go to Grandma's house?", ["By bus", "By car", "By train", "By ship"], 2, "ev-1", "第一段说 go to visit them by train。"],
      ["2. What does Jack see on the river?", ["Big ships", "Little boats", "Yellow ducks", "Fish"], 1, "ev-2", "第二段提到 little boats on a river。"],
      ["3. What color is the plane in the sky?", ["White", "Blue", "Red", "Black"], 0, "ev-2", "第二段最后提到 a white plane in the sky。"],
    ],
  },
  {
    grade: 2,
    title: "My Cute Robot Toy",
    titleZh: "我可爱的机器人玩具",
    kicker: "二年级阅读 · 身体部位与玩具",
    paragraphs: [
      {
        id: "p1",
        text: "Uncle Li gives Ben a birthday gift. It is a cool robot! The robot has a round head, two bright eyes, and two long arms.",
        zh: "李叔叔送给本一份生日礼物。它是一个很酷的机器人！机器人有一个圆脑袋、两只明亮的眼睛和两条长手臂。",
        ev: "The robot has a round head, two bright eyes, and two long arms.",
      },
      {
        id: "p2",
        text: "It can walk on its two feet and sing English songs. Ben loves his new robot and plays with it after school.",
        zh: "它能用双脚走路，还会唱英文歌。本很爱他的新机器人，放学后就和它玩。",
        ev: "It can walk on its two feet and sing English songs.",
      },
    ],
    questions: [
      ["1. Who gives Ben the robot?", ["His dad", "His grandpa", "Uncle Li", "Aunt May"], 2, "ev-1", "第一句说 Uncle Li gives Ben a birthday gift。"],
      ["2. What does the robot's head look like?", ["Square", "Round", "Small", "Long"], 1, "ev-1", "第一段提到 a round head。"],
      ["3. What can the robot do?", ["Swim and jump", "Walk and sing", "Draw and run", "Cook"], 1, "ev-2", "第二段说 It can walk on its two feet and sing English songs。"],
    ],
  },
  {
    grade: 2,
    title: "Learning to Swim",
    titleZh: "学游泳",
    kicker: "二年级阅读 · 运动与动作",
    paragraphs: [
      {
        id: "p1",
        text: "Summer is hot. Max goes to the swimming pool with his dad. At first, Max cannot swim, so he holds a blue kickboard.",
        zh: "夏天很热。麦克斯和爸爸去游泳池。一开始，麦克斯不会游泳，所以他扶着一块蓝色的浮板。",
        ev: "At first, Max cannot swim, so he holds a blue kickboard.",
      },
      {
        id: "p2",
        text: "Dad teaches him to move his arms and kick his legs. Soon, Max can swim all by himself! He feels like a happy fish.",
        zh: "爸爸教他划动手臂和踢腿。很快，麦克斯就能自己游泳了！他觉得自己像一条快乐的小鱼。",
        ev: "Soon, Max can swim all by himself!",
      },
    ],
    questions: [
      ["1. Who teaches Max to swim?", ["His mom", "His dad", "His brother", "His uncle"], 1, "ev-2", "第二段开头提到 Dad teaches him。"],
      ["2. What color is Max's kickboard?", ["Red", "Yellow", "Blue", "Green"], 2, "ev-1", "第一段说 he holds a blue kickboard。"],
      ["3. Can Max swim at the end?", ["Yes, he can.", "No, he can't.", "Only in winter.", "We don't know."], 0, "ev-2", "第二段明确说明 Soon, Max can swim all by himself!"],
    ],
  },
  {
    grade: 2,
    title: "Baby Cousin's Visit",
    titleZh: "小表弟来做客",
    kicker: "二年级阅读 · 亲人拜访",
    paragraphs: [
      {
        id: "p1",
        text: "Aunt May comes to Anna's home with baby cousin Tim. Tim is only one year old. He has a big smile and two tiny teeth.",
        zh: "梅阿姨带着小表弟蒂姆来到安娜家。蒂姆只有一岁。他笑容灿烂，长着两颗小小牙齿。",
        ev: "Tim is only one year old. He has a big smile and two tiny teeth.",
      },
      {
        id: "p2",
        text: "Anna gives Tim a soft toy car. Tim laughs and claps his little hands. Everyone in the room is very happy.",
        zh: "安娜给了蒂姆一辆软软的玩具车。蒂姆哈哈大笑，拍起小手。房间里的每个人都非常开心。",
        ev: "Anna gives Tim a soft toy car.",
      },
    ],
    questions: [
      ["1. How old is baby cousin Tim?", ["One year old", "Two years old", "Three years old", "Four years old"], 0, "ev-1", "第一段说 Tim is only one year old。"],
      ["2. What does Anna give Tim?", ["A kite", "A ball", "A soft toy car", "A book"], 2, "ev-2", "第二段提到 Anna gives Tim a soft toy car。"],
      ["3. Who brings Tim to Anna's home?", ["Grandma", "Aunt May", "Uncle Li", "Miss Li"], 1, "ev-1", "第一句提到 Aunt May comes to Anna's home with baby cousin Tim。"],
    ],
  },
  {
    grade: 2,
    title: "Riding My Green Bike",
    titleZh: "骑我的绿色自行车",
    kicker: "二年级阅读 · 日常运动",
    paragraphs: [
      {
        id: "p1",
        text: "Noah has a new green bike. Every afternoon, he puts on his helmet and rides in the park. He keeps both hands on the bars.",
        zh: "诺亚有一辆新的绿色自行车。每天下午，他戴上头盔在公园里骑车。他双手扶稳车把。",
        ev: "Noah has a new green bike.",
      },
      {
        id: "p2",
        text: "Sometimes his dog runs beside the bike. Noah rides slowly and safely. He loves his green bike very much!",
        zh: "有时他的小狗在自行车旁奔跑。诺亚骑得又慢又安全。他非常喜欢他的绿色自行车！",
        ev: "Sometimes his dog runs beside the bike.",
      },
    ],
    questions: [
      ["1. What color is Noah's bike?", ["Blue", "Red", "Green", "Yellow"], 2, "ev-1", "第一句说 Noah has a new green bike。"],
      ["2. When does Noah ride his bike?", ["Every morning", "Every afternoon", "At night", "Only on Friday"], 1, "ev-1", "文中说 Every afternoon, he puts on his helmet and rides..."],
      ["3. Who sometimes runs beside Noah's bike?", ["His cat", "His sister", "His dog", "A bird"], 2, "ev-2", "第二段第一句提到 Sometimes his dog runs beside the bike。"],
    ],
  },

  // ================= GRADE 3 (7 passages) =================
  {
    grade: 3,
    title: "My Tidy Bedroom",
    titleZh: "我整洁的卧室",
    kicker: "三年级阅读 · 家居与房间",
    paragraphs: [
      {
        id: "p1",
        text: "Welcome to my home! My bedroom is not very big, but it is bright and clean. There is a blue bed near the window and a brown desk beside it.",
        zh: "欢迎来到我家！我的卧室不大，但明亮又整洁。窗户旁边有一张蓝色的床，床边有一张棕色书桌。",
        ev: "There is a blue bed near the window and a brown desk beside it.",
      },
      {
        id: "p2",
        text: "On my desk, there is a small lamp and a cup of water. Under the bed, I keep a big box for my toys and shoes. I clean my room every Saturday.",
        zh: "我的书桌上有一盏小台灯和一杯水。床下面放着一个大盒子装我的玩具和鞋子。我每周六都打扫房间。",
        ev: "Under the bed, I keep a big box for my toys and shoes.",
      },
    ],
    questions: [
      ["1. Where is the blue bed?", ["In the kitchen", "Near the window", "Behind the sofa", "Under the tree"], 1, "ev-1", "第一段明确提到 a blue bed near the window。"],
      ["2. What is under the bed?", ["A lamp", "A cup", "A big box", "A cat"], 2, "ev-2", "第二段提到 Under the bed, I keep a big box。"],
      ["3. When does the writer clean the room?", ["Every Monday", "Every Friday", "Every Saturday", "Every Sunday"], 2, "ev-2", "最后一句说 I clean my room every Saturday。"],
    ],
  },
  {
    grade: 3,
    title: "Shopping for Winter Clothes",
    titleZh: "买冬天的衣服",
    kicker: "三年级阅读 · 服饰与季节",
    paragraphs: [
      {
        id: "p1",
        text: "It is getting cold outside. Lucy goes to a clothes shop with her mom. She tries on a warm yellow sweater and a pair of blue trousers.",
        zh: "外面越来越冷了。露西和妈妈去一家服装店。她试穿了一件暖和的黄色毛衣和一条蓝色裤子。",
        ev: "She tries on a warm yellow sweater and a pair of blue trousers.",
      },
      {
        id: "p2",
        text: "Mom also buys her a red hat and thick white socks. Now Lucy is ready for the cold winter mornings!",
        zh: "妈妈还给她买了一顶红帽子和厚厚的白袜子。现在露西准备好迎接寒冷的冬日早晨了！",
        ev: "Mom also buys her a red hat and thick white socks.",
      },
    ],
    questions: [
      ["1. What color is Lucy's new sweater?", ["Red", "Yellow", "White", "Green"], 1, "ev-1", "第一段说 a warm yellow sweater。"],
      ["2. What else does Mom buy for Lucy?", ["A pink dress", "Shorts", "A red hat and white socks", "An umbrella"], 2, "ev-2", "第二段提到 a red hat and thick white socks。"],
      ["3. Why do they buy these clothes?", ["It is getting hot.", "It is getting cold.", "For swimming.", "For a party."], 1, "ev-1", "第一句说明 It is getting cold outside。"],
    ],
  },
  {
    grade: 3,
    title: "The Sun, the Moon, and the Stars",
    titleZh: "太阳、月亮和星星",
    kicker: "三年级阅读 · 自然天象",
    paragraphs: [
      {
        id: "p1",
        text: "In the daytime, the bright sun shines in the blue sky. It makes the trees and green grass grow tall. Birds sing happily in the warm sunlight.",
        zh: "白天，明亮的太阳在蓝天上闪耀。它让树木和绿草长得高高的。小鸟在温暖的阳光下欢快地歌唱。",
        ev: "In the daytime, the bright sun shines in the blue sky.",
      },
      {
        id: "p2",
        text: "At night, the sun goes down. Then we can see the round moon and many little stars. Tim likes to count the stars from his bedroom window.",
        zh: "夜晚，太阳落山了。然后我们能看见圆圆的月亮和许多小星星。蒂姆喜欢从卧室窗户数星星。",
        ev: "Tim likes to count the stars from his bedroom window.",
      },
    ],
    questions: [
      ["1. What helps trees and grass grow tall?", ["The moon", "The sun", "The stars", "A lamp"], 1, "ev-1", "第一段提到 the bright sun... makes the trees and green grass grow tall。"],
      ["2. When can we see the moon and stars?", ["At noon", "In the morning", "At night", "At lunch"], 2, "ev-2", "第二段开头说 At night... we can see the round moon and many little stars。"],
      ["3. Where does Tim count the stars?", ["In the park", "From his bedroom window", "In the kitchen", "At school"], 1, "ev-2", "最后一句说 from his bedroom window。"],
    ],
  },
  {
    grade: 3,
    title: "Where Is Dad's Key?",
    titleZh: "爸爸的钥匙在哪里？",
    kicker: "三年级阅读 · 方位与生活",
    paragraphs: [
      {
        id: "p1",
        text: "Dad wants to drive to work, but he cannot find his car key! He looks on the sofa in the living room, and he checks the kitchen table, too.",
        zh: "爸爸想开车去上班，但他找不到车钥匙了！他在客厅沙发上找了找，也检查了厨房餐桌。",
        ev: "Dad wants to drive to work, but he cannot find his car key!",
      },
      {
        id: "p2",
        text: "Then little Emma walks in with a smile. She points to the small green box behind the door. 'Here it is, Dad!' Dad laughs and hugs her.",
        zh: "这时小艾米笑着走了进来。她指着门后的绿色小盒子。“爸爸，在这儿呢！”爸爸笑着抱了抱她。",
        ev: "She points to the small green box behind the door.",
      },
    ],
    questions: [
      ["1. What is Dad looking for?", ["His hat", "His umbrella", "His car key", "His cup"], 2, "ev-1", "第一句说 he cannot find his car key。"],
      ["2. Who finds the key?", ["Mom", "Emma", "Ben", "Grandpa"], 1, "ev-2", "第二段提到 little Emma walks in... 'Here it is, Dad!'"],
      ["3. Where is the key?", ["On the sofa", "In the kitchen", "In a small green box behind the door", "Under the bed"], 2, "ev-2", "文中明确说明在门后的绿色小盒子里。"],
    ],
  },
  {
    grade: 3,
    title: "A Rainy Afternoon",
    titleZh: "一个下雨的下午",
    kicker: "三年级阅读 · 天气与衣着",
    paragraphs: [
      {
        id: "p1",
        text: "Dark clouds cover the sky after school. Soon, raindrops begin to fall! Luckily, Jack has a big blue umbrella in his schoolbag.",
        zh: "放学后乌云遮住了天空。很快，雨滴落了下来！幸运的是，杰克的书包里有一把蓝色的大雨伞。",
        ev: "Luckily, Jack has a big blue umbrella in his schoolbag.",
      },
      {
        id: "p2",
        text: "His friend Sam does not have an umbrella. Jack shares his umbrella with Sam, and they walk home together in their warm jackets.",
        zh: "他的朋友山姆没有雨伞。杰克和山姆共用一把伞，两人穿着暖和的夹克一起走回家。",
        ev: "Jack shares his umbrella with Sam, and they walk home together in their warm jackets.",
      },
    ],
    questions: [
      ["1. What is in Jack's schoolbag?", ["A red cap", "A big blue umbrella", "A box", "A dress"], 1, "ev-1", "第一段提到 a big blue umbrella in his schoolbag。"],
      ["2. Why does Jack share his umbrella?", ["Sam is cold.", "Sam does not have an umbrella.", "It is sunny.", "Jack has two umbrellas."], 1, "ev-2", "第二段第一句说 His friend Sam does not have an umbrella。"],
      ["3. How do Jack and Sam go home?", ["By bus", "By car", "On foot (walk)", "By bike"], 2, "ev-2", "文中说 they walk home together。"],
    ],
  },
  {
    grade: 3,
    title: "Helping Mom in the Kitchen",
    titleZh: "在厨房帮妈妈",
    kicker: "三年级阅读 · 家庭劳动",
    paragraphs: [
      {
        id: "p1",
        text: "It is six o'clock in the evening. Mom is busy in the kitchen. She is cooking rice, fish, and purple eggplant for dinner.",
        zh: "现在是晚上六点。妈妈在厨房里忙着。她正在做晚饭的米饭、鱼和紫茄子。",
        ev: "She is cooking rice, fish, and purple eggplant for dinner.",
      },
      {
        id: "p2",
        text: "Leo wants to help. He washes three cups and puts them carefully on the dining table. Mom smiles and says, 'You are my best little helper!'",
        zh: "利奥想帮忙。他洗了三个杯子，小心地摆到餐桌上。妈妈笑着说：“你是我最棒的小帮手！”",
        ev: "He washes three cups and puts them carefully on the dining table.",
      },
    ],
    questions: [
      ["1. What vegetable is Mom cooking?", ["Carrots", "Eggplant", "Potatoes", "Tomatoes"], 1, "ev-1", "第一段说 purple eggplant。"],
      ["2. How many cups does Leo wash?", ["Two", "Three", "Four", "Five"], 1, "ev-2", "第二段提到 He washes three cups。"],
      ["3. Where does Leo put the cups?", ["On the sofa", "In the bathroom", "On the dining table", "On the bed"], 2, "ev-2", "文中说 puts them carefully on the dining table。"],
    ],
  },
  {
    grade: 3,
    title: "Two Very Different Pets",
    titleZh: "两只截然不同的宠物",
    kicker: "三年级阅读 · 形容词对比",
    paragraphs: [
      {
        id: "p1",
        text: "Zoe has two lovely pets at home. One is a tall brown dog named Max. Max has long legs and loves to run in the garden.",
        zh: "佐伊家里有两只可爱的宠物。一只是叫麦克斯的高大棕色狗。麦克斯腿很长，喜欢在花园里跑。",
        ev: "One is a tall brown dog named Max.",
      },
      {
        id: "p2",
        text: "The other pet is a small white rabbit named Snow. Snow has short legs and soft ears. Max and Snow are very different, yet they are best friends!",
        zh: "另一只是叫斯诺的小白兔。斯诺腿短短的，耳朵软软的。麦克斯和斯诺很不一样，但他们是最好的朋友！",
        ev: "The other pet is a small white rabbit named Snow.",
      },
    ],
    questions: [
      ["1. What color is Max the dog?", ["White", "Black", "Brown", "Yellow"], 2, "ev-1", "第一段说 a tall brown dog named Max。"],
      ["2. What kind of animal is Snow?", ["A cat", "A rabbit", "A bird", "A duck"], 1, "ev-2", "第二段提到 a small white rabbit named Snow。"],
      ["3. Are Max and Snow good friends?", ["Yes, they are.", "No, they aren't.", "Only in summer.", "We don't know."], 0, "ev-2", "第二段最后说 they are best friends!"],
    ],
  },

  // ================= GRADE 4 (7 passages) =================
  {
    grade: 4,
    title: "Our Busy School Week",
    titleZh: "我们充实的一周校园生活",
    kicker: "四年级阅读 · 课程与星期",
    paragraphs: [
      {
        id: "p1",
        text: "I go to school from Monday to Friday. Every morning we have Chinese, math, and English. On Tuesday afternoon, we have science class in the lab.",
        zh: "我周一到周五上学。每天上午我们有语文、数学和英语。周二下午，我们在实验室上科学课。",
        ev: "On Tuesday afternoon, we have science class in the lab.",
      },
      {
        id: "p2",
        text: "My favorite day is Thursday because we have both music and art! On weekends, I have no classes, so I often visit the library with my friends.",
        zh: "我最喜欢周四，因为我们既有音乐课又有美术课！周末没课，所以我常和朋友去图书馆。",
        ev: "My favorite day is Thursday because we have both music and art!",
      },
    ],
    questions: [
      ["1. When does the writer have science class?", ["Monday morning", "Tuesday afternoon", "Thursday morning", "Friday afternoon"], 1, "ev-1", "第一段说 On Tuesday afternoon, we have science class。"],
      ["2. Why is Thursday the writer's favorite day?", ["There is no homework.", "They have music and art.", "They go to the park.", "They play football."], 1, "ev-2", "第二段明确说明 because we have both music and art!"],
      ["3. Where does the writer often go on weekends?", ["The cinema", "The hospital", "The library", "The bank"], 2, "ev-2", "最后一句说 I often visit the library with my friends。"],
    ],
  },
  {
    grade: 4,
    title: "A Walk Down Maple Street",
    titleZh: "漫步枫叶街",
    kicker: "四年级阅读 · 城市地点",
    paragraphs: [
      {
        id: "p1",
        text: "Maple Street is a lively street near my home. Next to the bank, there is a big supermarket where Mom buys fresh fruit and milk.",
        zh: "枫叶街是我家附近一条热闹的街道。银行旁边有一家大超市，妈妈在那里买新鲜水果和牛奶。",
        ev: "Next to the bank, there is a big supermarket where Mom buys fresh fruit and milk.",
      },
      {
        id: "p2",
        text: "Across from the supermarket is my favorite bookstore. Behind the bookstore, there is a quiet city park with a small lake. On Sunday, my family loves walking there.",
        zh: "超市对面是我最喜欢的书店。书店后面是一个宁静的城市公园，里面有个小湖。周日，我们全家都喜欢去那里散步。",
        ev: "Across from the supermarket is my favorite bookstore.",
      },
    ],
    questions: [
      ["1. What is next to the bank?", ["A cinema", "A hospital", "A supermarket", "A museum"], 2, "ev-1", "第一段说 Next to the bank, there is a big supermarket。"],
      ["2. Where is the bookstore?", ["Behind the bank", "Across from the supermarket", "Inside the park", "Next to the hospital"], 1, "ev-2", "第二段第一句提到 Across from the supermarket is my favorite bookstore。"],
      ["3. What is behind the bookstore?", ["A restaurant", "A quiet city park", "A school", "A shop"], 1, "ev-2", "第二段提到 Behind the bookstore, there is a quiet city park。"],
    ],
  },
  {
    grade: 4,
    title: "Four Kinds of Weather in One Week",
    titleZh: "一周里的四种天气",
    kicker: "四年级阅读 · 天气变化",
    paragraphs: [
      {
        id: "p1",
        text: "The weather changed a lot this week! On Monday it was sunny and warm, so we played on the school playground. On Wednesday it turned cloudy and windy.",
        zh: "这周天气变化好大！周一晴朗暖和，我们在学校操场上玩耍。周三转成了多云刮风。",
        ev: "On Monday it was sunny and warm, so we played on the school playground.",
      },
      {
        id: "p2",
        text: "On Friday it was rainy, and everyone carried colorful umbrellas. Surprisingly, on Saturday morning it was snowy! We ran into the garden to catch snowflakes.",
        zh: "周五下起了雨，大家都打着五颜六色的雨伞。令人惊喜的是，周六早晨竟然下雪了！我们跑进花园接雪花。",
        ev: "Surprisingly, on Saturday morning it was snowy!",
      },
    ],
    questions: [
      ["1. What was the weather like on Monday?", ["Rainy", "Snowy", "Sunny and warm", "Windy"], 2, "ev-1", "第一段提到 On Monday it was sunny and warm。"],
      ["2. On which day did everyone carry umbrellas?", ["Monday", "Wednesday", "Friday", "Saturday"], 2, "ev-2", "第二段说 On Friday it was rainy, and everyone carried colorful umbrellas。"],
      ["3. What happened on Saturday morning?", ["It was snowy.", "It was very hot.", "They went to school.", "They went swimming."], 0, "ev-2", "第二段提到 on Saturday morning it was snowy!"],
    ],
  },
  {
    grade: 4,
    title: "A Fun Day at the Science Museum",
    titleZh: "科技博物馆的快乐一天",
    kicker: "四年级阅读 · 周末参观",
    paragraphs: [
      {
        id: "p1",
        text: "Last Saturday, Lily and her classmates visited the city science museum by bus. Inside the museum, they saw a huge dinosaur model and a space rocket.",
        zh: "上周六，莉莉和同学们坐公交车参观了市科技博物馆。在博物馆里，他们看到了巨大的恐龙模型和太空火箭。",
        ev: "Inside the museum, they saw a huge dinosaur model and a space rocket.",
      },
      {
        id: "p2",
        text: "They also watched a short 3D movie about the moon and stars. At noon, they had lunch at a nearby restaurant. Everyone thought science was amazing!",
        zh: "他们还看了一部关于月亮和星星的 3D 短片。中午，他们在附近的餐馆吃了午饭。大家都觉得科学太神奇了！",
        ev: "At noon, they had lunch at a nearby restaurant.",
      },
    ],
    questions: [
      ["1. How did Lily and her classmates go to the museum?", ["By train", "By bus", "By bike", "On foot"], 1, "ev-1", "第一句提到 visited the city science museum by bus。"],
      ["2. What was the 3D movie about?", ["Farm animals", "The moon and stars", "Cooking", "Football"], 1, "ev-2", "第二段说 a short 3D movie about the moon and stars。"],
      ["3. Where did they eat lunch?", ["At home", "In the park", "At a nearby restaurant", "On the bus"], 2, "ev-2", "第二段明确说明 had lunch at a nearby restaurant。"],
    ],
  },
  {
    grade: 4,
    title: "The School Library Rules",
    titleZh: "学校图书馆规则",
    kicker: "四年级阅读 · 校园生活",
    paragraphs: [
      {
        id: "p1",
        text: "Our school library is open from Monday to Friday. It is on the second floor of the teaching building. There are thousands of English and Chinese storybooks inside.",
        zh: "我们学校图书馆周一到周五开放。它在教学楼二楼。里面有成千上万本中英文故事书。",
        ev: "It is on the second floor of the teaching building.",
      },
      {
        id: "p2",
        text: "Students can borrow two books at a time and keep them for one week. Remember to keep quiet and never eat snacks or drink juice in the library.",
        zh: "学生每次可以借两本书，借期一周。记得保持安静，不要在图书馆里吃零食或喝果汁。",
        ev: "Students can borrow two books at a time and keep them for one week.",
      },
    ],
    questions: [
      ["1. Where is the school library?", ["On the first floor", "On the second floor", "Next to the gate", "Behind the park"], 1, "ev-1", "第一段提到 on the second floor of the teaching building。"],
      ["2. How many books can a student borrow at a time?", ["One", "Two", "Three", "Five"], 1, "ev-2", "第二段说 borrow two books at a time。"],
      ["3. What must students NOT do in the library?", ["Read English books", "Keep quiet", "Eat snacks or drink juice", "Borrow books"], 2, "ev-2", "第二段最后提到 never eat snacks or drink juice in the library。"],
    ],
  },
  {
    grade: 4,
    title: "Sunday Movie Afternoon",
    titleZh: "周日电影下午茶",
    kicker: "四年级阅读 · 周末娱乐",
    paragraphs: [
      {
        id: "p1",
        text: "On Sunday afternoon, Ben and his cousin Anna go to the cinema near the supermarket. They want to watch a funny cartoon movie about a clever rabbit.",
        zh: "周日下午，本和表妹安娜去超市附近的电影院。他们想看一部关于一只聪明兔子的搞笑动画片。",
        ev: "Ben and his cousin Anna go to the cinema near the supermarket.",
      },
      {
        id: "p2",
        text: "The movie starts at 2:30 and ends at 4:00. They laugh a lot during the movie. After that, they buy two ice creams from a small shop on the street.",
        zh: "电影两点半开始，四点结束。看电影时他们笑得特别开心。之后，他们在街上的小店买了两个冰淇淋。",
        ev: "The movie starts at 2:30 and ends at 4:00.",
      },
    ],
    questions: [
      ["1. Where is the cinema?", ["Near the hospital", "Near the supermarket", "Inside the school", "In a village"], 1, "ev-1", "第一句提到 the cinema near the supermarket。"],
      ["2. What animal is the cartoon movie about?", ["A dog", "A monkey", "A clever rabbit", "A bear"], 2, "ev-1", "第一段说 about a clever rabbit。"],
      ["3. What time does the movie start?", ["At 2:00", "At 2:30", "At 3:30", "At 4:00"], 1, "ev-2", "第二段第一句说 The movie starts at 2:30。"],
    ],
  },
  {
    grade: 4,
    title: "Our Green School Garden",
    titleZh: "我们绿意盎然的校园花园",
    kicker: "四年级阅读 · 校园自然",
    paragraphs: [
      {
        id: "p1",
        text: "Behind our playground, there is a small school garden. Every Grade 4 class has a little corner to grow flowers and vegetables.",
        zh: "在我们操场后面，有一个小小的校园花园。每个四年级班级都有一小块角落用来种花和蔬菜。",
        ev: "Behind our playground, there is a small school garden.",
      },
      {
        id: "p2",
        text: "Our class grows red tomatoes and yellow sunflowers. On sunny mornings, we water the plants before class. Watching them grow makes us proud!",
        zh: "我们班种了红西红柿和黄向日葵。在晴朗的早晨，我们上课前给植物浇水。看着它们长大让我们很自豪！",
        ev: "Our class grows red tomatoes and yellow sunflowers.",
      },
    ],
    questions: [
      ["1. Where is the school garden?", ["In front of the gate", "Behind the playground", "Next to the library", "On the roof"], 1, "ev-1", "第一句明确说明 Behind our playground。"],
      ["2. What does the writer's class grow?", ["Apples and pears", "Tomatoes and sunflowers", "Grass and trees", "Rice and wheat"], 1, "ev-2", "第二段第一句提到 red tomatoes and yellow sunflowers。"],
      ["3. When do they water the plants?", ["At night", "On rainy days", "On sunny mornings before class", "After dinner"], 2, "ev-2", "文中说 On sunny mornings, we water the plants before class。"],
    ],
  },

  // ================= GRADE 5 (6 passages) =================
  {
    grade: 5,
    title: "Four Seasons in My Hometown",
    titleZh: "家乡的四季",
    kicker: "五年级阅读 · 四季与月份",
    paragraphs: [
      {
        id: "p1",
        text: "My hometown has four clear seasons. Spring comes in March, April, and May. The weather gets warm, and pink flowers open along the river. Summer is from June to August, and children love swimming during the summer holiday.",
        zh: "我的家乡四季分明。春天在三、四、五月。天气变暖，河边开满粉色的花。夏天从六月到八月，孩子们喜欢在暑假游泳。",
        ev: "Spring comes in March, April, and May.",
      },
      {
        id: "p2",
        text: "Autumn is my favorite season! From September to November, the sky is high and blue, and farmers harvest sweet apples. Winter arrives in December, bringing cold winds and white snow for making snowmen.",
        zh: "秋天是我最喜欢的季节！从九月到十一月，天高云淡，农民们收获甜苹果。冬天在十二月到来，带来寒风和可以堆雪人的白雪。",
        ev: "Autumn is my favorite season!",
      },
    ],
    questions: [
      ["1. Which months are in spring?", ["January to March", "March to May", "June to August", "September to November"], 1, "ev-1", "第一段提到 Spring comes in March, April, and May。"],
      ["2. What is the writer's favorite season?", ["Spring", "Summer", "Autumn", "Winter"], 2, "ev-2", "第二段第一句明确说 Autumn is my favorite season!"],
      ["3. What do children love doing in summer?", ["Skating", "Making snowmen", "Swimming", "Planting trees"], 2, "ev-1", "第一段最后说 children love swimming during the summer holiday。"],
    ],
  },
  {
    grade: 5,
    title: "Our School Sports Day",
    titleZh: "我们的校园运动会",
    kicker: "五年级阅读 · 体育运动",
    paragraphs: [
      {
        id: "p1",
        text: "Every October, our school holds a big Sports Day on the playground. Students join different sports like running, basketball, football, and ping-pong.",
        zh: "每年十月，我们学校都会在操场上举办盛大的运动会。同学们参加跑步、篮球、足球和乒乓球等不同运动。",
        ev: "Every October, our school holds a big Sports Day on the playground.",
      },
      {
        id: "p2",
        text: "This year, Jack played in the basketball match, and Amy won first place in badminton! Even if we do not win a medal, cheering for our classmates is the best part of the day.",
        zh: "今年，杰克参加了篮球赛，艾米在羽毛球比赛中拿了第一名！即使没拿奖牌，为同学们加油也是这一天最棒的部分。",
        ev: "Amy won first place in badminton!",
      },
    ],
    questions: [
      ["1. When does the school hold Sports Day?", ["In March", "In June", "In October", "In December"], 2, "ev-1", "第一句提到 Every October, our school holds a big Sports Day。"],
      ["2. Which sport did Amy win first place in?", ["Basketball", "Football", "Ping-pong", "Badminton"], 3, "ev-2", "第二段提到 Amy won first place in badminton!"],
      ["3. What does the writer think is the best part of Sports Day?", ["Eating snacks", "Cheering for classmates", "Skipping homework", "Staying indoors"], 1, "ev-2", "最后一句说 cheering for our classmates is the best part of the day。"],
    ],
  },
  {
    grade: 5,
    title: "A Surprise Birthday Party",
    titleZh: "一场惊喜生日派对",
    kicker: "五年级阅读 · 生日与友谊",
    paragraphs: [
      {
        id: "p1",
        text: "November 8th was Grandpa's seventieth birthday. Our family planned a surprise party for him at home. Mom baked a big fruit cake, and Dad cooked Grandpa's favorite fish.",
        zh: "十一月八日是爷爷七十岁生日。我们全家在家里为他策划了一场惊喜派对。妈妈烤了一个大水果蛋糕，爸爸做了爷爷最爱吃的鱼。",
        ev: "November 8th was Grandpa's seventieth birthday.",
      },
      {
        id: "p2",
        text: "I practiced 'Happy Birthday' on my piano for two weeks, and my sister drew a colorful family card as a gift. When Grandpa walked in, we all shouted 'Happy Birthday!' His eyes shone with joy.",
        zh: "我在钢琴上练了两周《生日快乐》，妹妹画了一张彩色家庭贺卡当礼物。当爷爷走进来时，我们齐声大喊“生日快乐！”他的眼里闪着喜悦的光芒。",
        ev: "I practiced 'Happy Birthday' on my piano for two weeks",
      },
    ],
    questions: [
      ["1. When is Grandpa's birthday?", ["October 8th", "November 8th", "December 8th", "May 8th"], 1, "ev-1", "第一句说 November 8th was Grandpa's seventieth birthday。"],
      ["2. What instrument did the writer play for Grandpa?", ["The violin", "The guitar", "The piano", "The drum"], 2, "ev-2", "第二段说 practiced 'Happy Birthday' on my piano。"],
      ["3. What gift did the writer's sister make?", ["A fruit cake", "A sweater", "A colorful family card", "A toy car"], 2, "ev-2", "第二段提到 my sister drew a colorful family card as a gift。"],
    ],
  },
  {
    grade: 5,
    title: "My Colorful Weekend Hobbies",
    titleZh: "我丰富多彩的周末爱好",
    kicker: "五年级阅读 · 兴趣爱好",
    paragraphs: [
      {
        id: "p1",
        text: "Having hobbies makes weekend life exciting. On Saturday morning, I always finish my homework first and help Mom with some housework, like sweeping the floor.",
        zh: "拥有爱好让周末生活很精彩。周六上午，我总是先写完作业，再帮妈妈做点家务，比如扫地。",
        ev: "On Saturday morning, I always finish my homework first and help Mom with some housework",
      },
      {
        id: "p2",
        text: "In the afternoon, I go to the music club to learn the violin. On Sunday, I play tennis with my dad in the park and read stories on my computer for thirty minutes.",
        zh: "下午我去音乐社团学小提琴。周日我和爸爸在公园打网球，还会用电脑看三十分钟故事。",
        ev: "In the afternoon, I go to the music club to learn the violin.",
      },
    ],
    questions: [
      ["1. What does the writer do first on Saturday morning?", ["Play tennis", "Finish homework", "Play the violin", "Watch TV"], 1, "ev-1", "第一段明确提到 always finish my homework first。"],
      ["2. Which instrument does the writer learn on Saturday afternoon?", ["Piano", "Guitar", "Violin", "Flute"], 2, "ev-2", "第二段第一句提到 learn the violin。"],
      ["3. Who does the writer play tennis with on Sunday?", ["Mom", "Dad", "Grandpa", "A teacher"], 1, "ev-2", "第二段说 play tennis with my dad in the park。"],
    ],
  },
  {
    grade: 5,
    title: "Celebrating the Spring Festival",
    titleZh: "欢度春节",
    kicker: "五年级阅读 · 传统节日",
    paragraphs: [
      {
        id: "p1",
        text: "Spring Festival is the most important traditional festival in China. It usually comes in January or February. Before the festival, families clean their houses and put up red paper cuttings on the windows.",
        zh: "春节是中国最重要的传统节日。它通常在一月或二月。节前，家家户户打扫房子，在窗户上贴红窗花。",
        ev: "It usually comes in January or February.",
      },
      {
        id: "p2",
        text: "On New Year's Eve, everyone gets together for a big dinner with dumplings and fish. Children wear new clothes and get lucky money from grandparents. Everyone wishes for a happy new year!",
        zh: "除夕夜，大家聚在一起吃丰盛的年夜饭，有饺子和鱼。孩子们穿上新衣服，收到爷爷奶奶给的压岁钱。每个人都祝愿新年快乐！",
        ev: "On New Year's Eve, everyone gets together for a big dinner with dumplings and fish.",
      },
    ],
    questions: [
      ["1. When does Spring Festival usually come?", ["March or April", "January or February", "July or August", "October or November"], 1, "ev-1", "第一段明确提到 It usually comes in January or February。"],
      ["2. What do families put up on the windows?", ["Posters", "Red paper cuttings", "Photos", "Maps"], 1, "ev-1", "第一段说 put up red paper cuttings on the windows。"],
      ["3. What food is mentioned for New Year's Eve dinner?", ["Burgers and fries", "Dumplings and fish", "Pizza and cake", "Bread and milk"], 1, "ev-2", "第二段提到 a big dinner with dumplings and fish。"],
    ],
  },
  {
    grade: 5,
    title: "Guitar Practice Pays Off",
    titleZh: "吉他练习终有回报",
    kicker: "五年级阅读 · 坚持与成长",
    paragraphs: [
      {
        id: "p1",
        text: "Last September, Max joined the school guitar club. At the beginning, his fingers felt sore, and he could not play a full song. He almost wanted to give up.",
        zh: "去年九月，麦克斯加入了学校吉他社团。刚开始他的手指发酸，连一首完整的歌都弹不下来。他差点想放弃。",
        ev: "Last September, Max joined the school guitar club.",
      },
      {
        id: "p2",
        text: "His music teacher told him, 'Practice twenty minutes every day, and you will improve.' Max followed the advice. In May, he played a wonderful song at the school festival, and everyone cheered loudly!",
        zh: "音乐老师告诉他：“每天练习二十分钟，你会进步的。”麦克斯听从了建议。五月，他在校园艺术节上弹奏了一首美妙的曲子，大家都大声欢呼！",
        ev: "In May, he played a wonderful song at the school festival",
      },
    ],
    questions: [
      ["1. When did Max join the guitar club?", ["Last May", "Last September", "Last December", "Last March"], 1, "ev-1", "第一句说 Last September, Max joined the school guitar club。"],
      ["2. How long did the teacher advise Max to practice each day?", ["Ten minutes", "Twenty minutes", "One hour", "Two hours"], 1, "ev-2", "第二段提到 Practice twenty minutes every day。"],
      ["3. What happened in May?", ["Max gave up.", "Max played wonderfully at the school festival.", "Max changed to piano.", "Max lost his guitar."], 1, "ev-2", "第二段最后说 In May, he played a wonderful song at the school festival。"],
    ],
  },

  // ================= GRADE 6 (6 passages) =================
  {
    grade: 6,
    title: "Small Ways to Protect Our Earth",
    titleZh: "保护地球的小行动",
    kicker: "六年级阅读 · 环保意识",
    paragraphs: [
      {
        id: "p1",
        text: "Our earth gives us fresh air, clean rivers, green forests, and rich food. However, too much plastic waste and dirty smoke can hurt nature. Every student can help protect our planet in daily life.",
        zh: "地球赋予我们新鲜空气、清澈河流、绿色森林和丰富食物。然而，过多的塑料垃圾和污浊烟雾会伤害自然。每个学生在日常生活中都能帮助保护我们的星球。",
        ev: "Every student can help protect our planet in daily life.",
      },
      {
        id: "p2",
        text: "First, turn off the lights and water taps when you do not use them. Second, bring a cloth bag when shopping and write on both sides of paper. Third, plant a tree in spring. Small actions together make a big difference!",
        zh: "首先，不用时关掉电灯和水龙头。其次，购物时带布袋，纸张双面书写。第三，春天种一棵树。小小的行动汇聚起来就会产生巨大的改变！",
        ev: "Second, bring a cloth bag when shopping and write on both sides of paper.",
      },
    ],
    questions: [
      ["1. What can hurt nature according to Paragraph 1?", ["Fresh air and rivers", "Too much plastic waste and dirty smoke", "Planting trees", "Cloth bags"], 1, "ev-1", "第一段提到 too much plastic waste and dirty smoke can hurt nature。"],
      ["2. What should we bring when shopping?", ["A plastic bag", "A cloth bag", "A glass bottle", "A toy box"], 1, "ev-2", "第二段建议 bring a cloth bag when shopping。"],
      ["3. What is the main idea of this passage?", ["Only adults can save the earth.", "Small daily actions help protect the earth.", "We should never go shopping.", "Trees cannot grow in cities."], 1, "ev-2", "全文核心在于每个学生都能通过日常小事保护地球（Small actions together make a big difference）。"],
    ],
  },
  {
    grade: 6,
    title: "How to Stay Healthy Every Day",
    titleZh: "如何每天保持健康",
    kicker: "六年级阅读 · 健康习惯",
    paragraphs: [
      {
        id: "p1",
        text: "Good health helps us study better and enjoy life. If we eat too much junk food or stay up late, we easily feel tired or get sick with a fever or a cough.",
        zh: "健康的身体帮助我们更好地学习和享受生活。如果我们吃太多垃圾食品或熬夜，就容易感到疲倦，或者发烧、咳嗽生病。",
        ev: "If we eat too much junk food or stay up late, we easily feel tired or get sick",
      },
      {
        id: "p2",
        text: "Doctors give three simple tips: eat colorful fruits and vegetables, do exercise for at least thirty minutes every day, and sleep for nine hours each night. Remember to brush your teeth carefully to avoid a toothache!",
        zh: "医生给出三条简单建议：多吃多彩蔬果，每天至少锻炼三十分钟，每晚睡足九小时。别忘了认真刷牙避免牙疼！",
        ev: "do exercise for at least thirty minutes every day, and sleep for nine hours each night.",
      },
    ],
    questions: [
      ["1. What happens if we stay up late?", ["We feel stronger.", "We easily feel tired or get sick.", "We run faster.", "We grow taller."], 1, "ev-1", "第一段说 we easily feel tired or get sick。"],
      ["2. How long should students sleep each night according to doctors?", ["Six hours", "Seven hours", "Nine hours", "Twelve hours"], 2, "ev-2", "第二段明确建议 sleep for nine hours each night。"],
      ["3. Why should we brush our teeth carefully?", ["To avoid a toothache", "To run faster", "To cure a fever", "To sleep less"], 0, "ev-2", "最后一句说明 to avoid a toothache。"],
    ],
  },
  {
    grade: 6,
    title: "A Memorable Trip to Xi'an",
    titleZh: "难忘的西安之旅",
    kicker: "六年级阅读 · 旅游与历史",
    paragraphs: [
      {
        id: "p1",
        text: "Last summer holiday, Lily traveled to Xi'an with her parents by high-speed train. Xi'an is a famous ancient city in China with over three thousand years of history.",
        zh: "去年暑假，莉莉和父母坐高铁去西安旅游。西安是中国著名的古城，拥有三千多年的历史。",
        ev: "Xi'an is a famous ancient city in China with over three thousand years of history.",
      },
      {
        id: "p2",
        text: "They visited the Terracotta Warriors and rode bikes on the old City Wall in the cool evening. Lily also tasted delicious local noodles. She felt excited to learn so much real history during her trip!",
        zh: "他们参观了兵马俑，还在凉爽的傍晚骑车游览了古城墙。莉莉还品尝了美味的当地面条。在旅途中了解这么多真实的历史，她感到非常激动！",
        ev: "They visited the Terracotta Warriors and rode bikes on the old City Wall",
      },
    ],
    questions: [
      ["1. How did Lily's family travel to Xi'an?", ["By plane", "By ship", "By high-speed train", "By bus"], 2, "ev-1", "第一句提到 by high-speed train。"],
      ["2. What did they do on the old City Wall?", ["They had a picnic.", "They rode bikes.", "They flew kites.", "They played basketball."], 1, "ev-2", "第二段说 rode bikes on the old City Wall。"],
      ["3. How did Lily feel about the trip?", ["Worried", "Angry", "Afraid", "Excited"], 3, "ev-2", "最后一句提到 She felt excited to learn so much real history。"],
    ],
  },
  {
    grade: 6,
    title: "Understanding Our Feelings",
    titleZh: "认识我们的情绪",
    kicker: "六年级阅读 · 情绪管理",
    paragraphs: [
      {
        id: "p1",
        text: "Everyone has different feelings every day. Sometimes we feel excited when we win a game, and sometimes we feel worried before a big test or angry when something goes wrong.",
        zh: "每个人每天都有不同的情绪。有时赢得比赛我们会感到激动，有时大考前会担心，事情不顺时也会生气。",
        ev: "sometimes we feel worried before a big test or angry when something goes wrong.",
      },
      {
        id: "p2",
        text: "It is normal to have bad feelings, and there are healthy ways to handle them. Taking deep breaths, going for a walk in the park, or talking with parents and friends can help us feel calm and happy again.",
        zh: "有坏情绪是正常的，我们有健康的方式来处理它们。深呼吸、去公园散步，或者和父母朋友聊一聊，都能帮我们重新感到平静和开心。",
        ev: "Taking deep breaths, going for a walk in the park, or talking with parents and friends can help us feel calm",
      },
    ],
    questions: [
      ["1. When might a student feel worried according to Paragraph 1?", ["After winning a game", "Before a big test", "During a party", "While eating cake"], 1, "ev-1", "第一段提到 worried before a big test。"],
      ["2. Which is a healthy way to handle bad feelings?", ["Shouting at friends", "Staying up all night", "Taking deep breaths or talking with parents", "Eating too much candy"], 2, "ev-2", "第二段列举了深呼吸、散步以及和父母朋友倾诉。"],
      ["3. Is it normal to feel angry or worried sometimes?", ["Yes, it is normal.", "No, never.", "Only for adults.", "Only in winter."], 0, "ev-2", "第二段第一句明确说明 It is normal to have bad feelings。"],
    ],
  },
  {
    grade: 6,
    title: "Life in a Mountain Village",
    titleZh: "山村生活体验",
    kicker: "六年级阅读 · 城乡对比",
    paragraphs: [
      {
        id: "p1",
        text: "Ben lives in a busy city, but last autumn he spent a weekend in his grandpa's mountain village. The village was much quieter than the city, and the air smelled fresh like pine trees.",
        zh: "本住在繁忙的城市里，但去年秋天他在爷爷的山村度过了一个周末。村庄比城市安静得多，空气里弥漫着松树的清香。",
        ev: "The village was much quieter than the city, and the air smelled fresh like pine trees.",
      },
      {
        id: "p2",
        text: "In the morning, Ben helped Grandpa pick sweet apples and walked beside a clear mountain river. At night, he saw thousands of bright stars in the sky. Ben hopes to visit the peaceful village again next year.",
        zh: "早上，本帮爷爷摘甜苹果，还沿着清澈的山间小河散步。晚上，他看到了夜空中成千上万颗明亮的星星。本希望明年再去探访这个宁静的村庄。",
        ev: "Ben helped Grandpa pick sweet apples and walked beside a clear mountain river.",
      },
    ],
    questions: [
      ["1. How was the village compared to Ben's city?", ["Noisier", "Much quieter", "Smaller sky", "More crowded"], 1, "ev-1", "第一段说 The village was much quieter than the city。"],
      ["2. What did Ben help Grandpa do in the morning?", ["Wash the car", "Pick sweet apples", "Plant rice", "Build a house"], 1, "ev-2", "第二段提到 helped Grandpa pick sweet apples。"],
      ["3. What did Ben see at night in the village?", ["Tall buildings", "Thousands of bright stars", "Heavy rain", "Many buses"], 1, "ev-2", "第二段说 he saw thousands of bright stars in the sky。"],
    ],
  },
  {
    grade: 6,
    title: "Ready for Middle School",
    titleZh: "迎接初中新生活",
    kicker: "六年级阅读 · 毕业与展望",
    paragraphs: [
      {
        id: "p1",
        text: "Time flies! Emma is in Grade 6 now, and she will enter middle school this September. Looking back at six years of primary school, she is thankful to her kind teachers and helpful classmates.",
        zh: "时光飞逝！艾玛现在读六年级，今年九月就要升入初中了。回首六年小学时光，她非常感谢和蔼的老师和乐于助人的同学。",
        ev: "she will enter middle school this September.",
      },
      {
        id: "p2",
        text: "In middle school, she will learn new subjects like history and geography, and she plans to join the English club. Although she feels a little nervous, she is excited to grow wiser and braver!",
        zh: "在初中，她将学习历史、地理等新科目，并计划加入英语社团。虽然有点紧张，但她很激动能变得更智慧、更勇敢！",
        ev: "she will learn new subjects like history and geography, and she plans to join the English club.",
      },
    ],
    questions: [
      ["1. When will Emma enter middle school?", ["This March", "This July", "This September", "Next January"], 2, "ev-1", "第一段说 she will enter middle school this September。"],
      ["2. Which club does Emma plan to join?", ["The art club", "The English club", "The football team", "The chess club"], 1, "ev-2", "第二段提到 she plans to join the English club。"],
      ["3. How does Emma feel about middle school?", ["Only angry", "A little nervous but excited", "Very sad", "Bored"], 1, "ev-2", "最后一句说 Although she feels a little nervous, she is excited..."],
    ],
  },
];

async function run() {
  console.log(`Preparing ${READING_SEEDS.length} primary school reading passages...`);

  const exRes = await fetch(`${SUPABASE_URL}/rest/v1/reading_passages?stage=eq.xiaoxue&select=id,title&limit=500`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
  });
  const exPassages = await exRes.json();
  const exTitles = new Set((Array.isArray(exPassages) ? exPassages : []).map((p) => String(p.title || "").trim().toLowerCase()));

  let insertedPassages = 0;
  let insertedQuestions = 0;

  for (const item of READING_SEEDS) {
    if (exTitles.has(item.title.toLowerCase())) continue;

    const fullText = item.paragraphs.map((p) => p.text).join(" ");
    const wordCount = fullText.split(/\s+/).filter(Boolean).length;
    const paragraphs = item.paragraphs.map((p, idx) => ({
      id: p.id,
      text: p.text,
      zh: p.zh,
      evidence_spans: [{ id: `ev-${idx + 1}`, text: p.ev }],
    }));

    const pRes = await fetch(`${SUPABASE_URL}/rest/v1/reading_passages`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        title: item.title,
        title_zh: item.titleZh,
        kicker: item.kicker,
        stage: "xiaoxue",
        grade_level: item.grade,
        word_count: wordCount,
        estimated_minutes: Math.max(2, Math.ceil(wordCount / 35)),
        paragraphs,
        dictionary: {},
        grammar_notes: [],
      }),
    });

    if (!pRes.ok) {
      console.error(`Failed inserting passage "${item.title}":`, pRes.status, await pRes.text());
      process.exit(1);
    }

    const [created] = await pRes.json();
    insertedPassages++;

    const qRows = item.questions.map(([prompt, options, correctIndex, evidenceId, explanation], qi) => ({
      passage_id: created.id,
      sort_order: qi + 1,
      question_type: "细节理解题",
      prompt,
      options,
      correct_index: correctIndex,
      evidence_id: evidenceId,
      explanation,
    }));

    const qRes = await fetch(`${SUPABASE_URL}/rest/v1/reading_questions`, {
      method: "POST",
      headers: { ...HEADERS, Prefer: "return=minimal" },
      body: JSON.stringify(qRows),
    });

    if (!qRes.ok) {
      console.error(`Failed inserting questions for "${item.title}":`, qRes.status, await qRes.text());
      process.exit(1);
    }
    insertedQuestions += qRows.length;
  }

  console.log(`Inserted ${insertedPassages} new reading_passages and ${insertedQuestions} new reading_questions.`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
