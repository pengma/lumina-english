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
  Prefer: "return=minimal,resolution=ignore-duplicates",
};

// ============================================================================
// 1. 100 Primary School Listening Dialogues (Grades 1-6, strictly graded)
// ============================================================================
const LISTENING_SEEDS = [
  // --- Grade 1 (16 dialogues): fruits, food, drinks, animals, greetings, school basics ---
  [1, "A Sweet Red Apple", "水果分享", "Mom", "Tom", [
    ["Good morning, Tom! Have an apple.", "早上好，汤姆！吃个苹果吧。", "apple"],
    ["Thank you, Mom. I like red apples.", "谢谢妈妈。我喜欢红苹果。", "red"],
    ["Do you want some milk too?", "你还想要一些牛奶吗？", "milk"],
    ["Yes, please! Milk is good for me.", "好的，谢谢！牛奶对我有好处。", "good"],
  ]],
  [1, "My Cute White Cat", "可爱的小猫", "Lily", "Ben", [
    ["Look! That is my little cat.", "看！那是我的小猫。", "cat"],
    ["Wow, it is so white and cute!", "哇，它真白真可爱！", "white"],
    ["It likes to eat fish every day.", "它每天都喜欢吃鱼。", "fish"],
    ["Can I play with your cat?", "我可以和你的小猫玩吗？", "play"],
  ]],
  [1, "Yellow Duck on the Farm", "农场里的小鸭", "Dad", "Amy", [
    ["Look at the farm, Amy. What is that?", "看农场，艾米。那是什么？", "farm"],
    ["It is a yellow duck!", "它是一只黄色的鸭子！", "duck"],
    ["How many ducks can you see?", "你能看见多少只鸭子？", "many"],
    ["One, two, three! I see three ducks.", "一、二、三！我看见三只鸭子。", "three"],
  ]],
  [1, "Breakfast Time", "早餐时间", "Mom", "Leo", [
    ["Time for breakfast, Leo! Here is an egg.", "吃早饭啦，利奥！给你一个鸡蛋。", "egg"],
    ["Can I have some bread and juice?", "我可以吃点面包喝点果汁吗？", "bread"],
    ["Sure! Here is your orange juice.", "当然！这是你的橙汁。", "juice"],
    ["Yummy! Thank you very much, Mom.", "真好吃！非常感谢妈妈。", "thank"],
  ]],
  [1, "In the Classroom", "在教室里", "Miss Li", "Sam", [
    ["Hello, Sam! Open your book, please.", "你好，山姆！请打开你的书。", "book"],
    ["OK, Miss Li. I have a new pen.", "好的，李老师。我有一支新钢笔。", "pen"],
    ["What color is your pen?", "你的钢笔是什么颜色的？", "color"],
    ["It is blue. I like blue best.", "它是蓝色的。我最喜欢蓝色。", "blue"],
  ]],
  [1, "A Happy Rabbit", "快乐的小白兔", "Mia", "Jack", [
    ["I see a rabbit in the grass.", "我看见草地上有一只兔子。", "rabbit"],
    ["Look at its two long ears!", "看它两只长长的耳朵！", "ears"],
    ["It likes to eat carrots and pears.", "它喜欢吃胡萝卜和梨。", "pears"],
    ["Let us say hello to the rabbit.", "我们一起跟小兔子打招呼吧。", "hello"],
  ]],
  [1, "Sweet Grapes and Peaches", "甜葡萄和桃子", "Grandma", "Lucy", [
    ["Have some grapes, Lucy.", "吃点葡萄吧，露西。", "grapes"],
    ["Mmm, these grapes are very sweet!", "嗯，这些葡萄真甜！", "sweet"],
    ["Would you like a peach too?", "你还要一个桃子吗？", "peach"],
    ["Yes! Peaches are my favorite fruit.", "要！桃子是我最喜欢的水果。", "fruit"],
  ]],
  [1, "Drinking Water After Play", "玩耍后喝水", "Dad", "Max", [
    ["You look hot, Max. Drink some water.", "你看起来很热，麦克斯。喝点水吧。", "water"],
    ["Thanks, Dad. I am very thirsty.", "谢谢爸爸。我好渴。", "thanks"],
    ["Do you want a piece of cake?", "你想要一块蛋糕吗？", "cake"],
    ["Yes, please! I love chocolate cake.", "好的，请给我！我爱巧克力蛋糕。", "cake"],
  ]],
  [1, "Meeting a New Teacher", "遇见新老师", "Miss Wang", "Emma", [
    ["Good afternoon! What is your name?", "下午好！你叫什么名字？", "name"],
    ["My name is Emma. I am a student.", "我叫艾玛。我是一名学生。", "student"],
    ["Nice to meet you, Emma. I am your teacher.", "很高兴认识你，艾玛。我是你的老师。", "teacher"],
    ["Nice to meet you too, Miss Wang!", "也很高兴认识您，王老师！", "meet"],
  ]],
  [1, "Little Bird in the Tree", "树上的小鸟", "Noah", "Zoe", [
    ["Listen! A little bird is singing.", "听！一只小鸟在唱歌。", "bird"],
    ["Where is the bird, Noah?", "小鸟在哪里，诺亚？", "where"],
    ["It is in that green tree.", "它在那棵绿色的树上。", "green"],
    ["Oh, I see it! It is very small.", "哦，我看见它了！它好小啊。", "small"],
  ]],
  [1, "Lunch with Rice and Chicken", "米饭和鸡肉午餐", "Mom", "Kimi", [
    ["Lunch is ready! We have rice and chicken.", "午饭好了！我们吃米饭和鸡肉。", "rice"],
    ["Great! Chicken is my favorite food.", "太棒了！鸡肉是我最喜欢的食物。", "chicken"],
    ["Eat some noodles if you are still hungry.", "如果还饿的话再吃点面条。", "noodles"],
    ["OK, Mom. Everything smells so good!", "好的妈妈。每样菜闻起来都好香！", "good"],
  ]],
  [1, "The Funny Monkey", "有趣的猴子", "Dad", "Tina", [
    ["Look at that monkey, Tina!", "看那只猴子，蒂娜！", "monkey"],
    ["Haha! It is eating a yellow banana.", "哈哈！它正在吃一根黄香蕉。", "banana"],
    ["Look, there is a big brown bear too.", "看，那里还有一只棕色大熊。", "bear"],
    ["I love going to the zoo with you.", "我喜欢和你一起去动物园。", "zoo"],
  ]],
  [1, "Counting Strawberries", "数草莓", "Mom", "Anna", [
    ["Let us wash the strawberries together.", "我们一起洗草莓吧。", "wash"],
    ["One, two, three, four, five! Five red strawberries.", "一、二、三、四、五！五颗红草莓。", "five"],
    ["Give one strawberry to your little dog? No, dogs don't eat them!", "给小狗一颗草莓吗？不，小狗不吃这个！", "dog"],
    ["Haha, I will eat them with you, Mom!", "哈哈，我和妈妈一起吃！", "eat"],
  ]],
  [1, "Big Watermelon in Summer", "夏天的大西瓜", "Grandpa", "Tim", [
    ["Look at this big watermelon!", "看这个大西瓜！", "watermelon"],
    ["It is green outside and red inside.", "它外面是绿色的，里面是红色的。", "red"],
    ["Have a big piece, Tim.", "吃一大块吧，蒂姆。", "big"],
    ["So cool and sweet! Thank you, Grandpa.", "又凉又甜！谢谢爷爷。", "cool"],
  ]],
  [1, "Animals on the Farm", "农场动物", "Lucy", "Tom", [
    ["I see a black and white cow.", "我看见一头黑白相间的奶牛。", "cow"],
    ["And look at that fat pink pig!", "再看那只胖胖的粉红小猪！", "pig"],
    ["There is a white sheep over there.", "那边还有一只白色绵羊。", "sheep"],
    ["And a tall brown horse is running!", "还有一匹高高的棕色马在跑！", "horse"],
  ]],
  [1, "Saying Goodbye After School", "放学道别", "Ben", "Lily", [
    ["School is over! Time to go home.", "放学了！该回家了。", "home"],
    ["Put your ruler and pencil in your bag.", "把你的尺子和铅笔放进书包里。", "bag"],
    ["Goodbye, Lily! See you tomorrow.", "再见，莉莉！明天见。", "goodbye"],
    ["Bye, Ben! Have a nice afternoon.", "拜拜，本！祝你下午愉快。", "afternoon"],
  ]],

  // --- Grade 2 (17 dialogues): family, toys, vehicles, actions, body parts ---
  [2, "My Little Brother", "我的小弟弟", "Amy", "Sam", [
    ["Who is that cute boy in the photo?", "照片里那个可爱的男孩是谁？", "boy"],
    ["He is my little brother, Leo.", "他是我的小弟弟，利奥。", "brother"],
    ["He has big eyes and a small nose.", "他有大大的眼睛和小小的鼻子。", "eyes"],
    ["Yes, he loves to laugh and play!", "是的，他很爱笑也很爱玩！", "play"],
  ]],
  [2, "Flying a Kite", "放风筝", "Dad", "Mia", [
    ["It is a nice day. Let us fly a kite!", "今天天气真好。我们去放风筝吧！", "kite"],
    ["Hooray! My kite looks like a big bird.", "太好了！我的风筝像一只大鸟。", "bird"],
    ["Hold the string with both hands and run!", "用双手拉住线跑起来！", "run"],
    ["Look, Dad! My kite is flying high!", "看，爸爸！我的风筝飞得好高！", "high"],
  ]],
  [2, "Going by Bus or Bike", "坐公交还是骑车", "Mom", "Jack", [
    ["How shall we go to Grandma's house today?", "我们今天怎么去奶奶家？", "grandma"],
    ["Can we go by bus, Mom?", "妈妈，我们可以坐公交车去吗？", "bus"],
    ["Sure! The bus stop is near our home.", "当然！公交车站就在我们家附近。", "near"],
    ["Great! I like looking out the window.", "太棒了！我喜欢看窗外。", "window"],
  ]],
  [2, "My New Toy Car", "我的新玩具车", "Ben", "Leo", [
    ["Happy birthday, Leo! Here is a toy for you.", "生日快乐，利奥！送你一个玩具。", "toy"],
    ["Thank you, Ben! Oh, it is a red car!", "谢谢本！哦，是一辆红色小汽车！", "car"],
    ["It can go very fast on the floor.", "它在地板上能跑得很快。", "fast"],
    ["Let us play with my toy car together!", "我们一起玩我的玩具车吧！", "together"],
  ]],
  [2, "Singing and Dancing", "唱歌和跳舞", "Miss Lin", "Lucy", [
    ["What can you do for the school show, Lucy?", "露西，你能为学校演出表演什么？", "show"],
    ["I can sing an English song!", "我会唱一首英文歌！", "sing"],
    ["Can your sister dance with you?", "你的姐姐能和你一起跳舞吗？", "sister"],
    ["Yes! She can dance very well.", "可以！她跳舞跳得特别好。", "dance"],
  ]],
  [2, "Visiting Grandpa", "看望爷爷", "Mom", "Emma", [
    ["We are going to see Grandpa this Sunday.", "我们这周日去看望爷爷。", "grandpa"],
    ["Let us go by train! I love trains.", "我们坐火车去吧！我喜欢火车。", "train"],
    ["Good idea. Grandpa will be very happy.", "好主意。爷爷一定会很开心。", "happy"],
    ["I want to draw a picture for him.", "我想给他画一幅画。", "draw"],
  ]],
  [2, "Swimming in the Pool", "在泳池游泳", "Dad", "Max", [
    ["Can you swim, Max?", "麦克斯，你会游泳吗？", "swim"],
    ["Yes, I can swim like a little fish!", "会呀，我能像小鱼一样游泳！", "fish"],
    ["Move your arms and kick your legs.", "动动你的手臂，踢踢你的腿。", "legs"],
    ["Look at me, Dad! I am swimming fast!", "看我，爸爸！我游得很快！", "fast"],
  ]],
  [2, "Playing with a Ball", "玩皮球", "Tom", "Noah", [
    ["Catch the ball, Noah!", "接住球，诺亚！", "ball"],
    ["Got it! Now jump and catch it, Tom!", "接住了！现在跳起来接住它，汤姆！", "jump"],
    ["Oops! It bounced over my head!", "哎呀！它从我头顶弹过去了！", "head"],
    ["Haha, let us run and get it back.", "哈哈，我们跑去把它捡回来吧。", "run"],
  ]],
  [2, "A Big Plane in the Sky", "天空中的大飞机", "Zoe", "Uncle Li", [
    ["Look up, Uncle! What is that in the sky?", "抬头看，叔叔！天上那是什么？", "uncle"],
    ["That is a big white plane, Zoe.", "那是一架白色大飞机，佐伊。", "plane"],
    ["Where is the plane going?", "飞机要飞去哪里呀？", "where"],
    ["Maybe it is flying to Beijing or Shanghai!", "也许它正飞往北京或上海呢！", "flying"],
  ]],
  [2, "Wash Your Face and Hands", "洗脸洗手", "Mom", "Tina", [
    ["Wake up, Tina! Please wash your face.", "起床啦，蒂娜！请洗洗脸。", "face"],
    ["OK, Mom. I washed my hands too.", "好的妈妈。我也洗了手。", "hands"],
    ["Do not forget to brush your teeth and open your mouth wide.", "别忘了刷牙，张大嘴巴。", "mouth"],
    ["All done! My face feels fresh and clean.", "全部弄好啦！我的脸感觉又清爽又干净。", "clean"],
  ]],
  [2, "Aunt May and Baby Cousin", "梅阿姨和小表弟", "Mom", "Lily", [
    ["Aunt May is coming to our home today.", "梅阿姨今天要来我们家。", "aunt"],
    ["Is she bringing my baby cousin?", "她会带我的小表弟来吗？", "baby"],
    ["Yes! Your cousin can walk now.", "是的！你的小表弟现在会走路了。", "cousin"],
    ["Yay! I will share my teddy bear with him.", "耶！我要把我的泰迪熊分享给他。", "share"],
  ]],
  [2, "Riding My New Bike", "骑我的新自行车", "Dad", "Sam", [
    ["Put on your helmet before you ride your bike.", "骑自行车前先戴好头盔。", "bike"],
    ["OK, Dad! Watch me ride around the park.", "好的爸爸！看我在公园里骑一圈。", "park"],
    ["Keep your feet on the pedals and look ahead.", "脚踩稳踏板，眼睛向前看。", "ahead"],
    ["I did it! Riding a bike is so fun!", "我做到啦！骑自行车太好玩了！", "fun"],
  ]],
  [2, "A Little Boat on the Lake", "湖上的小船", "Grandpa", "Anna", [
    ["Look at the blue lake, Anna.", "看那片蓝色的湖，安娜。", "lake"],
    ["I see a small boat on the water!", "我看见水面上有一艘小船！", "boat"],
    ["And far away, there is a big ship on the sea.", "在远处，大海上还有一艘大轮船。", "ship"],
    ["Can we row a boat this afternoon?", "我们今天下午可以划船吗？", "afternoon"],
  ]],
  [2, "Touch Your Nose and Ears", "摸摸鼻子和耳朵", "Miss Chen", "Class", [
    ["Let us play a game! Touch your nose.", "我们来玩个游戏吧！摸摸你的鼻子。", "nose"],
    ["Done! What is next, Miss Chen?", "摸好了！下一个是什么，陈老师？", "next"],
    ["Now touch your left ear with your right hand.", "现在用你的右手摸摸左耳朵。", "ear"],
    ["Haha! This body game is so funny!", "哈哈！这个身体部位游戏太有趣了！", "game"],
  ]],
  [2, "Strong Arms and Feet", "强壮的手臂和双脚", "Coach", "Kimi", [
    ["Stretch your arms up high, Kimi!", "把手高高举起来伸展，基米！", "arms"],
    ["Like this, Coach? I can reach the sky!", "像这样吗，教练？我都快摸到天空了！", "sky"],
    ["Now stand on one foot and count to five.", "现在单脚站立数到五。", "foot"],
    ["One, two, three, four, five! I did it!", "一、二、三、四、五！我坚持住了！", "five"],
  ]],
  [2, "My Happy Family Photo", "我幸福的全家福", "Lucy", "Emma", [
    ["Look at my family photo, Emma.", "看看我的全家福，艾玛。", "family"],
    ["Is that your grandfather next to your mother?", "你妈妈旁边那位是你的爷爷吗？", "grandfather"],
    ["Yes, and that is my grandmother smiling.", "是的，那位笑着的是我的奶奶。", "grandmother"],
    ["You have a very warm and happy family!", "你有一个非常温暖幸福的家庭！", "warm"],
  ]],
  [2, "Toy Train on the Carpet", "地毯上的玩具火车", "Leo", "Max", [
    ["Come and see my new toy train!", "快来看我的新玩具火车！", "train"],
    ["Wow, it is so long! It has five colorful cars.", "哇，它好长啊！有五节彩色车厢。", "long"],
    ["Press this button and it makes a sound.", "按这个按钮它还会发出声音。", "sound"],
    ["Choo-choo! Let us build a track together.", "呜呜！我们一起拼铁轨吧。", "build"],
  ]],

  // --- Grade 3 (17 dialogues): nature, clothes, home/rooms, adjectives ---
  [3, "A Bright Sun and Blue Sky", "明媚的太阳和蓝天", "Mom", "Lily", [
    ["Look out the window! The sun is shining.", "看窗外！太阳正照耀着。", "sun"],
    ["The sky is so blue with white clouds.", "天空好蓝，还有白色的云朵。", "sky"],
    ["Let us take a walk and look at the flowers.", "我们去散散步看看花吧。", "flowers"],
    ["Great! I love the green grass in the park.", "太棒了！我喜欢公园里绿油油的草地。", "grass"],
  ]],
  [3, "Stars and the Moon", "星星和月亮", "Dad", "Tom", [
    ["Come to the balcony, Tom. Look at the moon!", "到阳台来，汤姆。看月亮！", "moon"],
    ["It is so round and bright tonight!", "今晚的月亮又圆又亮！", "bright"],
    ["Can you see the little stars beside it?", "你能看见它旁边的小星星吗？", "stars"],
    ["Yes! They twinkle like little diamonds.", "能！它们像小钻石一样一闪一闪的。", "little"],
  ]],
  [3, "Take Your Umbrella", "带上你的雨伞", "Mom", "Amy", [
    ["Wait, Amy! Take your umbrella before you go.", "等等，艾米！出门前带上雨伞。", "umbrella"],
    ["Why? Is it going to rain soon?", "为什么？马上要下雨了吗？", "rain"],
    ["Yes, look at those dark clouds.", "是的，看那些乌云。", "clouds"],
    ["Thank you, Mom! I will wear my blue jacket too.", "谢谢妈妈！我也穿上我的蓝色夹克。", "jacket"],
  ]],
  [3, "Where Is My Key?", "我的钥匙在哪里", "Dad", "Ben", [
    ["Ben, have you seen my house key?", "本，你看见我的家门钥匙了吗？", "key"],
    ["Let me look in the living room.", "我去客厅找找看。", "room"],
    ["Is it on the sofa or under the table?", "它在沙发上还是桌子下面？", "sofa"],
    ["Aha! It is inside this small box on the table!", "啊哈！它在桌上的这个小盒子里！", "box"],
  ]],
  [3, "My Clean Bedroom", "我整洁的卧室", "Mia", "Zoe", [
    ["Welcome to my home! This is my bedroom.", "欢迎来到我家！这是我的卧室。", "bedroom"],
    ["Your bed is so neat and tidy!", "你的床铺得真整齐干净！", "bed"],
    ["I put my books on the desk and my toys in the box.", "我把书放在书桌上，玩具放进盒子里。", "desk"],
    ["You keep your room so clean!", "你把房间保持得真整洁！", "clean"],
  ]],
  [3, "Cooking in the Kitchen", "在厨房做饭", "Mom", "Leo", [
    ["What are you making in the kitchen, Mom?", "妈妈，你在厨房做什么好吃的？", "kitchen"],
    ["I am cooking eggplant and chicken for dinner.", "我在做晚餐的茄子和鸡肉。", "eggplant"],
    ["Can I put the cups on the table?", "我可以帮忙把杯子摆到桌子上吗？", "table"],
    ["Yes, thank you! Be careful with the glass cup.", "好的，谢谢你！小心玻璃杯哦。", "cup"],
  ]],
  [3, "Choosing New Clothes", "挑选新衣服", "Mom", "Lucy", [
    ["Winter is coming. Let us buy a warm sweater.", "冬天快来了。我们买件暖和的毛衣吧。", "sweater"],
    ["I like that yellow sweater with a cute star!", "我喜欢那件带可爱星星的黄色毛衣！", "star"],
    ["Do you need a pair of new trousers too?", "你还需要一条新裤子吗？", "trousers"],
    ["Yes! And a warm cap for cold mornings.", "要！再买一顶帽子给冷冷的早晨戴。", "cap"],
  ]],
  [3, "A Pretty Pink Dress", "漂亮的粉色连衣裙", "Emma", "Anna", [
    ["You look great today! I love your new dress.", "你今天真好看！我喜欢你的新连衣裙。", "dress"],
    ["Thank you! My grandma bought it for me.", "谢谢！是我奶奶给我买的。", "grandma"],
    ["Your white shoes and pink socks match it well!", "你的白鞋子和粉袜子跟它好配！", "shoes"],
    ["I feel so happy wearing these clothes.", "穿上这些衣服我好开心。", "clothes"],
  ]],
  [3, "Tall Tree and Short Grass", "高树与矮草", "Jack", "Noah", [
    ["Look at that tall tree beside the gate!", "看大门旁边那棵高大的树！", "tall"],
    ["Yes, it is much taller than our school bus.", "是啊，它比我们的校车高多了。", "bus"],
    ["And look at the short flowers around it.", "再看它周围矮矮的小花。", "short"],
    ["Big trees and small flowers make our school pretty.", "大树和小花让我们的学校很漂亮。", "school"],
  ]],
  [3, "Washing Up in the Bathroom", "在浴室洗漱", "Dad", "Max", [
    ["Max, please go to the bathroom and wash up.", "麦克斯，请去浴室洗漱吧。", "bathroom"],
    ["Wait a minute, Dad. I am putting away my shorts.", "等一下爸爸。我正在收我的短裤。", "shorts"],
    ["Good boy! Put your dirty socks in the basket.", "好孩子！把脏袜子放进篮子里。", "socks"],
    ["Done! Now I am ready for a bedtime story.", "弄好了！现在我准备好听睡前故事了。", "story"],
  ]],
  [3, "My Red Hat", "我的红帽子", "Tina", "Sam", [
    ["It is sunny today. Put on your hat, Sam!", "今天阳光很好。戴上你的帽子，山姆！", "hat"],
    ["Where is my red hat? I cannot find it.", "我的红帽子在哪里？我找不到了。", "find"],
    ["Look behind the sofa in the living room.", "看看客厅沙发后面。", "behind"],
    ["Oh, here it is! Thank you, Tina.", "哦，在这里！谢谢你，蒂娜。", "thank"],
  ]],
  [3, "Long Hair and Short Hair", "长发和短发", "Lily", "Mia", [
    ["Look at this picture of my two friends.", "看我两位朋友的这张照片。", "friends"],
    ["The girl with long hair is very tall.", "那个长头发的女孩很高。", "long"],
    ["And the boy with short hair has a big smile.", "那个短头发的男孩笑容很灿烂。", "smile"],
    ["They both love playing under the big tree.", "他们俩都喜欢在大树下玩耍。", "tree"],
  ]],
  [3, "A Cup of Warm Milk", "一杯温牛奶", "Grandma", "Kimi", [
    ["Here is a cup of warm milk for you, Kimi.", "给你一杯温牛奶，基米。", "cup"],
    ["Thank you, Grandma! It is not too hot.", "谢谢奶奶！它不太烫。", "warm"],
    ["Drink it slowly before you go to bed.", "上床睡觉前慢慢喝。", "bed"],
    ["Good night, Grandma! Sweet dreams.", "晚安，奶奶！做个好梦。", "night"],
  ]],
  [3, "Big Box, Small Box", "大盒子与小盒子", "Ben", "Lucy", [
    ["What is inside that big brown box?", "那个棕色大盒子里装的是什么？", "box"],
    ["It is a new table lamp for my bedroom.", "是给我卧室买的新台灯。", "bedroom"],
    ["And what is in this small box?", "那这个小盒子里是什么？", "small"],
    ["It is a shiny key chain for my schoolbag!", "是挂在我书包上的闪亮钥匙扣！", "key"],
  ]],
  [3, "Spring Flowers in the Garden", "花园里的春花", "Mom", "Emma", [
    ["Look at the red and yellow flowers in our garden!", "看我们花园里红红黄黄的花！", "flower"],
    ["They smell so sweet in the morning sun.", "它们在晨光下闻起来真香。", "sun"],
    ["Let us water the grass and the little tree.", "我们给草地和小树浇点水吧。", "grass"],
    ["OK! Watching plants grow is wonderful.", "好的！看着植物长大真奇妙。", "plants"],
  ]],
  [3, "Getting Dressed for School", "上学穿衣服", "Dad", "Leo", [
    ["Hurry up, Leo! Put on your clothes quickly.", "快点，利奥！赶紧穿好衣服。", "clothes"],
    ["I am putting on my sweater and trousers.", "我正在穿毛衣和裤子。", "trousers"],
    ["Do not forget your shoes by the door.", "别忘了门口的鞋子。", "shoes"],
    ["I am ready! Let us go to school now.", "我准备好了！我们现在去上学吧。", "ready"],
  ]],
  [3, "Cleaning the Living Room", "打扫客厅", "Mom", "Noah", [
    ["Can you help me clean our home today?", "今天你能帮我打扫一下家里吗？", "home"],
    ["Sure, Mom! I can wipe the big table.", "当然，妈妈！我可以擦大桌子。", "table"],
    ["Great! I will sweep near the sofa.", "太棒了！我来扫沙发附近。", "sofa"],
    ["Our home looks bright and clean now!", "我们家现在看起来又明亮又干净！", "bright"],
  ]],

  // --- Grade 4 (17 dialogues): days, subjects, places in town, weather ---
  [4, "My Favorite School Subject", "我最喜欢的学科", "Tom", "Lily", [
    ["What classes do we have on Monday morning?", "我们周一上午有什么课？", "monday"],
    ["We have Chinese, math, and English.", "我们有语文、数学和英语。", "english"],
    ["Which subject do you like best, Lily?", "莉莉，你最喜欢哪门学科？", "subject"],
    ["I like science and art because we do fun projects!", "我喜欢科学和美术，因为我们可以做有趣的项目！", "science"],
  ]],
  [4, "A Sunny Weekend at the Park", "晴朗的周末公园游", "Mom", "Jack", [
    ["What is the weather like this Saturday?", "这周六天气怎么样？", "weather"],
    ["The report says it will be sunny and warm!", "天气预报说会晴朗又暖和！", "sunny"],
    ["Let us have a picnic in the city park.", "我们去城市公园野餐吧。", "park"],
    ["Awesome! I can bring my kite and football.", "太棒了！我可以带上风筝和足球。", "weekend"],
  ]],
  [4, "Borrowing Books at the Library", "去图书馆借书", "Amy", "Ben", [
    ["Where are you going after school, Ben?", "本，你放学后要去哪里？", "school"],
    ["I am going to the school library.", "我要去学校图书馆。", "library"],
    ["What kind of books do you want to read?", "你想读哪类书？", "books"],
    ["I want a story book about space and science.", "我想借一本关于太空和科学的故事书。", "story"],
  ]],
  [4, "Rainy Day Plan", "雨天计划", "Dad", "Mia", [
    ["Oh no, it is rainy and windy outside.", "哦不，外面又下雨又刮风。", "rainy"],
    ["So we cannot play on the playground today.", "那我们今天不能在操场上玩了。", "playground"],
    ["How about going to the science museum instead?", "那我们改去科技博物馆怎么样？", "museum"],
    ["Great idea! The museum is warm and exciting.", "好主意！博物馆里又暖和又好玩。", "exciting"],
  ]],
  [4, "Shopping at the Supermarket", "去超市购物", "Mom", "Leo", [
    ["Let us walk down this street to the supermarket.", "我们沿着这条街走到超市吧。", "supermarket"],
    ["What do we need to buy for Sunday dinner?", "我们周日晚餐需要买什么？", "sunday"],
    ["We need fresh fruit, milk, and some bread.", "我们需要新鲜水果、牛奶和一些面包。", "fresh"],
    ["Can we also stop by the bookstore next door?", "我们还能顺便去隔壁书店吗？", "bookstore"],
  ]],
  [4, "Music and Art Class", "音乐与美术课", "Lucy", "Zoe", [
    ["Do you have music class on Friday?", "你周五有音乐课吗？", "music"],
    ["Yes! We are learning a happy new song.", "有！我们在学一首欢快的新歌。", "song"],
    ["I love art class on Thursday afternoon.", "我喜欢周四下午的美术课。", "art"],
    ["Let us draw the school garden together!", "我们一起画学校花园吧！", "garden"],
  ]],
  [4, "Going to the Cinema", "去看电影", "Sam", "Noah", [
    ["Are you free this Sunday afternoon, Noah?", "诺亚，你这周日下午有空吗？", "sunday"],
    ["Yes! Would you like to go to the cinema?", "有空！你想去电影院吗？", "cinema"],
    ["Sure! There is a new cartoon movie about a panda.", "当然！有一部关于熊猫的新动画电影。", "movie"],
    ["Let us meet in front of the cinema at two.", "我们两点在电影院门口见吧。", "meet"],
  ]],
  [4, "A Snowy Winter Morning", "下雪的冬日早晨", "Emma", "Mom", [
    ["Look, Mom! It is snowy outside!", "看，妈妈！外面下雪了！", "snowy"],
    ["Everything on the street is white with snow.", "街道上的一切都覆盖着白雪。", "snow"],
    ["Put on your thick coat so you stay warm.", "穿上你的厚外套保暖。", "warm"],
    ["Can we build a snowman in the garden later?", "一会儿我们可以在花园里堆雪人吗？", "garden"],
  ]],
  [4, "Where Is the Hospital?", "医院在哪里", "Tourist", "Kimi", [
    ["Excuse me, is there a hospital near here?", "打扰一下，这附近有医院吗？", "hospital"],
    ["Yes, go straight down this street.", "有的，沿着这条街直走。", "street"],
    ["Turn left at the bank, and you will see it.", "在银行处左转，你就会看到它。", "bank"],
    ["Thank you so much! You are very helpful.", "非常感谢！你真热心。", "helpful"],
  ]],
  [4, "Lunch at a Restaurant", "在餐馆吃午饭", "Dad", "Anna", [
    ["Let us eat lunch at that new restaurant.", "我们去那家新餐馆吃午饭吧。", "restaurant"],
    ["What would you like to order, Anna?", "安娜，你想点什么？", "order"],
    ["I would like chicken noodles and apple juice.", "我想要鸡肉面和苹果汁。", "noodles"],
    ["Sounds delicious! I will have rice and fish.", "听起来很美味！我点米饭和鱼。", "fish"],
  ]],
  [4, "Cloudy and Windy Weather", "多云刮风的天气", "Max", "Tina", [
    ["Is it sunny today, Tina?", "蒂娜，今天是晴天吗？", "sunny"],
    ["No, it is cloudy and a bit windy.", "不是，今天多云，还有点刮风。", "cloudy"],
    ["Look at the trees moving in the wind!", "看大树在风中摇摆！", "wind"],
    ["Good thing it is not raining yet.", "好在现在还没下雨。", "rain"],
  ]],
  [4, "Math Homework Help", "数学作业互助", "Ben", "Lily", [
    ["Math is a little hard for me this week.", "这周的数学对我来说有点难。", "math"],
    ["Do not worry! Let us do it together in the library.", "别担心！我们一起在图书馆做吧。", "library"],
    ["Thank you, Lily! You are great at math.", "谢谢你，莉莉！你数学真厉害。", "week"],
    ["And you can help me with my Chinese reading!", "你也可以帮我辅导语文阅读呀！", "chinese"],
  ]],
  [4, "Visiting the Toy Shop", "逛玩具店", "Mom", "Leo", [
    ["There is a small shop near the bookstore.", "书店附近有一家小商店。", "shop"],
    ["Can we go in and look for a gift?", "我们可以进去挑个礼物吗？", "gift"],
    ["Sure! Saturday is your cousin's birthday.", "当然！周六是你表弟的生日。", "saturday"],
    ["Let us buy him a colorful puzzle book.", "我们给他买一本彩色拼图书吧。", "bookstore"],
  ]],
  [4, "Running on the Playground", "在操场上跑步", "Coach", "Students", [
    ["The weather is warm and cloudy—great for running!", "天气暖和又多云，很适合跑步！", "warm"],
    ["Let us line up on the playground.", "大家在操场上排好队。", "playground"],
    ["Run two laps around the grass field.", "绕着草地操场跑两圈。", "grass"],
    ["Good job, everyone! Remember to drink water.", "大家做得好！记得喝水哦。", "water"],
  ]],
  [4, "Planning Our Week", "规划我们的一周", "Mom", "Emma", [
    ["What is your plan for this week, Emma?", "艾玛，你这周有什么计划？", "week"],
    ["I have English club on Tuesday and music on Thursday.", "我周二有英语社团，周四有音乐课。", "english"],
    ["What about the weekend?", "那周末呢？", "weekend"],
    ["On Saturday we can visit the museum together!", "周六我们可以一起去参观博物馆！", "museum"],
  ]],
  [4, "White Clouds in the Sky", "天空中的白云", "Zoe", "Noah", [
    ["Look at that big cloud in the sky!", "看天上那朵大云！", "cloud"],
    ["It looks just like a fluffy white sheep!", "它看起来就像一只毛茸茸的白绵羊！", "sheep"],
    ["The wind is blowing it slowly to the east.", "风正把它慢慢吹向东边。", "windy"],
    ["Watching clouds on Sunday is so relaxing.", "周日看云真让人放松。", "sunday"],
  ]],
  [4, "Finding the Bank", "寻找银行", "Dad", "Sam", [
    ["I need to stop at the bank before dinner.", "晚饭前我需要去一趟银行。", "bank"],
    ["Is the bank next to the supermarket?", "银行在超市旁边吗？", "supermarket"],
    ["Yes, right across from the city park.", "是的，就在城市公园正对面。", "park"],
    ["Great, then we can eat at the noodle restaurant!", "太好了，然后我们就可以去面馆吃饭了！", "restaurant"],
  ]],

  // --- Grade 5 (17 dialogues): months, seasons, festivals, sports, hobbies, instruments ---
  [5, "My Favorite Season", "我最喜欢的季节", "Lily", "Tom", [
    ["Which season do you like best, Tom?", "汤姆，你最喜欢哪个季节？", "season"],
    ["I like autumn best because the leaves turn gold.", "我最喜欢秋天，因为树叶会变成金色。", "autumn"],
    ["I love spring! Flowers bloom everywhere in March.", "我喜欢春天！三月到处都开满鲜花。", "spring"],
    ["Each season of the year has its own beauty.", "一年中的每个季节都有自己的美。", "year"],
  ]],
  [5, "Birthday Party in October", "十月的生日派对", "Amy", "Lucy", [
    ["When is your birthday, Lucy?", "露西，你的生日是什么时候？", "birthday"],
    ["It is on October twelfth!", "在十月十二日！", "october"],
    ["Will you have a birthday party at home?", "你会在家里办生日派对吗？", "party"],
    ["Yes! Please come and bring your happy smile—no gift needed!", "会的！带着开心的笑容来就好，不用带礼物！", "gift"],
  ]],
  [5, "Playing Basketball After School", "放学后打篮球", "Jack", "Max", [
    ["What sport do you play after school?", "你放学后做什么运动？", "sport"],
    ["I play basketball with my classmates.", "我和同班同学一起打篮球。", "basketball"],
    ["Do you also like football or ping-pong?", "你也喜欢足球或乒乓球吗？", "football"],
    ["I love ping-pong too! Let us play a match on Friday.", "我也爱打乒乓球！我们周五来打一场吧。", "match"],
  ]],
  [5, "Learning to Play the Piano", "学弹钢琴", "Mia", "Emma", [
    ["What is your favorite hobby, Emma?", "艾玛，你最喜欢的爱好是什么？", "hobby"],
    ["I love playing the piano every evening.", "我喜欢每天晚上弹钢琴。", "piano"],
    ["That is so cool! My brother plays the violin.", "真酷！我哥哥会拉小提琴。", "violin"],
    ["Maybe we can play a song together at the school festival!", "也许我们可以在校园艺术节上合奏一曲！", "festival"],
  ]],
  [5, "Summer Holiday Plans", "暑假计划", "Ben", "Noah", [
    ["Summer is coming soon! When does our holiday start?", "夏天快到了！我们的假期什么时候开始？", "summer"],
    ["It starts in July and lasts through August.", "七月开始，一直持续到八月。", "august"],
    ["I want to learn tennis and swim every week.", "我想学网球，并且每周都去游泳。", "tennis"],
    ["Sounds like a healthy and fun holiday!", "听起来是一个健康又有趣的假期！", "holiday"],
  ]],
  [5, "Homework and Housework", "作业与家务", "Mom", "Leo", [
    ["Have you finished your homework yet, Leo?", "利奥，你写完作业了吗？", "homework"],
    ["Yes, Mom! I just checked my English exercises.", "写完了妈妈！我刚检查完英语练习。", "checked"],
    ["Could you help me with a little housework?", "你能帮我做点家务吗？", "housework"],
    ["Of course! I can sweep the floor and set the table.", "当然！我可以扫地和摆桌子。", "table"],
  ]],
  [5, "Winter Snow in December", "十二月的冬雪", "Zoe", "Anna", [
    ["December is finally here! Winter is my favorite season.", "十二月终于到了！冬天是我最喜欢的季节。", "december"],
    ["Why do you like winter so much, Anna?", "安娜，你为什么这么喜欢冬天？", "winter"],
    ["Because we can skate and celebrate the New Year in January!", "因为我们可以滑冰，还能在一月庆祝新年！", "january"],
    ["True! And Spring Festival comes in January or February.", "没错！春节就在一月或二月呢。", "february"],
  ]],
  [5, "Badminton Match on Sunday", "周日羽毛球赛", "Sam", "Tina", [
    ["Do you want to play badminton with me this Sunday?", "这周日你想和我一起打羽毛球吗？", "badminton"],
    ["Yes! Let us invite Kimi too.", "好呀！我们也邀请基米吧。", "invite"],
    ["I bought two new rackets last month.", "我上个月买了两副新球拍。", "month"],
    ["Awesome! Playing sports keeps us strong.", "太棒了！做运动让我们保持强壮。", "sports"],
  ]],
  [5, "Guitar Club on Wednesday", "周三吉他社团", "Max", "Ben", [
    ["I heard you joined the guitar club!", "我听说你加入了吉他社团！", "guitar"],
    ["Yes! Our teacher teaches us simple folk songs.", "是的！老师教我们简单的民谣歌曲。", "songs"],
    ["Is it hard to play the guitar at first?", "刚开始弹吉他难吗？", "hard"],
    ["A little, but practicing every day makes it fun.", "有一点，但每天练习就会觉得很有趣。", "practice"],
  ]],
  [5, "Using the Computer Wisely", "合理使用电脑", "Dad", "Lucy", [
    ["What are you doing on the computer, Lucy?", "露西，你在电脑上做什么呢？", "computer"],
    ["I am looking up facts for my science homework.", "我在查科学作业的资料。", "homework"],
    ["Good! Remember to rest your eyes every twenty minutes.", "很好！记得每二十分钟休息一下眼睛。", "eyes"],
    ["I will, Dad. After this I will practice the piano.", "好的爸爸。查完这个我就去练钢琴。", "piano"],
  ]],
  [5, "Teachers' Day in September", "九月的教师节", "Lily", "Mia", [
    ["New term begins in September!", "新学期在九月开始啦！", "september"],
    ["Yes, and September tenth is Teachers' Day.", "是啊，九月十日就是教师节。", "september"],
    ["Let us make a handmade card as a gift for Miss Wang.", "我们亲手做一张贺卡当礼物送给王老师吧。", "gift"],
    ["She will love our thank-you notes!", "她一定会喜欢我们的感谢信！", "notes"],
  ]],
  [5, "Planting Trees in March", "三月植树", "Teacher", "Students", [
    ["March is a great month for planting trees.", "三月是植树的好月份。", "march"],
    ["Spring rain helps young trees grow fast.", "春雨能帮助小树快快长大。", "spring"],
    ["In April and May, the hills will look bright green.", "到了四月和五月，山坡就会一片翠绿。", "april"],
    ["Let us take good care of every tree we plant!", "让我们好好爱护我们种下的每一棵树！", "plant"],
  ]],
  [5, "Thanksgiving and November", "十一月的感恩", "Emma", "Jack", [
    ["November is getting cool and breezy.", "十一月变得凉爽多风了。", "november"],
    ["Yes, autumn is almost over and winter is near.", "是的，秋天快结束了，冬天近了。", "autumn"],
    ["We should always say thank you to our parents.", "我们应该经常对父母说谢谢。", "parents"],
    ["I plan to cook a simple breakfast for them this weekend.", "我打算这周末给他们做一顿简单的早餐。", "weekend"],
  ]],
  [5, "May Day Holiday", "五一假期", "Noah", "Sam", [
    ["What will you do during the May holiday?", "五月假期你打算做什么？", "may"],
    ["My family is going to have a picnic in the hills.", "我们全家打算去山上野餐。", "holiday"],
    ["Will you bring your badminton rackets?", "你会带上羽毛球拍吗？", "badminton"],
    ["Yes! And my sister will bring her guitar.", "会的！我姐姐还会带上她的吉他。", "guitar"],
  ]],
  [5, "Table Tennis Champions", "乒乓球小冠军", "Kimi", "Leo", [
    ["You play ping-pong so well, Leo!", "利奥，你乒乓球打得真棒！", "ping-pong"],
    ["Thanks! I practice three times a week.", "谢谢！我每周练习三次。", "week"],
    ["Who is your favorite ping-pong player?", "你最喜欢的乒乓球运动员是谁？", "favorite"],
    ["I admire athletes who never give up!", "我佩服永不放弃的运动员！", "never"],
  ]],
  [5, "Mid-Autumn Festival", "中秋佳节", "Grandma", "Anna", [
    ["Mid-Autumn Festival is a warm family festival.", "中秋节是一个温暖的家庭节日。", "festival"],
    ["We eat mooncakes and look at the bright round moon.", "我们吃月饼，赏又亮又圆的月亮。", "moon"],
    ["It usually comes in September or October.", "它通常在九月或十月。", "october"],
    ["I love listening to your stories under the moon, Grandma!", "奶奶，我最喜欢在月光下听你讲故事了！", "stories"],
  ]],
  [5, "Weekend Hobby Club", "周末兴趣社团", "Tina", "Zoe", [
    ["What hobby club did you choose this year?", "今年你选了什么兴趣社团？", "hobby"],
    ["I joined the violin club, and I love it!", "我加入了小提琴社团，我很喜欢！", "violin"],
    ["I chose the basketball team because I love team sports.", "我选了篮球队，因为我喜欢团队运动。", "basketball"],
    ["Having a hobby makes every week colorful!", "拥有一个爱好让每周都丰富多彩！", "year"],
  ]],

  // --- Grade 6 (16 dialogues): environment, health, feelings, travel, culture ---
  [6, "Protecting Our Earth", "保护我们的地球", "Teacher", "Lily", [
    ["The earth is our only home. How can we protect it?", "地球是我们唯一的家园。我们怎样才能保护它？", "earth"],
    ["We should save water and never waste food or paper.", "我们应该节约用水，绝不浪费食物和纸张。", "waste"],
    ["We can also plant more trees to keep the air clean.", "我们还可以多种树，保持空气清新。", "air"],
    ["Every small action helps protect our planet!", "每一个小小的行动都能帮助保护我们的星球！", "protect"],
  ]],
  [6, "Seeing the Doctor", "看医生", "Doctor", "Tom", [
    ["What is the matter with you, Tom? You look tired.", "汤姆，你怎么了？你看起来很累。", "tired"],
    ["I have a bad headache and a cough since last night.", "我从昨晚开始就头疼得厉害，还咳嗽。", "headache"],
    ["Let me check—you have a slight fever. Take this medicine.", "我检查一下——你有点低烧。吃点药吧。", "medicine"],
    ["Thank you, Doctor. I will drink warm water and get a good rest.", "谢谢医生。我会多喝温水好好休息的。", "rest"],
  ]],
  [6, "A Trip to the Mountain", "登山之旅", "Jack", "Ben", [
    ["Did you enjoy your trip to the mountain last weekend?", "上周末你的登山之旅玩得开心吗？", "mountain"],
    ["Yes! The forest was green and the river was crystal clear.", "开心极了！森林郁郁葱葱，河水清澈见底。", "forest"],
    ["Were you tired when you reached the top?", "爬到山顶的时候你累吗？", "tired"],
    ["A little, but I felt so excited seeing the whole valley!", "有一点，但看到整片山谷时我激动极了！", "excited"],
  ]],
  [6, "Keeping Healthy Every Day", "每天保持健康", "Mom", "Mia", [
    ["Good health is more important than anything else.", "健康比什么都重要。", "health"],
    ["How can I stay healthy during Grade 6?", "六年级我怎样才能保持健康？", "healthy"],
    ["Do exercise for thirty minutes daily and eat vegetables.", "每天锻炼三十分钟，多吃蔬菜。", "exercise"],
    ["And sleep early so I never feel sick or sleepy in class!", "还要早点睡觉，这样上课就不会生病或犯困！", "sick"],
  ]],
  [6, "Saving Water and Energy", "节约水电", "Amy", "Leo", [
    ["Please turn off the tap tightly so we do not waste water.", "请拧紧水龙头，不要浪费水。", "save"],
    ["Oh, sorry! I also remember to turn off the lights.", "哦，抱歉！我也记得随手关灯。", "lights"],
    ["Clean water from rivers and lakes is precious.", "来自江河湖泊的淡水非常宝贵。", "river"],
    ["Let us make a poster about saving water for our class!", "我们给班里做一张节约用水的海报吧！", "poster"],
  ]],
  [6, "Traveling Around China", "游历中国", "Lucy", "Emma", [
    ["China is a big country with a long history.", "中国是一个历史悠久的大国。", "history"],
    ["Which city would you like to visit next summer?", "明年夏天你想去游览哪座城市？", "visit"],
    ["I want to travel to Xi'an and see the ancient walls.", "我想去西安旅游，看看古老的城墙。", "travel"],
    ["And I hope to visit a quiet village near a lake.", "我希望去湖边一个宁静的村庄看看。", "village"],
  ]],
  [6, "Don't Be Worried Before Tests", "考前别焦虑", "Miss Wang", "Max", [
    ["You look worried today, Max. What happened?", "麦克斯，你今天看起来很担心。发生什么事了？", "worried"],
    ["I am a little afraid of our English test tomorrow.", "我有点害怕明天的英语测试。", "afraid"],
    ["Take a deep breath! You studied hard and you are ready.", "深呼吸！你学习很努力，已经准备好了。", "ready"],
    ["Thank you, Miss Wang. I feel much calmer now!", "谢谢王老师。我现在平静多了！", "calmer"],
  ]],
  [6, "Toothache Lesson", "牙疼的教训", "Mom", "Sam", [
    ["Why are you holding your cheek, Sam?", "山姆，你为什么捂着脸颊？", "cheek"],
    ["I have a terrible toothache!", "我牙疼得厉害！", "toothache"],
    ["That is because you ate too many candies before bed.", "那是因为你睡前吃了太多糖果。", "candies"],
    ["I promise I will brush my teeth carefully twice a day!", "我保证以后每天认真刷牙两次！", "brush"],
  ]],
  [6, "Fresh Air in the Forest", "森林里的新鲜空气", "Dad", "Zoe", [
    ["Take a deep breath, Zoe! How does the air feel here?", "深呼吸，佐伊！这里的空气感觉怎么样？", "air"],
    ["It feels so fresh and cool in the forest!", "森林里的空气又清新又凉爽！", "forest"],
    ["Trees clean the air and give birds a safe home.", "树木净化空气，还给鸟儿安全的家。", "birds"],
    ["We must plant more trees around our city too.", "我们在城市周围也要多种树。", "city"],
  ]],
  [6, "When You Feel Angry", "当你生气时", "Noah", "Tina", [
    ["You looked angry just now, Tina. Are you okay?", "蒂娜，你刚才看起来很生气。你还好吗？", "angry"],
    ["My little brother drew on my notebook, so I got upset.", "我弟弟在我笔记本上乱画，所以我很不开心。", "upset"],
    ["Counting to ten and taking a walk helps me cool down.", "数到十再去散散步能帮我冷静下来。", "walk"],
    ["Thanks, Noah! Talking to a friend makes me feel better.", "谢谢诺亚！和朋友聊聊让我感觉好多了。", "better"],
  ]],
  [6, "A Wonderful School Trip", "精彩的学校研学", "Anna", "Kimi", [
    ["Our class is going on a trip to the nature park!", "我们班要去自然公园研学旅行啦！", "trip"],
    ["I am so excited! We can walk by the lake and watch birds.", "我好激动！我们可以在湖边散步观鸟。", "lake"],
    ["Remember to take a reusable bottle so we make less waste.", "记得带可重复使用的水壶，减少垃圾浪费。", "waste"],
    ["Great reminder! Protecting nature starts with us.", "很棒的提醒！保护自然从我们做起。", "nature"],
  ]],
  [6, "Friends Around the World", "世界各地的朋友", "Teacher", "Students", [
    ["English helps us talk with people from every country.", "英语帮助我们和来自每个国家的人交流。", "country"],
    ["We can share Chinese history and culture with the world.", "我们可以向世界分享中国历史和文化。", "world"],
    ["I want to tell foreign friends about China and pandas!", "我想给外国朋友讲中国和熊猫！", "china"],
    ["Keep practicing, and you will be a great cultural ambassador!", "继续练习，你们都会成为出色的文化小使者！", "keep"],
  ]],
  [6, "Caring for a Sick Friend", "关心生病的朋友", "Lily", "Emma", [
    ["Lucy did not come to school today because she is ill.", "露西今天没来上学，因为她生病了。", "ill"],
    ["Oh no! Does she have a fever or a cough?", "哦不！她是发烧了还是咳嗽了？", "cough"],
    ["She has a slight fever and needs to rest at home.", "她有点发烧，需要在家休息。", "fever"],
    ["Let us bring her today's notes after school!", "我们放学后把今天的笔记带给她吧！", "notes"],
  ]],
  [6, "Morning Exercise Habit", "晨练好习惯", "Grandpa", "Jack", [
    ["Why do you wake up early every day, Grandpa?", "爷爷，您为什么每天都起这么早？", "early"],
    ["Because morning exercise keeps my body strong and healthy.", "因为晨练让我的身体强壮又健康。", "exercise"],
    ["Can I jog with you by the river tomorrow morning?", "明天早上我能和您一起在河边慢跑吗？", "river"],
    ["Of course! Good habits start when you are young.", "当然可以！好习惯要从小养成。", "young"],
  ]],
  [6, "Visiting a Quiet Village", "探访宁静乡村", "Ben", "Mia", [
    ["Where did you spend your holiday, Mia?", "米娅，你的假期是在哪里度过的？", "holiday"],
    ["I went to visit my aunt's village in the hills.", "我去山里看望阿姨住的村庄了。", "village"],
    ["Was it very different from our busy city?", "那里和我们繁忙的城市很不一样吗？", "city"],
    ["Yes! The night sky was full of stars and the air was pure.", "是的！夜空满天繁星，空气非常纯净。", "stars"],
  ]],
  [6, "Looking Forward to Middle School", "期待升入初中", "Tom", "Lucy", [
    ["We will finish Grade 6 in a few months!", "再过几个月我们就要六年级毕业了！", "months"],
    ["I feel both excited and a little worried about middle school.", "对于初中生活，我既激动又有点担心。", "excited"],
    ["We will learn new subjects and make new friends.", "我们会学新科目，交新朋友。", "friends"],
    ["Let us work hard and enjoy our last primary school year!", "让我们努力学习，珍惜小学最后一年吧！", "enjoy"],
  ]],
];

