export type XiaoxueGrade = 1 | 2 | 3 | 4 | 5 | 6;
export type XiaoxueScopeGrade = XiaoxueGrade | "all";

export const XIAOXUE_GRADES: XiaoxueGrade[] = [1, 2, 3, 4, 5, 6];

export const XIAOXUE_GRADE_LABELS: Record<XiaoxueGrade, string> = {
  1: "一年级",
  2: "二年级",
  3: "三年级",
  4: "四年级",
  5: "五年级",
  6: "六年级",
};

/**
 * 根据学生所在年级计算默认可见题库上限：
 * 1年级 -> 1-2年级
 * 2年级 -> 1-3年级
 * 3年级 -> 1-4年级
 * 4年级 -> 1-5年级
 * 5年级/6年级 -> 1-6年级
 */
export function getDefaultMaxGrade(userGrade: XiaoxueGrade): XiaoxueGrade {
  if (userGrade >= 5) return 6;
  return (userGrade + 1) as XiaoxueGrade;
}

export function normalizeXiaoxueGrade(val: unknown, fallback: XiaoxueGrade = 3): XiaoxueGrade {
  const n = Number(val);
  if (n >= 1 && n <= 6 && Number.isInteger(n)) return n as XiaoxueGrade;
  return fallback;
}

export function normalizeXiaoxueScopeGrade(
  val: unknown,
  fallback: XiaoxueScopeGrade = "all"
): XiaoxueScopeGrade {
  if (val === "all" || val === null || val === undefined || val === "") return "all";
  const n = Number(val);
  if (n >= 1 && n <= 6 && Number.isInteger(n)) return n as XiaoxueGrade;
  return fallback;
}

export function inferWordGradeFromUnit(unitLabel?: string): XiaoxueGrade {
  if (!unitLabel) return 3;
  if (unitLabel.includes("一年级")) return 1;
  if (unitLabel.includes("二年级")) return 2;
  if (unitLabel.includes("三年级")) return 3;
  if (unitLabel.includes("四年级")) return 4;
  if (unitLabel.includes("五年级")) return 5;
  if (unitLabel.includes("六年级")) return 6;
  return 3;
}
