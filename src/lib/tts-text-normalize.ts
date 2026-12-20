const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];

const TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];

const ORDINAL_ONES: Record<number, string> = {
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
  5: "fifth",
  6: "sixth",
  7: "seventh",
  8: "eighth",
  9: "ninth",
  10: "tenth",
  11: "eleventh",
  12: "twelfth",
  13: "thirteenth",
  14: "fourteenth",
  15: "fifteenth",
  16: "sixteenth",
  17: "seventeenth",
  18: "eighteenth",
  19: "nineteenth",
};

const ORDINAL_TENS: Record<number, string> = {
  20: "twentieth",
  30: "thirtieth",
  40: "fortieth",
  50: "fiftieth",
  60: "sixtieth",
  70: "seventieth",
  80: "eightieth",
  90: "ninetieth",
};

export function intToEnglishWords(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  const num = Math.floor(n);
  if (num < 20) return ONES[num];
  if (num < 100) {
    const t = Math.floor(num / 10);
    const r = num % 10;
    return r === 0 ? TENS[t] : `${TENS[t]}-${ONES[r]}`;
  }
  if (num < 1000) {
    const h = Math.floor(num / 100);
    const r = num % 100;
    return r === 0 ? `${ONES[h]} hundred` : `${ONES[h]} hundred ${intToEnglishWords(r)}`;
  }
  if (num < 1_000_000) {
    const th = Math.floor(num / 1000);
    const r = num % 1000;
    return r === 0
      ? `${intToEnglishWords(th)} thousand`
      : `${intToEnglishWords(th)} thousand ${intToEnglishWords(r)}`;
  }
  if (num < 1_000_000_000) {
    const m = Math.floor(num / 1_000_000);
    const r = num % 1_000_000;
    return r === 0
      ? `${intToEnglishWords(m)} million`
      : `${intToEnglishWords(m)} million ${intToEnglishWords(r)}`;
  }
  return String(num)
    .split("")
    .map((d) => ONES[Number(d)] ?? d)
    .join(" ");
}

function intToOrdinalWords(n: number): string {
  if (n <= 0 || n >= 1000) return `${intToEnglishWords(n)}th`;
  if (ORDINAL_ONES[n]) return ORDINAL_ONES[n];
  if (ORDINAL_TENS[n]) return ORDINAL_TENS[n];
  if (n < 100) {
    const t = Math.floor(n / 10) * 10;
    const r = n % 10;
    return `${TENS[t / 10]}-${ORDINAL_ONES[r]}`;
  }
  const h = Math.floor(n / 100);
  const r = n % 100;
  return r === 0 ? `${ONES[h]} hundredth` : `${ONES[h]} hundred ${intToOrdinalWords(r)}`;
}

function yearToEnglishWords(year: number): string {
  if (year === 2000) return "two thousand";
  if (year > 2000 && year < 2010) return `two thousand ${ONES[year - 2000]}`;
  const hi = Math.floor(year / 100);
  const lo = year % 100;
  if (lo === 0) return `${intToEnglishWords(hi)} hundred`;
  if (lo < 10) return `${intToEnglishWords(hi)} oh ${ONES[lo]}`;
  return `${intToEnglishWords(hi)} ${intToEnglishWords(lo)}`;
}

function decimalToEnglishWords(intPart: string, fracPart: string): string {
  const cleanInt = Number(intPart.replace(/,/g, ""));
  const fracWords = fracPart
    .split("")
    .map((d) => ONES[Number(d)] ?? d)
    .join(" ");
  return `${intToEnglishWords(cleanInt)} point ${fracWords}`;
}

/**
 * 将英文句子中的阿拉伯数字、时间、百分比、货币、序数词、年份以及常见中文地名
 * 规范化为英文拼读形式，避免双语 TTS（如豆包 2.0/3.0、腾讯 TTS）把英文里的数字读成中文（如把 "Grade 9" 读成 "Grade 九"）。
 * 仅用于语音合成，不影响页面展示文本。
 */
