/**
 * 教务有时把职称接在姓名后面：“张映雪讲师”“胡巍助理研究员”。
 * 同一位老师带不带职称都是一个人，比对和显示都用去掉职称的姓名。
 */
const TITLE_SUFFIX = /^([\u3400-\u9fff·]{2,}?)(?:(?:特聘|正高级|高级|中级|初级|助理|实习|研究|副|主任|主管|主治)*(?:教授|讲师|助教|研究员|实习员|馆员|实验师|工程师|药师|医师|教师|老师))$/u;

export function cleanTeacherName(raw: string) {
  const name = raw.trim();
  return TITLE_SUFFIX.exec(name)?.[1] ?? name;
}

/** 名字比对用：忽略空白、大小写和全半角括号。 */
export function normalizeCourseText(text: string) {
  return text.toLowerCase().replace(/\s+/gu, "").replace(/（/gu, "(").replace(/）/gu, ")");
}

/**
 * 按学期拆开、其实是同一批老师接着教的课：体育（一）到（四）对同学来说就是“体育”，选的是老师。
 * 高等数学（一）（二）这类每学期内容不同的不在这里，仍分开。
 */
const TERM_SERIES = /^((?:大学|公共)?体育|体质测试|形势与政策|大学英语|英语听说|英语阅读|综合英语)(?:\(?(?:[一二三四五六七八]|[1-8]|[ⅰ-ⅷ]|i{1,3}|iv)\)?)?$/u;

function seriesName(name: string) {
  return TERM_SERIES.exec(normalizeCourseText(name))?.[1] ?? null;
}

/** 这类课一个人会跟好几位老师，每位老师可以各写一篇。 */
export function isTermSeries(name: string) {
  return seriesName(name) !== null;
}

/** 页面上的课程名：按学期拆开的课去掉“（一）”。 */
export function courseDisplayName(name: string) {
  return seriesName(name) ?? name;
}

/** 同名课的归并键；除了按学期拆开的那几门，“（一）”“（二）”仍是两门课。 */
export function courseGroupKey(name: string) {
  return seriesName(name) ?? normalizeCourseText(name);
}
