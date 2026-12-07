import assert from "node:assert/strict";
import test from "node:test";
import {
  buildNeuCalendar,
  mergeNeuFreeRooms,
  neuPeriodsFromLessons,
  neuSemesterLabel,
  parseNeuExams,
  parseNeuGrades,
  parseNeuLessonSegment,
  parseNeuSchedule,
  parseNeuSemesterList,
  parseNeuTermWeeks,
  parseNeuWeeks,
  visibleNeuSemesters,
} from "../src/schools/neu/parser";
import {
  decryptVpnHost,
  encryptPassCredentials,
  encryptVpnHost,
  innerTarget,
  isNeuToken,
  parsePassError,
  parsePassLoginForm,
  vpnUrl,
} from "../src/schools/neu/client";
import { NEU_CAMPUS_PERIODS } from "../src/schools/neu/profile";
import { isNjucmToken } from "../src/schools/njucm/client";

// 以下样本按 2026-12 东北大学 WebVPN 与金智 EMAP 教务（jwxt.neu.edu.cn/jwapp）的真实响应结构手写，姓名学号等都是虚构的。

test("WebVPN 主机名加密与学校门户上的地址一致", () => {
  // 资源门户 /user/portal_groups 给的「东北大学主页」和「教务系统(新)」地址。
  assert.equal(encryptVpnHost("www.neu.edu.cn"), "62304135386136393339346365373340a7f6b37184c05393f71c7e3d850b");
  assert.equal(encryptVpnHost("jwxt.neu.edu.cn"), "62304135386136393339346365373340baf6bc2bc4cb43c8bc1d6f66c806db");
  assert.equal(decryptVpnHost(encryptVpnHost("219.216.96.4:8080")), "219.216.96.4:8080");
  assert.equal(
    vpnUrl("http://jwxt.neu.edu.cn/jwapp/sys/kbapp/*default/index.do?a=1"),
    "https://webvpn.neu.edu.cn/http/62304135386136393339346365373340baf6bc2bc4cb43c8bc1d6f66c806db/jwapp/sys/kbapp/*default/index.do?a=1",
  );
  assert.deepEqual(
    innerTarget(new URL("https://webvpn.neu.edu.cn/https/62304135386136393339346365373340a0e0b72cc4cb43c8bc1d6f66c806db/tpass/login?x=1")),
    { host: "pass.neu.edu.cn", path: "/tpass/login" },
  );
  assert.equal(innerTarget(new URL("https://webvpn.neu.edu.cn/login")), null);
  // 跳转不能把请求带到学校以外的地方。
  assert.throws(() => vpnUrl("https://example.com/"));
});

test("统一认证：账号密码按页面 JSEncrypt 加密，表单和失败提示能认出来", () => {
  // 页面公钥 2048 位：密文 256 字节，base64 344 个字符；PKCS#1 v1.5 每次结果不同。
  const first = encryptPassCredentials("20249999", "secret");
  assert.equal(first.length, 344);
  assert.notEqual(first, encryptPassCredentials("20249999", "secret"));

  const page = `<form id="loginForm" action="/https/6230/tpass/login?service=https%3A%2F%2Fwebvpn.neu.edu.cn%2Flogin%3Fcas_login%3Dtrue&amp;x=1" method="post">
    <input type="hidden" id="lt" name="lt" value="LT-12-abc-tpass" />
    <input type="hidden" name="execution" value="e1s2" />
    <span id="errormsg" style="display:none;">账号不存在！</span>
    <span id="errormsghide" class="login_box_title_notice script_red">账号与密码不匹配，请重新输入<br/></span>`;
  assert.deepEqual(parsePassLoginForm(page), {
    action: "/https/6230/tpass/login?service=https%3A%2F%2Fwebvpn.neu.edu.cn%2Flogin%3Fcas_login%3Dtrue&x=1",
    lt: "LT-12-abc-tpass",
    execution: "e1s2",
  });
  assert.equal(parsePassError(page), "账号与密码不匹配，请重新输入");
  assert.equal(parsePassError(page.replace(/<span id="errormsghide"[\s\S]*$/u, "")), "");
  assert.equal(parsePassLoginForm("<html>ok</html>"), null);
});

test("令牌前缀区分学校", () => {
  assert.equal(isNeuToken("neu_abc"), true);
  assert.equal(isNeuToken("njucm_abc"), false);
  assert.equal(isNjucmToken("neu_abc"), false);
});