// ============================================================================
// 2. 80 Primary School Grammar Questions (Grades 1-6, all 8 categories)
// ============================================================================
const GRAMMAR_SEEDS = [
  // --- Grade 1 (12 questions): Be动词与代词, 名词单复数与冠词 ---
  [1, "Be动词与代词", "Be动词 am 的用法", "I ", " a happy student.", ["am", "is", "are", "be"], 0, "第一人称单数 I 后面固定搭配 am。", "主语是 I，be 动词要用 am。", "I am eager to learn new English words every day.", "我是一名快乐的学生。"],
  [1, "Be动词与代词", "Be动词 is 的用法", "This ", " my little white cat.", ["am", "is", "are", "be"], 1, "单数指示代词 This 后用 is。", "This 表示“这个”，是单数，搭配 is。", "This is the most adorable pet in our neighborhood.", "这是我的小白猫。"],
  [1, "Be动词与代词", "Be动词 are 的用法", "We ", " good friends.", ["am", "is", "are", "was"], 2, "复数主语 We 后面搭配 are。", "We 表示“我们”，是复数，be 动词用 are。", "We are close companions who share every joyful moment.", "我们是好朋友。"],
  [1, "Be动词与代词", "人称代词 He", "Tom is a boy. ", " likes red apples.", ["She", "He", "It", "They"], 1, "指代男性单数用主格 He。", "Tom 是男孩名，作主语用 He。", "He has a strong preference for fresh orchard apples.", "汤姆是个男孩。他喜欢红苹果。"],
  [1, "Be动词与代词", "人称代词 She", "Miss Li is our teacher. ", " is very kind.", ["He", "It", "She", "We"], 2, "指代女性单数用主格 She。", "Miss Li 是女老师，主格代词用 She。", "She is an inspiring educator beloved by all students.", "李老师是我们的老师。她非常和蔼。"],
  [1, "Be动词与代词", "物主代词 my", "Hello! ", " name is Lily.", ["I", "Me", "My", "Mine"], 2, "名词 name 前用形容词性物主代词 my。", "表示“我的名字”要用 My name。", "My name is Lily, and I am delighted to meet you.", "你好！我的名字叫莉莉。"],
  [1, "名词单复数与冠词", "不定冠词 an + 元音音素", "I want to eat ", " apple.", ["a", "an", "the", "two"], 1, "apple 以元音音素 /æ/ 开头，用不定冠词 an。", "表示“一个苹果”，apple 元音开头用 an。", "I would love to enjoy a crisp, freshly picked apple.", "我想吃一个苹果。"],
  [1, "名词单复数与冠词", "不定冠词 an + egg", "Mom gives me ", " egg for breakfast.", ["a", "an", "are", "is"], 1, "egg 以元音音素 /e/ 开头，用 an。", "an egg 表示“一个鸡蛋”。", "A boiled egg provides essential protein for breakfast.", "妈妈早餐给我一个鸡蛋。"],
  [1, "名词单复数与冠词", "不定冠词 a + 辅音音素", "Look! That is ", " yellow duck.", ["a", "an", "two", "are"], 0, "yellow 以辅音音素 /j/ 开头，用 a。", "a yellow duck 表示“一只黄鸭子”。", "A bright yellow duckling is paddling across the pond.", "看！那是一只黄色的鸭子。"],
  [1, "名词单复数与冠词", "规则名词复数 -s", "I can see three ", " on the farm.", ["pig", "pigs", "a pig", "piges"], 1, "数词 three 后接可数名词复数 pigs。", "three 表示三只，pig 变复数直接加 s。", "Three lively pigs are resting happily in the barn.", "我能在农场上看见三头猪。"],
  [1, "名词单复数与冠词", "单复数同形 sheep", "There are five white ", " on the hill.", ["sheeps", "sheep", "a sheep", "sheepes"], 1, "sheep 单复数同形，复数不加 s。", "five 后用复数，但 sheep 单复数同形。", "Five white sheep are grazing peacefully on the hillside.", "山坡上有五只白绵羊。"],
  [1, "名词单复数与冠词", "不可数名词 milk", "Please drink some ", " every morning.", ["milk", "milks", "a milk", "an milk"], 0, "milk 是不可数名词，不能加 s 也不能用 a/an。", "牛奶不可数，some 后直接用 milk。", "Drinking warm milk every morning supports healthy growth.", "请每天早上喝一些牛奶。"],

  // --- Grade 2 (12 questions): Be动词与代词, 名词单复数与冠词, 情态动词 can ---
  [2, "Be动词与代词", "Be动词 are 与 you", "How ", " you today, Sam?", ["am", "is", "are", "be"], 2, "第二人称 you 无论单复数都搭配 are。", "How are you? 是固定问候句型。", "How are you getting along today, Sam?", "山姆，你今天好吗？"],
  [2, "Be动词与代词", "物主代词 his", "This is my brother. ", " toy car is red.", ["He", "His", "Him", "Her"], 1, "名词 toy car 前表示“他的”用 his。", "my brother 是男孩，“他的玩具车”用 His。", "His bright red model car zooms across the floor.", "这是我的弟弟。他的玩具车是红色的。"],
  [2, "Be动词与代词", "物主代词 her", "Amy is my sister. ", " kite is very high.", ["She", "Her", "His", "He"], 1, "名词 kite 前表示“她的”用 her。", "Amy 是女孩，“她的风筝”用 Her。", "Her colorful kite soars effortlessly above the meadow.", "艾米是我的姐姐。她的风筝飞得很高。"],
  [2, "Be动词与代词", "复数指示代词 These", " ", " are my grandfather and grandmother.", ["This", "That", "These", "It"], 2, "后面 be 动词是 are，主语指代两个人，用复数 These。", "表示“这些是……”用 These are。", "These are my beloved grandparents in the family portrait.", "这是我的爷爷和奶奶。"],
  [2, "名词单复数与冠词", "不规则复数 feet", "Wash your hands and ", " before bed.", ["foot", "foots", "feet", "feets"], 2, "foot 的复数是不规则变化 feet。", "两只脚用复数 feet。", "Remember to wash your hands and feet thoroughly before bedtime.", "睡前洗洗手和脚。"],
  [2, "名词单复数与冠词", "复数 buses (-es)", "There are two red ", " on the road.", ["bus", "buss", "buses", "a bus"], 2, "以 s 结尾的名词变复数加 -es，bus → buses。", "two 后用复数 buses。", "Two red double-decker buses are approaching the station.", "马路上有两辆红色公交车。"],
  [2, "名词单复数与冠词", "交通方式 by + 交通工具", "We go to Grandpa's home ", " train.", ["in", "on", "by", "at"], 2, "“by + 交通工具单数”中间不加冠词，by train 坐火车。", "坐火车固定搭配为 by train。", "Traveling by train allows us to enjoy the countryside scenery.", "我们坐火车去爷爷家。"],
  [2, "一般将来时与情态动词", "情态动词 can + 动词原形", "My sister can ", " very well.", ["dances", "dancing", "dance", "to dance"], 2, "情态动词 can 后必须接动词原形。", "can 后直接用动词原形 dance。", "My sister can perform graceful dances on stage.", "我姐姐跳舞跳得非常好。"],
  [2, "一般将来时与情态动词", "情态动词 can 一般疑问句", "—Can you swim? —Yes, I ", ".", ["am", "do", "can", "can't"], 2, "Can you...? 的肯定回答是 Yes, I can.", "用 can 提问，肯定回答也用 can。", "Yes, I can swim confidently across the entire pool.", "——你会游泳吗？——是的，我会。"],
  [2, "一般将来时与情态动词", "情态动词 can't 否定", "A baby ", " ride a bike yet.", ["can", "can't", "is", "aren't"], 1, "句尾 yet 和语境表明“还不会”，用否定 can't。", "小宝宝还不会骑自行车，选 can't。", "A toddler cannot ride a bicycle without training wheels yet.", "小宝宝还不会骑自行车。"],
  [2, "名词单复数与冠词", "身体部位复数 eyes", "The cute rabbit has two big ", ".", ["eye", "eyes", "an eye", "eye's"], 1, "two 后接复数名词 eyes。", "两只大眼睛用 two big eyes。", "The adorable rabbit has two bright, expressive eyes.", "这只可爱的兔子有两只大眼睛。"],
  [2, "Be动词与代词", "Be动词 is 与单数名词", "My uncle ", " a tall man.", ["am", "is", "are", "be"], 1, "My uncle 是第三人称单数，be 动词用 is。", "单数主语搭配 is。", "My uncle is a remarkably tall and cheerful gentleman.", "我的叔叔是一个高个子男人。"],

  // --- Grade 3 (14 questions): 介词与There be句型, 名词单复数与冠词, 一般现在时 ---
  [3, "介词与There be句型", "There is + 单数名词", " ", " a big bed in my bedroom.", ["There are", "There is", "Have", "Has"], 1, "There be 句型表示“某处有某物”，a big bed 是单数，用 There is。", "单数名词前用 There is。", "There is a cozy wooden bed in the corner of my bedroom.", "我的卧室里有一张大床。"],
  [3, "介词与There be句型", "There are + 复数名词", " ", " many beautiful flowers in the garden.", ["There is", "There are", "It is", "They are"], 1, "many flowers 是复数，There be 句型用 There are。", "复数主语搭配 There are。", "There are vibrant seasonal flowers blooming throughout the garden.", "花园里有许多美丽的花。"],
  [3, "介词与There be句型", "方位介词 under", "Look! The cat is sleeping ", " the table.", ["in", "under", "between", "of"], 1, "under 表示“在……下面”。", "小猫睡在桌子下面，选 under。", "The sleepy kitten is curled up quietly under the dining table.", "看！小猫正在桌子下面睡觉。"],
  [3, "介词与There be句型", "方位介词 in", "Mom is cooking dinner ", " the kitchen.", ["on", "in", "under", "to"], 1, "在某个房间内部用介词 in。", "在厨房里用 in the kitchen。", "Mom is preparing a fragrant homemade dinner in the kitchen.", "妈妈正在厨房里做晚饭。"],
  [3, "介词与There be句型", "方位介词 on", "There is a glass cup ", " the desk.", ["in", "on", "at", "from"], 1, "物体放在平面表面上用 on。", "杯子在书桌表面上用 on the desk。", "A clear glass cup sits neatly on the wooden study desk.", "书桌上有一个玻璃杯。"],
  [3, "介词与There be句型", "方位介词 behind", "My red hat is ", " the sofa.", ["behind", "at", "of", "with"], 0, "behind 表示“在……后面”。", "帽子在沙发后面，用 behind。", "My crimson cap had slipped quietly behind the living room sofa.", "我的红帽子在沙发后面。"],
  [3, "名词单复数与冠词", "定冠词 the + 独一无二事物", "Look at ", " moon in the night sky!", ["a", "an", "the", "/"], 2, "世界上独一无二的事物（sun, moon, sky）前用定冠词 the。", "月亮独一无二，用 the moon。", "Gaze up at the luminous full moon glowing in the night sky.", "看夜空中的月亮！"],
  [3, "名词单复数与冠词", "不定冠词 an + umbrella", "Please take ", " umbrella with you.", ["a", "an", "two", "are"], 1, "umbrella 以元音音素 /ʌ/ 开头，用 an。", "一把雨伞是 an umbrella。", "Be sure to carry a compact umbrella in case of sudden showers.", "请随身带一把雨伞。"],
  [3, "名词单复数与冠词", "复数 boxes (-es)", "Put your toys in these two ", ".", ["box", "boxs", "boxes", "a box"], 2, "以 x 结尾的名词变复数加 -es，box → boxes。", "two 后接复数 boxes。", "Please organize your building blocks inside these two storage boxes.", "把你的玩具放进这两个盒子里。"],
  [3, "名词单复数与冠词", "成双衣物 a pair of", "I need a new pair of ", " for school.", ["shoe", "shoes", "a shoe", "sock"], 1, "a pair of 后接成双出现的复数名词 shoes。", "一双鞋是 a pair of shoes。", "I need a durable new pair of running shoes for PE class.", "上学我需要一双新鞋。"],
  [3, "一般现在时", "动词 have / has", "Lucy ", " a pretty pink dress.", ["have", "has", "is", "are"], 1, "第三人称单数 Lucy 后表示“拥有”用 has。", "主语 Lucy 是三单，用 has。", "Lucy owns a charming pastel pink dress for special occasions.", "露西有一条漂亮的粉色连衣裙。"],
  [3, "一般现在时", "I like + 动词/名词", "I ", " green grass and tall trees.", ["likes", "like", "liking", "am like"], 1, "主语 I 在一般现在时中接动词原形 like。", "I 后面动词用原形 like。", "I genuinely appreciate lush green lawns and towering shade trees.", "我喜欢绿草和高树。"],
  [3, "一般现在时", "一般疑问句 Do you...?", "—", " you have a blue sweater? —Yes, I do.", ["Are", "Is", "Do", "Does"], 2, "实义动词 have 的一般疑问句，主语是 you，用助动词 Do。", "答句是 Yes, I do，故问句用 Do。", "Do you happen to own a cozy navy-blue wool sweater?", "——你有一件蓝色毛衣吗？——是的，我有。"],
  [3, "名词单复数与冠词", "复数 dresses (-es)", "There are three colorful ", " in the shop.", ["dress", "dresss", "dresses", "a dress"], 2, "以 s 结尾的名词变复数加 -es，dress → dresses。", "three 后用复数 dresses。", "Three vividly patterned dresses are displayed in the boutique window.", "商店里有三条五颜六色的连衣裙。"],

  // --- Grade 4 (14 questions): 一般现在时, 现在进行时, 介词与There be句型, 比较级与特殊疑问句 ---
  [4, "介词与There be句型", "星期前用介词 on", "We have music and art ", " Friday.", ["in", "on", "at", "to"], 1, "具体的星期几前面用介词 on。", "在星期五固定用 on Friday。", "We look forward to our creative music and art workshops on Friday.", "我们周五有音乐课和美术课。"],
  [4, "介词与There be句型", "There be 否定句 any", "There aren't ", " clouds in the sky today.", ["some", "any", "a", "an"], 1, "否定句中表示“一些”通常用 any 而不用 some。", "aren't 是否定，搭配 any。", "There are scarcely any clouds drifting across the clear sky today.", "今天天空中没有云。"],
  [4, "介词与There be句型", "There be 就近原则", "There ", " a library and two gardens in our school.", ["is", "are", "am", "be"], 0, "There be 遵循就近原则，紧挨着 a library 是单数，用 is。", "离 be 动词最近的是单数 a library，选 is。", "There is a modern library alongside two tranquil gardens on campus.", "我们学校里有一座图书馆和两个花园。"],
  [4, "一般现在时", "第三人称单数 likes", "My best friend ", " science very much.", ["like", "likes", "liking", "to like"], 1, "主语 My best friend 是三单，动词加 s → likes。", "三单主语配 likes。", "My closest friend is deeply fascinated by hands-on science experiments.", "我最好的朋友非常喜欢科学。"],
  [4, "一般现在时", "三单助动词 Does", "—", " Sam go to the park on Sunday? —Yes, he does.", ["Do", "Does", "Is", "Are"], 1, "主语 Sam 是三单，助动词用 Does。", "答句为 Yes, he does，问句用 Does。", "Does Sam regularly visit the neighborhood park on Sunday mornings?", "——山姆周日去公园吗？——是的，他去。"],
  [4, "一般现在时", "三单否定 doesn't", "Tom ", " like rainy days.", ["don't", "doesn't", "isn't", "aren't"], 1, "三单主语 Tom 的实义动词否定用 doesn't + 动词原形。", "Tom 是三单，否定用 doesn't。", "Tom rarely enjoys dreary, rainy afternoons indoors.", "汤姆不喜欢下雨天。"],
  [4, "现在进行时", "be + doing (is reading)", "Look! Lily ", " a storybook in the library.", ["read", "reads", "is reading", "reading"], 2, "Look! 提示动作正在发生，用现在进行时 be + doing。", "主语 Lily 是单数，用 is reading。", "Look! Lily is engrossed in an illustrated storybook in the library.", "看！莉莉正在图书馆里读故事书。"],
  [4, "现在进行时", "be + doing (are playing)", "Listen! The children ", " on the playground.", ["play", "plays", "are playing", "is playing"], 2, "Listen! 提示现在进行时，主语 The children 是复数，用 are playing。", "复数主语搭配 are playing。", "Listen! The children are playing enthusiastically on the sunny playground.", "听！孩子们正在操场上玩耍。"],
  [4, "现在进行时", "重读闭音节双写 running", "The little dog is ", " after the ball now.", ["run", "runs", "runing", "running"], 3, "run 变现在分词需双写尾字母 n 再加 ing → running。", "now 提示进行时，run → running。", "The energetic puppy is sprinting playfully after the bouncing ball.", "小狗现在正在追着球跑。"],
  [4, "现在进行时", "去 e 加 ing (making)", "Look! They are ", " a big snowman in the garden.", ["make", "makes", "making", "makeing"], 2, "以不发音 e 结尾的动词变现在分词要去 e 加 ing → making。", "make → making。", "They are happily sculpting a cheerful snowman in the snowy garden.", "看！他们正在花园里堆一个大雪人。"],
  [4, "比较级与特殊疑问句", "询问天气 What's...like?", "—", " is the weather like today? —It is sunny and warm.", ["How", "What", "Where", "When"], 1, "询问天气的固定句型为 What is the weather like...? 或 How is the weather?", "句中有 like，必须用 What。", "What is the weather forecast like for this weekend?", "——今天天气怎么样？——晴朗又暖和。"],
  [4, "比较级与特殊疑问句", "询问地点 Where", "—", " is the science museum? —It is next to the bank.", ["What", "When", "Where", "Who"], 2, "答句回答位置 next to the bank，用 Where 提问。", "问地点用 Where。", "Where is the municipal science museum located?", "——科技博物馆在哪里？——在银行旁边。"],
  [4, "比较级与特殊疑问句", "询问学科 Which", "—", " subject do you like best? —English!", ["Who", "Where", "Which", "When"], 2, "在特定范围（各学科）中选择“哪一个”用 Which。", "Which subject 表示“哪门学科”。", "Which academic subject sparks your greatest curiosity?", "——你最喜欢哪门学科？——英语！"],
  [4, "介词与There be句型", "时间介词 at + 时刻", "Let us meet at the cinema ", " two o'clock.", ["in", "on", "at", "under"], 2, "具体时刻点前用介词 at。", "在两点钟用 at two o'clock。", "Let us gather outside the cinema entrance promptly at two o'clock.", "我们两点钟在电影院见吧。"],

  // --- Grade 5 (14 questions): 一般现在时, 现在进行时, 一般将来时与情态动词, 一般过去时, 比较级与特殊疑问句 ---
  [5, "介词与There be句型", "月份前用介词 in", "Our summer holiday starts ", " July.", ["on", "at", "in", "to"], 2, "月份和季节前面用介词 in。", "在七月用 in July。", "Our much-anticipated summer vacation officially begins in July.", "我们的暑假在七月开始。"],
  [5, "介词与There be句型", "具体日期前用 on", "Lucy's birthday is ", " October 12th.", ["in", "on", "at", "for"], 1, "具体到某月某日前面用介词 on。", "十月十二日是具体某一天，用 on。", "Lucy's birthday celebration takes place on October 12th.", "露西的生日在十月十二日。"],
  [5, "名词单复数与冠词", "球类运动不加 the", "Jack often plays ", " after school.", ["a basketball", "the basketball", "basketball", "basketballs"], 2, "play 后接球类运动名词时不加冠词 the。", "打篮球固定表达是 play basketball。", "Jack regularly plays competitive basketball after afternoon classes.", "杰克放学后经常打篮球。"],
  [5, "名词单复数与冠词", "西洋乐器前加 the", "Emma can play ", " piano very well.", ["a", "an", "the", "/"], 2, "play 后接西洋乐器名词时必须加定冠词 the。", "弹钢琴是 play the piano。", "Emma plays the classical piano with remarkable grace.", "艾玛钢琴弹得非常好。"],
  [5, "一般现在时", "频率副词与三单", "He usually ", " his homework before dinner.", ["do", "does", "doing", "did"], 1, "usually 表示经常性习惯，主语 He 是三单，用 does。", "三单主语 + usually，do 变 does。", "He consistently completes his homework before evening dinner.", "他通常在晚饭前做完作业。"],
  [5, "现在进行时", "现在进行时疑问句", "—What ", " your brother doing? —He is playing the violin.", ["am", "is", "are", "does"], 1, "主语 your brother 是单数，现在进行时助动词用 is。", "What is he doing? 结构。", "What piece is your brother currently practicing on the violin?", "——你哥哥正在做什么？——他正在拉小提琴。"],
  [5, "现在进行时", "重读闭音节双写 swimming", "Look! The boys are ", " happily in the pool.", ["swim", "swims", "swiming", "swimming"], 3, "swim 变现在分词要双写 m 再加 ing → swimming。", "are + swimming 构成现在进行时。", "The boys are swimming energetically across the sunlit pool.", "看！男孩们正在泳池里开心地游泳。"],
  [5, "一般将来时与情态动词", "be going to 将来时", "We ", " have a birthday party next Sunday.", ["is going to", "are going to", "go to", "went to"], 1, "next Sunday 表示将来，主语 We 用 are going to + 动词原形。", "We 搭配 are going to。", "We are going to host a joyful birthday gathering next Sunday.", "我们下周日要办一场生日派对。"],
  [5, "一般将来时与情态动词", "will + 动词原形", "My family will ", " a picnic in the hills tomorrow.", ["has", "having", "have", "had"], 2, "will 表示一般将来时，后接动词原形 have。", "will 后必须用动词原形。", "My family will enjoy a scenic picnic in the hills tomorrow.", "明天我们全家将去山上野餐。"],
  [5, "一般将来时与情态动词", "情态动词 should 建议", "We ", " help our parents with housework.", ["should", "are", "were", "did"], 0, "should 表示“应该”，后接动词原形。", "表达“应该帮父母做家务”用 should。", "We should willingly share household chores with our parents.", "我们应该帮父母做家务。"],
  [5, "一般过去时", "规则过去式 played", "I ", " badminton with Sam yesterday afternoon.", ["play", "plays", "played", "playing"], 2, "yesterday afternoon 表示过去时间，动词用过去式 played。", "yesterday 提示一般过去时。", "I played an exciting game of badminton with Sam yesterday afternoon.", "昨天下午我和山姆打了羽毛球。"],
  [5, "一般过去时", "不规则过去式 bought", "Mom ", " a nice birthday gift for me last week.", ["buy", "buys", "bought", "buying"], 2, "last week 表示上周（过去），buy 的过去式是不规则变化 bought。", "buy 的过去式为 bought。", "Mom thoughtfully bought a memorable birthday gift for me last week.", "妈妈上周给我买了一份漂亮的生日礼物。"],
  [5, "比较级与特殊疑问句", "询问时间 When", "—", " is Teachers' Day? —It is on September 10th.", ["Where", "When", "Who", "How"], 1, "答句是日期，询问时间用 When。", "问“什么时候”用 When。", "When do students across China celebrate Teachers' Day?", "——教师节是什么时候？——在九月十日。"],
  [5, "比较级与特殊疑问句", "询问频率 How often", "—", " do you practice ping-pong? —Three times a week.", ["How many", "How much", "How often", "How long"], 2, "答句 Three times a week 表示频率，用 How often 提问。", "问“多久一次”用 How often。", "How often do you train for table tennis each week?", "——你多久练一次乒乓球？——每周三次。"],

  // --- Grade 6 (14 questions): 一般过去时, 一般将来时与情态动词, 比较级与特殊疑问句 ---
  [6, "一般过去时", "不规则过去式 went", "Mia ", " to a quiet village during her winter holiday.", ["go", "goes", "went", "going"], 2, "go 的过去式是不规则变化 went。", "描述过去假期去了某地用 went。", "Mia traveled to a serene mountain village over winter break.", "米娅寒假去了一个宁静的村庄。"],
  [6, "一般过去时", "一般过去时疑问句 Did", "—", " you visit the museum last Saturday? —Yes, I did.", ["Do", "Does", "Did", "Were"], 2, "last Saturday 是过去时间，实义动词疑问句用 Did。", "答句为 Yes, I did，问句用 Did。", "Did you have a chance to explore the history museum last Saturday?", "——你上周六去参观博物馆了吗？——是的，我去了。"],
  [6, "一般过去时", "一般过去时否定 didn't + 原形", "Lucy didn't ", " to school yesterday because she was ill.", ["go", "went", "goes", "going"], 0, "didn't 后面必须还原为动词原形 go。", "助动词 didn't 后接动词原形。", "Lucy was unable to attend school yesterday due to a mild fever.", "露西昨天因为生病没去上学。"],
  [6, "一般过去时", "Be动词过去式 was", "The air in the forest ", " so fresh yesterday morning.", ["is", "are", "was", "were"], 2, "yesterday morning 是过去时间，air 不可数看作单数，用 was。", "不可数名词 air 在过去时中用 was。", "The crisp mountain air in the forest was wonderfully refreshing.", "昨天早上森林里的空气非常清新。"],
  [6, "一般过去时", "Be动词过去式 were", "We ", " very excited when we saw the clear lake.", ["is", "am", "was", "were"], 3, "主语 We 是复数，从句 saw 是过去时，主句 be 动词用 were。", "复数过去式用 were。", "We were thoroughly thrilled upon glimpsing the crystal-clear lake.", "看到清澈的湖水时我们非常激动。"],
  [6, "一般将来时与情态动词", "情态动词 shouldn't", "We ", " waste clean water or throw rubbish in the river.", ["should", "shouldn't", "can", "are"], 1, "句意表示“不应该浪费水或扔垃圾”，用否定 shouldn't。", "保护环境不应浪费，选 shouldn't。", "We must not waste precious freshwater or pollute our rivers.", "我们不应该浪费干净的水或往河里扔垃圾。"],
  [6, "一般将来时与情态动词", "情态动词 must", "You have a fever. You ", " take your medicine and rest.", ["must", "mustn't", "can't", "aren't"], 0, "发烧了“必须”按时吃药休息，用 must。", "must 表示“必须”。", "Since you have a fever, you must follow the prescription and rest.", "你发烧了。你必须吃药并休息。"],
  [6, "一般将来时与情态动词", "一般将来时 will be", "Next year, we ", " middle school students.", ["are", "were", "will be", "be"], 2, "Next year 表示明年（将来），“将成为”用 will be。", "一般将来时用 will be。", "Next autumn, we will proudly step into middle school life.", "明年，我们将成为初中生。"],
  [6, "比较级与特殊疑问句", "形容词比较级 taller", "The mountain is much ", " than the hill behind our village.", ["tall", "taller", "tallest", "more tall"], 1, "句中有比较标志词 than，单音节形容词 tall 变比较级加 -er → taller。", "than 前用比较级 taller。", "That snow-capped peak towers much higher than the hills nearby.", "这座大山比我们村后的小山高得多。"],
  [6, "比较级与特殊疑问句", "形容词比较级 healthier", "Doing exercise makes us ", " than before.", ["healthy", "healthier", "healthiest", "more healthy"], 1, "以辅音字母 + y 结尾的 healthy 变比较级，改 y 为 i 加 er → healthier。", "than before 提示用比较级 healthier。", "Consistent daily exercise keeps us noticeably healthier than before.", "锻炼让我们比以前更健康。"],
  [6, "比较级与特殊疑问句", "多音节比较级 more important", "Good health is ", " than anything else.", ["important", "importanter", "more important", "most important"], 2, "多音节形容词 important 的比较级在前面加 more → more important。", "than 前多音节词用 more + 原级。", "Maintaining good health is far more valuable than anything else.", "健康比其他任何事情都更重要。"],
  [6, "比较级与特殊疑问句", "不规则比较级 better", "After a good rest, Tom feels much ", " today.", ["good", "well", "better", "best"], 2, "much 可修饰比较级，good/well 的不规则比较级是 better。", "much 后接比较级 better。", "After a restful night's sleep, Tom feels remarkably better today.", "好好休息后，汤姆今天感觉好多了。"],
  [6, "比较级与特殊疑问句", "询问身体状况 What's the matter?", "—", " is the matter with you? —I have a toothache.", ["How", "What", "Where", "Why"], 1, "关心对方怎么了固定句型为 What is the matter with you?", "固定表达用 What。", "What seems to be troubling you today? You look quite pale.", "——你怎么了？——我牙疼。"],
  [6, "比较级与特殊疑问句", "询问原因 Why", "—", " should we plant more trees? —Because trees keep the air clean.", ["What", "When", "Why", "Which"], 2, "答句以 Because 开头说明原因，问句用 Why。", "Because 对应疑问词 Why。", "Why is planting urban trees essential for cleaner air?", "——我们为什么要多种树？——因为树能保持空气清新。"],
];