export function normalizeEnglishTextForTTS(raw: string): string {
  let text = raw
    .replace(/\bXi['’\s-]?an\b/gi, "Shee-ahn")
    .replace(/\bShaanxi\b/gi, "Shahn-shee")
    .replace(/\bQinling\b/gi, "Chin-ling")
    .replace(/\bQingdao\b/gi, "Ching-dow")
    .replace(/\bChongqing\b/gi, "Chong-ching")
    .replace(/\bSuzhou\b/gi, "Soo-joh")
    .replace(/\bHangzhou\b/gi, "Hahng-joh")
    .replace(/\bGuangzhou\b/gi, "Gwahng-joh")
    .replace(/\bShenzhen\b/gi, "Shun-jen");

  // 1. 时间：7:30, 8:05, 9:00 a.m.
  text = text.replace(
    /\b([01]?\d|2[0-3]):([0-5]\d)(\s*(?:a\.?m\.?|p\.?m\.?))?\b/gi,
    (_m, hStr: string, mStr: string, ampm?: string) => {
      const h = Number(hStr);
      const min = Number(mStr);
      const suffix = ampm ? ` ${ampm.trim()}` : "";
      const hWord = intToEnglishWords(h);
      if (min === 0) {
        return suffix ? `${hWord}${suffix}` : `${hWord} o'clock`;
      }
      if (min < 10) {
        return `${hWord} oh ${ONES[min]}${suffix}`;
      }
      return `${hWord} ${intToEnglishWords(min)}${suffix}`;
    }
  );

  // 2. 温度：25°C / 75°F
  text = text.replace(/(\d+(?:\.\d+)?)\s*°\s*([CF])\b/gi, (_m, numStr: string, unit: string) => {
    const numWords = numStr.includes(".")
      ? decimalToEnglishWords(numStr.split(".")[0], numStr.split(".")[1])
      : intToEnglishWords(Number(numStr));
    return `${numWords} degrees ${unit.toUpperCase() === "C" ? "Celsius" : "Fahrenheit"}`;
  });

  // 3. 货币：$25, $19.50, £10, ¥50, €12
  text = text.replace(
    /([$£¥€])\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\b/g,
    (_m, sym: string, intStr: string, decStr?: string) => {
      const amount = Number(intStr.replace(/,/g, ""));
      const unitMap: Record<string, [string, string, string]> = {
        $: ["dollar", "dollars", "cents"],
        "£": ["pound", "pounds", "pence"],
        "¥": ["yuan", "yuan", "fen"],
        "€": ["euro", "euros", "cents"],
      };
      const [singular, plural, subUnit] = unitMap[sym] || ["dollar", "dollars", "cents"];
      const mainUnit = amount === 1 ? singular : plural;
      if (decStr) {
        const subVal = Number(decStr.length === 1 ? `${decStr}0` : decStr);
        if (subVal > 0) {
          return `${intToEnglishWords(amount)} ${mainUnit} and ${intToEnglishWords(subVal)} ${subUnit}`;
        }
      }
      return `${intToEnglishWords(amount)} ${mainUnit}`;
    }
  );

  // 4. 百分比：70%, 12.5%
  text = text.replace(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*%/g, (_m, intStr: string, decStr?: string) => {
    const words = decStr
      ? decimalToEnglishWords(intStr, decStr)
      : intToEnglishWords(Number(intStr.replace(/,/g, "")));
    return `${words} percent`;
  });

  // 5. 序数词：1st, 2nd, 3rd, 21st
  text = text.replace(/\b(\d{1,3})(st|nd|rd|th)\b/gi, (_m, numStr: string) => {
    return intToOrdinalWords(Number(numStr));
  });

  // 6. 常见四位年份（1900–2099，且不带小数点或逗号）
  text = text.replace(/(?<![\d.,])\b(19\d{2}|20\d{2})\b(?![\d.,])/g, (_m, yStr: string) => {
    return yearToEnglishWords(Number(yStr));
  });

  // 7. 小数：3.5, 0.25
  text = text.replace(/\b(\d{1,3}(?:,\d{3})+|\d+)\.(\d+)\b/g, (_m, intStr: string, decStr: string) => {
    return decimalToEnglishWords(intStr, decStr);
  });

  // 8. 其余整数（包含连字符复合词如 64-year-old、10-minute 以及 Grade 9、20 orders 等）
  text = text.replace(/\b(\d{1,3}(?:,\d{3})+|\d+)\b/g, (_m, numStr: string) => {
    const val = Number(numStr.replace(/,/g, ""));
    return intToEnglishWords(val);
  });

  return text;
}