test("周次：逗号分段，单双周只管前面那一段", () => {
  assert.deepEqual(parseNeuWeeks("11-12周,14-18周"), [11, 12, 14, 15, 16, 17, 18]);
  assert.deepEqual(parseNeuWeeks("1-8周(单)"), [1, 3, 5, 7]);
  assert.deepEqual(parseNeuWeeks("2周,3-9周(双)"), [2, 4, 6, 8]);
  assert.deepEqual(parseNeuWeeks("abc"), []);
});

test("一格里按周次分的段：老师、地点、停课、没排教室、实践课格式", () => {
  assert.deepEqual(parseNeuLessonSegment("11-12周,14-18周张三,李四  南湖校区 教304 "), {
    weeks: [11, 12, 14, 15, 16, 17, 18], teachers: ["张三", "李四"], location: "教304", cancelled: false,
  });
  assert.deepEqual(parseNeuLessonSegment("10周,13周张三  南湖校区 线上 "), { weeks: [10, 13], teachers: ["张三"], location: "线上", cancelled: false });
  assert.equal(parseNeuLessonSegment("5周王五  南湖校区 停课 ")?.cancelled, true);
  assert.equal(parseNeuLessonSegment("3-4周王五  南湖校区")?.location, undefined);
  assert.deepEqual(parseNeuLessonSegment("1-8周(单) 赵六 工程训练中心101房间(综合实验楼一期101) 自动化2405 "), {
    weeks: [1, 3, 5, 7], teachers: ["赵六"], location: "工程训练中心101房间(综合实验楼一期101)", cancelled: false,
  });
  assert.equal(parseNeuLessonSegment(" 南湖校区"), null);
  // 实验课：地点后跟班级名单（括号里是人数）和分组，多个教室各带校区前缀；没排教室的只剩班级名单。
  assert.equal(parseNeuLessonSegment("14周赵六  南湖校区 南湖校区信息学馆133,南湖校区信息学馆135 自动化2406(31) ")?.location, "信息学馆133、信息学馆135");
  assert.equal(parseNeuLessonSegment("17周赵六  南湖校区 信息楼248-A 自动化2401（强基班)(16),自动化2406(16) ")?.location, "信息楼248-A");
  assert.equal(parseNeuLessonSegment("17周赵六  南湖校区  自动化2406(31) ")?.location, undefined);
  assert.equal(parseNeuLessonSegment("16周赵六  南湖校区 南湖校区综合实验大楼740 第1实验班 ")?.location, "综合实验大楼740");
});

function lesson(courseName: string, dayOfWeek: number, beginSection: number, endSection: number, cells: string[], extra: Record<string, unknown> = {}) {
  return {
    courseName,
    dayOfWeek,
    beginSection,
    endSection,
    beginTime: "08:00",
    endTime: "09:40",
    teachClassId: `A${dayOfWeek}${beginSection}`,
    placeName: "",
    cellWeekTeacherClassroomDetail: cells.map((text) => ({ color: null, text })),
    ...extra,
  };
}

test("课表：逐段拆开、同地点的段合并、停课跳过、周日挪到前一周", () => {
  const input = {
    code: "0",
    datas: {
      getMyScheduleDetail: {
        arrangedList: [
          lesson("图像处理", 5, 1, 2, ["11-12周,14-18周张三  南湖校区 教304 ", "10周,13周张三  南湖校区 线上 ", "16周张三  南湖校区 停课 "]),
          lesson("图像处理", 5, 1, 2, ["1-2周李四  南湖校区 教304 "]),
          lesson("微机原理课设", 7, 9, 12, ["10周王五  南湖校区 实验楼736-B "]),
          lesson("第一周周日", 7, 1, 2, ["1周王五  南湖校区 教101 "]),
        ],
        notArrangeList: [{ courseName: "形势与政策", credit: "0.5", weeksAndTeachers: "1-16周[理论]/某老师[主讲]" }],
        practiceList: [],
      },
    },
  };
  const parsed = parseNeuSchedule(input, { semester: "2026-2027-1", knownSemesters: ["2025-2026-2"], maxWeek: 26 });
  assert.equal(parsed.pageRecognized, true);
  assert.equal(parsed.weeks.length, 26);
  const friday = parsed.cells.find((cell) => cell.day === 5 && cell.bigSlot === 1)!;
  const room = friday.courses.find((course) => course.location === "教304")!;
  // 两条课合在一起，停课的第 16 周不算进来（16 周也出现在上一段里，仍然上课）。
  assert.deepEqual(room.weekList, [1, 2, 11, 12, 14, 15, 16, 17, 18]);
  assert.equal(room.teacher, "张三、李四");
  assert.equal(room.slotNote, "01-02节");
  assert.deepEqual(friday.courses.find((course) => course.location === "线上")!.weekList, [10, 13]);
  // 学校第 10 周的周日在那周周一之前，站内是第 9 周的周日；第 1 周的周日在开学前，丢掉。
  const sunday = parsed.cells.filter((cell) => cell.day === 7).flatMap((cell) => cell.courses);
  assert.deepEqual(sunday.map((course) => [course.name, course.weekList]), [["微机原理课设", [9]]]);
  assert.equal(parsed.cells.find((cell) => cell.day === 7)!.bigSlot, 5);
  assert.deepEqual(parsed.unscheduled, [{ name: "形势与政策", weeks: "1-16周", credits: 0.5 }]);
  assert.deepEqual(parsed.semesters.map((item) => [item.value, item.label, item.current]), [
    ["2026-2027-1", "2026-2027学年秋季学期", true],
    ["2025-2026-2", "2025-2026学年春季学期", false],
  ]);
  assert.equal(parseNeuSchedule({ code: "0", datas: {} }, { semester: "2026-2027-1" }).pageRecognized, false);
});