async function run() {
  console.log(`Preparing ${LISTENING_SEEDS.length} listening dialogues and ${GRAMMAR_SEEDS.length} grammar questions...`);

  // Fetch existing titles/topics to stay idempotent
  const [exLRes, exGRes] = await Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/listening_dialogues?stage=eq.xiaoxue&select=id,title&limit=2000`, {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
    }),
    fetch(`${SUPABASE_URL}/rest/v1/grammar_questions?stage=eq.xiaoxue&select=id,topic&limit=2000`, {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
    }),
  ]);
  const exL = await exLRes.json();
  const exG = await exGRes.json();
  const exLTitles = new Set((Array.isArray(exL) ? exL : []).map((r) => String(r.title || "").trim().toLowerCase()));
  const exGIds = new Set((Array.isArray(exG) ? exG : []).map((r) => String(r.id)));

  const listeningRows = [];
  LISTENING_SEEDS.forEach(([grade, title, topicZh, spkA, spkB, lines], idx) => {
    if (exLTitles.has(title.toLowerCase())) return;
    listeningRows.push({
      id: `xx-v2-listen-g${grade}-${String(idx + 1).padStart(3, "0")}`,
      stage: "xiaoxue",
      grade_level: grade,
      title,
      topic: `小学${grade}年级听力精听 · ${topicZh}`,
      lines: lines.map(([text, zh, blankWord], li) => ({
        id: li + 1,
        speaker: li % 2 === 0 ? spkA : spkB,
        text,
        zh,
        blankWord,
      })),
    });
  });

  const grammarRows = [];
  GRAMMAR_SEEDS.forEach(([grade, category, subtopic, pre, post, options, answer, rule, explanation, ieltsUpgrade, sentenceZh], idx) => {
    const id = `xx-v2-gram-g${grade}-${String(idx + 1).padStart(3, "0")}`;
    if (exGIds.has(id)) return;
    const parts = [];
    if (pre) parts.push({ role: "subject", text: pre });
    parts.push({ role: "blank", text: "" });
    if (post) parts.push({ role: "clause", text: post });
    grammarRows.push({
      id,
      stage: "xiaoxue",
      grade_level: grade,
      category,
      topic: `${category} · ${subtopic}`,
      sentence_parts: parts,
      options,
      answer,
      rule,
      explanation,
      ielts_upgrade: ieltsUpgrade,
      sentence_zh: sentenceZh,
    });
  });

  if (listeningRows.length > 0) {
    for (let i = 0; i < listeningRows.length; i += 25) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/listening_dialogues`, {
        method: "POST",
        headers: HEADERS,
        body: JSON.stringify(listeningRows.slice(i, i + 25)),
      });
      if (!res.ok) {
        console.error("Failed inserting listening batch:", res.status, await res.text());
        process.exit(1);
      }
    }
  }
  console.log(`Inserted ${listeningRows.length} new listening_dialogues.`);

  if (grammarRows.length > 0) {
    for (let i = 0; i < grammarRows.length; i += 25) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/grammar_questions`, {
        method: "POST",
        headers: HEADERS,
        body: JSON.stringify(grammarRows.slice(i, i + 25)),
      });
      if (!res.ok) {
        console.error("Failed inserting grammar batch:", res.status, await res.text());
        process.exit(1);
      }
    }
  }
  console.log(`Inserted ${grammarRows.length} new grammar_questions.`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