test("校历：学校周日起的教学周换成周一起，周数不变", () => {
  const weeks = parseNeuTermWeeks({
    code: "0",
    datas: {
      getTermWeeks: [
        { serialNumber: 2, startDate: "2026-09-06 00:00:00", endDate: "2026-09-12 23:59:59", name: "第2周" },
        { serialNumber: 1, startDate: "2026-08-30 00:00:00", endDate: "2026-09-05 23:59:59", name: "第1周" },
      ],
    },
  });
  assert.deepEqual(weeks.map((item) => item.week), [1, 2]);
  const calendar = buildNeuCalendar("2026-2027-1", weeks, {
    semesters: ["2025-2026-2"],
    periods: NEU_CAMPUS_PERIODS["01"].map((item) => ({ id: item.no, name: item.name, start: item.start, end: item.end })),
    now: new Date("2026-09-08T04:00:00Z"),
  })!;
  assert.equal(calendar.semesterStart, "2026-08-31");
  assert.equal(calendar.weeks[1].monday, "2026-09-07");
  assert.equal(calendar.semesterEnd, "2026-09-13");
  assert.equal(calendar.currentWeek, 2);
  assert.equal(calendar.periods?.[0].start, "08:30");
  assert.equal(buildNeuCalendar("2026-2027-1", [], { semesters: [] }), null);
});

test("作息：课表里各课的起止时间盖到校区默认作息上", () => {
  const defaults = NEU_CAMPUS_PERIODS["00"].map((item) => ({ id: item.no, name: item.name, start: item.start, end: item.end }));
  assert.equal(defaults.length, 12);
  const periods = neuPeriodsFromLessons([
    { beginSection: 1, endSection: 2, beginTime: "08:05", endTime: "09:45" },
    { beginSection: 9, endSection: 12, beginTime: "18:30", endTime: "bad" },
  ], defaults);
  assert.equal(periods[0].start, "08:05");
  assert.equal(periods[1].end, "09:45");
  assert.equal(periods[11].end, "22:00");
  assert.equal(defaults[0].start, "08:00", "默认作息不被改动");
});

test("学期：全校学期表和下拉里能看的学期", () => {
  const all = parseNeuSemesterList({
    code: "0",
    datas: { xnxqcx: { rows: [
      { DM: "2025-2026-1", SFSY: 1 }, { DM: "2025-2026-2", SFSY: 1 }, { DM: "2025-2026-3", SFSY: 1 },
      { DM: "2026-2027-1", SFSY: 1 }, { DM: "2026-2027-2", SFSY: 1 }, { DM: "2027-2028-1", SFSY: 1 },
      { DM: "2019-2020-1", SFSY: 0 }, { DM: "bad" },
    ] } },
  });
  assert.equal(all[0], "2027-2028-1");
  assert.ok(!all.includes("2019-2020-1"));
  // 2025 级：入学那年秋季起到当前学期的下一个，夏季小学期不列。
  assert.deepEqual(visibleNeuSemesters(all, "2026-2027-1", "20250001", new Date("2026-12-06")), ["2025-2026-1", "2025-2026-2", "2026-2027-1", "2026-2027-2"]);
  assert.equal(neuSemesterLabel("2025-2026-3"), "2025-2026学年夏季学期");
});

test("成绩：总评、学分绩点、课程性质，作废成绩不列", () => {
  const parsed = parseNeuGrades({
    code: "0",
    datas: { cxwdcj: { totalSize: 3, rows: [
      { XNXQDM: "2026-2027-1", KCH: "A1302000502", KCM: "电子感官", XSZCJ: "良", XF: 1, JD: "3.5", KCXZDM_DISPLAY: "选修", KSLXDM_DISPLAY: "考查", KCLBDM_DISPLAY: "通识选修课", SFJG: "1", SFYX: "1", CXCKDM_DISPLAY: "首次修读", XH: "20240000", WID: "x" },
      { XNXQDM: "2025-2026-2", KCH: "A1", KCM: "高等数学", XSZCJ: "58", XF: 5, JD: "0", KCXZDM_DISPLAY: "必修", SFJG: "0", SFYX: "1", CXCKDM_DISPLAY: "重修", WPJ: true },
      { XNXQDM: "2025-2026-2", KCM: "作废的", XSZCJ: "90", SFYX: "0" },
    ] } },
  });
  assert.equal(parsed.list.length, 2);
  assert.deepEqual(parsed.list[0], {
    semester: "2026-2027-1", courseCode: "A1302000502", courseName: "电子感官", score: "良", scoreNum: 85,
    credits: 1, gpa: 3.5, courseAttr: "选修", examType: "考查", courseNature: "通识选修课",
  });
  assert.equal(parsed.list[1].scoreNum, 58);
  assert.equal(parsed.list[1].remark, "重修 · 未通过 · 未评教");
  assert.deepEqual(parsed.semesters.map((item) => item.value), ["2026-2027-1", "2025-2026-2"]);
  assert.ok(!JSON.stringify(parsed).includes("20240000"), "学号不外传");
});

test("考试：已排的给日期时间、考场、座位，没排的标待安排", () => {
  const parsed = parseNeuExams({
    code: "0",
    datas: { queryMyExamArrangeMent: {
      stuInfo: { XH: "20240000" },
      arranged: [
        { XNXQDM: "2026-2027-1", KCM: "自动控制原理", KCH: "A1", KSRQ: "2027-01-06", KSSJ: "13:50", JSSJ: "15:50", KSSJMS: "2027年01月06日 13:50-15:50(星期三第2场)", JASMC: "冶金馆中心考场4", ZWH: 17, KSLXDM_DISPLAY: "期末考试", XH: "20240000", XM: "某某" },
        { XNXQDM: "2026-2027-1", KCM: "人工智能", KSRQ: "2027-01-01", KSSJ: "10:10", JSSJ: "12:00", JASMC: "大成教学馆" },
      ],
      notArranged: [{ KCM: "人工智能基础", KCH: "A2" }, { KCM: "人工智能" }],
    } },
  }, "2026-2027-1");
  assert.deepEqual(parsed.list.map((row) => [row.courseName, row.examTime ?? "", row.seat ?? ""]), [
    ["人工智能", "2027-01-01 10:10-12:00", ""],
    ["自动控制原理", "2027-01-06 13:50-15:50", "17"],
    ["人工智能基础", "", ""],
  ]);
  assert.equal(parsed.list[1].location, "冶金馆中心考场4");
  assert.equal(parsed.list[2].examName, "待安排");
  assert.ok(!JSON.stringify(parsed).includes("20240000"));
});

test("空教室：各大节空闲的教室拼成每间教室的占用，自习用不上的去掉", () => {
  const periods = NEU_CAMPUS_PERIODS["00"].map((item) => ({ id: item.no, name: item.name, start: item.start, end: item.end }));
  const room = (name: string, building: string, seats = 120, type = "04") => ({ JASMC: name, JXLDM_DISPLAY: building, SKZWS: seats, JASLXDM: type, XXXQDM: "00" });
  const result = mergeNeuFreeRooms([
    { slot: { from: 1, to: 2 }, rows: { datas: { cxkxjs: { rows: [
      room("大成201", "大成教学楼"),
      room("大成100大厅", "大成教学楼", 1, "28"),
      room("双馨形体", "00008", 30, "06"),
      room("体育场", "0013", 50, "09"),
      room("采矿馆中心考场(1、2列)", "采矿馆", 1, "70"),
    ] } } } },
    { slot: { from: 3, to: 4 }, rows: { datas: { cxkxjs: { rows: [room("大成201", "大成教学楼"), room("逸夫101", "逸夫楼", 60, "06")] } } } },
  ], periods);
  assert.deepEqual(result.slots, [
    { name: "1-2节", periods: "1-2", start: "08:00", end: "09:40" },
    { name: "3-4节", periods: "3-4", start: "10:00", end: "11:40" },
  ]);
  assert.deepEqual(result.rooms, [
    { name: "大成201", building: "大成教学楼", seats: 120, states: ["", ""] },
    { name: "逸夫101", building: "逸夫楼", seats: 60, states: ["class", ""] },
  ]);
});
