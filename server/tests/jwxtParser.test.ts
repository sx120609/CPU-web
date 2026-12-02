import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeCalendarWeekDays,
  parseCalendar,
  parseExams,
  parseGradeBreakdown,
  parseGrades,
  parseModernMidtermGrades,
  parseProgress,
  parsePyfa,
  parseSchedule,
} from "../src/services/jwxtParser";

test("normalizeCalendarWeekDays fills a partial Sunday-first final week", () => {
  assert.deepEqual(
    normalizeCalendarWeekDays(["2026-07-12", "", "", "", "", "", ""]),
    [
      "2026-07-13",
      "2026-07-14",
      "2026-07-15",
      "2026-07-16",
      "2026-07-17",
      "2026-07-18",
      "2026-07-19",
    ],
  );
});

test("normalizeCalendarWeekDays fills a partial Sunday-first opening week", () => {
  assert.deepEqual(
    normalizeCalendarWeekDays(["", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06", "2026-03-07"]),
    [
      "2026-03-02",
      "2026-03-03",
      "2026-03-04",
      "2026-03-05",
      "2026-03-06",
      "2026-03-07",
      "2026-03-08",
    ],
  );
});

test("parseSchedule deduplicates repeated semester selector options", () => {
  const result = parseSchedule(`
    <select id="xnxq01id">
      <option value="2025-2026-2" selected>2025-2026-2</option>
      <option value="2024-2025-2">2024-2025-2</option>
      <option value="2025-2026-2">2025-2026-2</option>
    </select>
    <table class="qz-weeklyTable"><tr><td name="timeTd"></td></tr></table>
  `);

  assert.deepEqual(result.semesters.map((item) => item.value), ["2025-2026-2", "2024-2025-2"]);
  assert.equal(result.semesters.filter((item) => item.current).length, 1);
});

test("parseSchedule merges the same 2025-2026-2 course when JWXT repeats it with different week text", () => {
  const result = parseSchedule(`
    <html>
      <head><title>个人课表信息</title></head>
      <body>
        <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
        <table class="qz-weeklyTable">
          <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
          <tr>
            <td name="timeTd"><div class="index-title">第二大节</div></td>
            <td name="kbDataTd"></td><td name="kbDataTd"></td>
            <td name="kbDataTd">
              <ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张老师;时间:1-8周[3-4节];地点:实验楼(201)</span></p></li></ul>
              <ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张;时间:2、4、6、8周[3-4节];地点:201</span></p></li></ul>
            </td>
            <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
          </tr>
        </table>
      </body>
    </html>
  `);
  const courses = result.cells.find((cell) => cell.day === 3)?.courses ?? [];
  assert.equal(courses.length, 1);
  assert.deepEqual(courses[0].weekList, [1,2,3,4,5,6,7,8]);
  assert.equal(courses[0].startSlot, 3);
  assert.equal(courses[0].endSlot, 4);
});

test("parseSchedule collapses indistinguishable 2025-2026-2 rows even with different JWXT ids", () => {
  const result = parseSchedule(`
    <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
    <table class="qz-weeklyTable">
      <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
      <tr>
        <td name="timeTd"><div class="index-title">第二大节</div></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td>
        <td name="kbDataTd">
          <ul class="courselists"><li class="courselists-item" data-jxbid="section-a"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张老师;时间:1-8周[3-4节];地点:实验楼201</span></p></li></ul>
          <ul class="courselists"><li class="courselists-item" data-jxbid="section-b"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张老师;时间:1-8周[3-4节];地点:实验楼201</span></p></li></ul>
        </td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
      </tr>
    </table>
  `);
  const courses = result.cells.find((cell) => cell.day === 3)?.courses ?? [];
  assert.equal(courses.length, 1);
  assert.equal(courses[0].sourceKey, "jwxt:data-jxbid:section-a");
});

test("parseSchedule collapses repeated rows when explicit ids carry a subset week range", () => {
  const result = parseSchedule(`
    <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
    <table class="qz-weeklyTable">
      <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
      <tr>
        <td name="timeTd"><div class="index-title">第二大节</div></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td>
        <td name="kbDataTd">
          <ul class="courselists"><li class="courselists-item" data-jxbid="row-a"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张老师;时间:1-8周[3-4节];地点:实验楼201</span></p></li></ul>
          <ul class="courselists"><li class="courselists-item" data-jxbid="row-b"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张;时间:2、4、6、8周[3-4节];地点:201</span></p></li></ul>
        </td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
      </tr>
    </table>
  `);
  const courses = result.cells.find((cell) => cell.day === 3)?.courses ?? [];
  assert.equal(courses.length, 1);
  assert.deepEqual(courses[0].weekList, [1,2,3,4,5,6,7,8]);
});

test("parseSchedule merges a repeated 2025-2026-2 occurrence split across table cells", () => {
  const result = parseSchedule(`
    <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
    <table class="qz-weeklyTable">
      <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
      <tr>
        <td name="timeTd"><div class="index-title">第一大节</div></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td>
        <td name="kbDataTd"><ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张老师;时间:1-8周[3-4节];地点:实验楼(201)</span></p></li></ul></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
      </tr>
      <tr>
        <td name="timeTd"><div class="index-title">第二大节</div></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td>
        <td name="kbDataTd"><ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">实验课</div><p><span class="qz-hasCourse-abbrinfo">老师:张;时间:2、4、6、8周[3-4节];地点:201</span></p></li></ul></td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
      </tr>
    </table>
  `);
  const courses = result.cells.filter((cell) => cell.day === 3).flatMap((cell) => cell.courses);
  assert.equal(courses.length, 1);
  assert.deepEqual(courses[0].weekList, [1,2,3,4,5,6,7,8]);
  assert.equal(courses[0].startSlot, 3);
  assert.equal(courses[0].endSlot, 4);
});

test("parseSchedule keeps an explicitly listed week when JWXT parity text is contradictory", () => {
  const result = parseSchedule(`
    <html>
      <head><title>个人课表信息</title></head>
      <body>
        <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
        <table class="qz-weeklyTable">
          <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
          <tr>
            <td name="timeTd"><div class="index-title">第一大节</div></td>
            <td name="kbDataTd"></td><td name="kbDataTd"></td>
            <td name="kbDataTd"><ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">第十八周课程</div><p><span class="qz-hasCourse-abbrinfo">老师:张老师;时间:18单周[1-2节];地点:A101</span></p></li></ul></td>
            <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
          </tr>
        </table>
      </body>
    </html>
  `);
  const course = result.cells.find((cell) => cell.day === 3)?.courses[0];
  assert.deepEqual(course?.weekList, [18]);
});

test("parseSchedule preserves odd/even/all week markers in bracketed JWXT text", () => {
  const result = parseSchedule(`
    <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
    <table class="qz-weeklyTable">
      <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
      <tr>
        <td name="timeTd"><div class="index-title">第一大节</div></td>
        <td name="kbDataTd">
          <ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">单周课</div><p><span class="qz-hasCourse-abbrinfo">老师:甲;时间:1-8周[单][1-2节];地点:A101</span></p></li></ul>
          <ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">双周课</div><p><span class="qz-hasCourse-abbrinfo">老师:乙;时间:1-8周【双】【1-2节】;地点:A102</span></p></li></ul>
          <ul class="courselists"><li class="courselists-item"><div class="qz-hasCourse-title">单双课</div><p><span class="qz-hasCourse-abbrinfo">老师:丙;时间:1-8周单双[1-2节];地点:A103</span></p></li></ul>
        </td>
        <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
      </tr>
    </table>
  `);
  const courses = result.cells.find((cell) => cell.day === 1)?.courses ?? [];
  assert.deepEqual(courses.find((course) => course.name === "单周课")?.weekList, [1, 3, 5, 7]);
  assert.deepEqual(courses.find((course) => course.name === "双周课")?.weekList, [2, 4, 6, 8]);
  assert.deepEqual(courses.find((course) => course.name === "单双课")?.weekList, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("parseSchedule parses the modern qz weekly table and restores rowspan columns", () => {
  const course = (name: string, detail: string) => `
    <ul class="courselists">
      <li class="courselists-item">
        <div class="qz-hasCourse-title">${name}</div>
        <p><span class="qz-hasCourse-abbrinfo">${detail}</span></p>
      </li>
    </ul>
  `;

  const result = parseSchedule(`
    <html>
      <head><title>个人课表信息</title></head>
      <body>
        <select id="xnxq01id">
          <option value="2026-2027-1">2026-2027-1</option>
          <option value="2025-2026-2" selected>2025-2026-2</option>
        </select>
        <select id="zc">
          <option value="">(全部)</option>
          <option value="2" selected>第2周</option>
        </select>
        <table class="qz-weeklyTable">
          <tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th></tr>
          <tr>
            <td name="timeTd"><div class="index-title">第一大节</div></td>
            <td name="kbDataTd">${course("分析化学", "老师:张三讲师;时间:1-3周[1-2节];地点:教学楼A楼(A101)")}</td>
            <td name="kbDataTd" rowspan="2" colsize="2">${course("药理学实验", "老师:李四副教授;时间:1-6双周[1-4节];地点:()")}</td>
            <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
          </tr>
          <tr>
            <td name="timeTd"><div class="index-title">第二大节</div></td>
            <td name="kbDataTd"></td>
            <td name="kbDataTd">${course("生物化学", "老师:王五教授;时间:4周[3-4节];地点:教学楼B楼(B201)")}</td>
            <td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td><td name="kbDataTd"></td>
          </tr>
        </table>
      </body>
    </html>
  `);

  assert.equal(result.title, "个人课表信息");
  assert.equal(result.pageRecognized, true);
  assert.equal(result.currentSemester, "2025-2026-2");
  assert.equal(result.currentWeek, "2");
  assert.equal(result.cells.length, 3);

  const monday = result.cells.find((cell) => cell.day === 1 && cell.bigSlot === 1);
  assert.deepEqual(monday?.courses[0], {
    name: "分析化学",
    teacher: "张三",
    weeks: "1-3周",
    weekList: [1, 2, 3],
    location: "A101",
    slotNote: "01-02节",
    startSlot: 1,
    endSlot: 2,
  });

  const rowspanCourse = result.cells.find((cell) => cell.day === 2 && cell.bigSlot === 1);
  assert.deepEqual(rowspanCourse?.courses[0], {
    name: "药理学实验",
    teacher: "李四",
    weeks: "1-6双周",
    weekList: [2, 4, 6],
    location: undefined,
    slotNote: "01-04节",
    startSlot: 1,
    endSlot: 4,
  });

  const afterRowspan = result.cells.find((cell) => cell.day === 3 && cell.bigSlot === 2);
  assert.equal(afterRowspan?.courses[0].name, "生物化学");
  assert.equal(afterRowspan?.courses[0].teacher, "王五");
  assert.equal(afterRowspan?.courses[0].location, "B201");
});

test("parseSchedule distinguishes an authenticated empty timetable from an unrelated shell page", () => {
  const freshman = parseSchedule(`
    <html>
      <head><title>个人课表信息</title></head>
      <body>
        <table class="qz-weeklyTable">
          <tr><td name="timeTd"><div class="index-title">第一大节</div></td></tr>
        </table>
      </body>
    </html>
  `);
  const expiredShell = parseSchedule(`
    <html><head><title>首页</title></head><body><div id="app"></div></body></html>
  `);

  assert.equal(freshman.pageRecognized, true);
  assert.deepEqual(freshman.cells, []);
  assert.equal(expiredShell.pageRecognized, false);
  assert.deepEqual(expiredShell.cells, []);
});

test("parseGrades maps the modern paged JSON response", () => {
  const result = parseGrades(JSON.stringify({
    code: 0,
    count: 1,
    data: [{
      xnxqid: "2025-2026-2",
      kch: "C1001",
      kc_mc: "药理学",
      zcj: 88,
      zcjstr: "88",
      xf: 3,
      zxs: 48,
      jd: 3.8,
      kcsx: "必修",
      ksxz: "正常考试",
    }],
  }));

  assert.deepEqual(result.semesters.map((item) => item.value), ["2025-2026-2"]);
  assert.deepEqual(result.list[0], {
    semester: "2025-2026-2",
    courseCode: "C1001",
    courseName: "药理学",
    score: "88",
    scoreNum: 88,
    credits: 3,
    hours: 48,
    gpa: 3.8,
    courseAttr: "必修",
    examType: "正常考试",
    remark: undefined,
  });
});

test("parseGradeBreakdown reads the structured payload embedded by modern JWXT", () => {
  const result = parseGradeBreakdown(`
    <script>
      layui.use(['table'], function () {
        let arr = [{"cjxm1":82,"zcj":"84","cjxm3":93,"cjxm2":74,"cjxm3bl":"30%","cjxm2bl":"20%","cjxm1bl":"50%"}];
        window.initQzTable({ data: arr });
      });
    </script>
  `);

  assert.deepEqual(result, {
    usual: "93",
    midterm: "74",
    final: "82",
    usualWeight: "30%",
    midtermWeight: "20%",
    finalWeight: "50%",
  });
  assert.equal(parseGradeBreakdown("<script>window.qzAlert('warning', '数据有误！')</script>"), null);
});

test("parseExams maps the modern paged JSON response", () => {
  const result = parseExams(JSON.stringify({
    code: 0,
    count: 1,
    data: [{
      xnxqid: "2025-2026-2",
      kch: "C1001",
      kskcmc: "药理学",
      kssj: "2026-06-20 09:00-11:00",
      js_mc: "教学楼A101",
      zwh: "18",
      ksccmc: "第一场",
    }],
  }));

  assert.equal(result.list[0].courseName, "药理学");
  assert.equal(result.list[0].location, "教学楼A101");
  assert.equal(result.list[0].seat, "18");
});

test("parseCalendar accepts the modern 第N周 row label", () => {
  const result = parseCalendar(`
    <select id="xnxq01id"><option value="2025-2026-2" selected>2025-2026-2</option></select>
    <table><tr><th>周次</th><th>星期一</th><th>星期二</th><th>星期三</th><th>星期四</th><th>星期五</th><th>星期六</th><th>星期日</th><th>备注</th></tr>
      <tr><td>第1周</td><td>02</td><td>03</td><td>04</td><td>05</td><td>06</td><td>03月07日</td><td>03月08日</td><td>开学</td></tr>
    </table>
  `);
  assert.equal(result.weeks[0].week, 1);
  assert.equal(result.weeks[0].monday, "2026-03-02");
  assert.equal(result.weeks[0].sunday, "2026-03-08");
});

test("parseCalendar merges semester selectors from legacy compatibility forms", () => {
  const result = parseCalendar(`
    <select id="xnxqid"><option value="2025-2026-2" selected>2025-2026-2</option></select>
    <select id="xnxq01id"><option value="2025-2026-2">2025-2026-2</option><option value="2024-2025-2">2024-2025-2</option></select>
    <select id="xqdm"><option value="2024-2025-2">2024-2025-2</option></select>
  `);

  assert.deepEqual(result.semesters.map((item) => item.value), ["2025-2026-2", "2024-2025-2"]);
  assert.equal(result.semesters.find((item) => item.current)?.value, "2025-2026-2");
});

test("parseProgress maps the modern card-and-div layout", () => {
  const result = parseProgress(`
    <div class="mod-total-area"><div class="total-list">
      <div class="list-header-tr"><div class="header-th"><span class="header-th-cell">课程性质</span></div></div>
      <div class="list-tr"><div class="list-td"><span class="list-td-cell">专业选修课</span></div><div class="list-td"><span class="list-td-cell">10</span></div><div class="list-td"><span class="list-td-cell">6</span></div><div class="list-td"><span class="list-td-cell">4</span></div></div>
    </div></div>
    <div class="mod-item-detail"><div class="sub-table">
      <div class="sub-table-header-tr">${["学年学期", "课程编号", "课程名称", "学分", "课程属性", "课程性质", "修读情况", "总成绩", "备注"].map((header) => `<div class="header-th"><span class="header-th-cell">${header}</span></div>`).join("")}</div>
      <div class="list-tr">${["2025-2026-2", "C1001", "药理学", "3", "必修", "专业基础课", "已修读", "88", "通过"].map((cell) => `<div class="list-td"><span class="list-td-cell">${cell}</span></div>`).join("")}</div>
      <div class="list-tr">${["2026-2027-1", "C1002", "药物分析", "2", "必修", "专业核心课", "修读中", "", ""].map((cell) => `<div class="list-td"><span class="list-td-cell">${cell}</span></div>`).join("")}</div>
    </div></div>
  `);

  assert.equal(result.summary[0].requiredOpt, 10);
  assert.equal(result.completed[0].courseName, "药理学");
  assert.equal(result.completed[0].passed, true);
  assert.equal(result.uncompleted[0].courseName, "药物分析");
});

test("parsePyfa maps the modern paged JSON response", () => {
  const result = parsePyfa(JSON.stringify({
    code: 0,
    count: 1,
    data: [{
      rownum_: 1,
      kkxq: "2026-2027-1",
      kch: "C1002",
      kc_mc: "药物分析",
      yx_mc: "药学院",
      xf: 2,
      zxs: 32,
      khlb_mc: "考试",
      kclb_mc: "必修",
      sfks: "是",
    }],
  }));
  assert.equal(result.list[0].courseName, "药物分析");
  assert.deepEqual(result.bySemester, [{ semester: "2026-2027-1", courses: 1, credits: 2 }]);
});

test("schedule scope distinguishes selected all-weeks rules from weekly and unknown responses", () => {
  const table = '<table class="qz-weeklyTable"><tr><td name="timeTd"></td></tr></table>';
  const options = '<option value="">(全部)</option><option value="3" selected>第3周</option>';
  assert.equal(parseSchedule(`<select id="zc">${options}</select>${table}`).scope, "week");
  const all = options.replace('value=""', 'value="" selected').replace('value="3" selected', 'value="3"');
  assert.equal(parseSchedule(`<select id="zc">${all}</select>${table}`).scope, "semester");
  assert.equal(parseSchedule(`<select id="zc">${options.replace(' selected', '')}</select>${table}`).scope, "semester");
  assert.equal(parseSchedule(table).scope, "unknown");
  assert.equal(parseSchedule(`<select id="zc"><option value="" selected>请选择</option></select>${table}`).scope, "unknown");
});

test("parseModernMidtermGrades keeps every course and reads qzcj only where it was recorded", () => {
  const result = parseModernMidtermGrades(JSON.stringify({
    code: 0,
    count: 3,
    data: [
      { xnxq01id: "2026-2027-1", kch: "1112010039", kcmc: "人体解剖生理学", kkdw: "基础医学与临床药学学院", jsxm: "周老师", xf: 3, zxs: 51, kclb: "必修", kcxz: "专业基础课", khfs: "考试", qzcj: 88, cj0703id: "A" },
      { xnxq01id: "2026-2027-1", kch: "1112010040", kcmc: "无机化学", xf: 1.5, kclb: "必修", kcxz: "专业基础课", khfs: "考试", cj0703id: "B" },
      { xnxq01id: "2025-2026-2", kch: "1112010041", kcmc: "高等数学", xf: 4, kclb: "必修", qzcj: "72.5", cj0703id: "C" },
    ],
  }));

  assert.equal(result.kind, "midterm-list");
  assert.deepEqual(result.semesters.map((s) => s.value), ["2026-2027-1", "2025-2026-2"]);
  assert.equal(result.list.length, 3);
  assert.deepEqual(result.list[0], {
    semester: "2026-2027-1",
    courseCode: "1112010039",
    courseName: "人体解剖生理学",
    score: "",
    scoreNum: null,
    midterm: "88",
    credits: 3,
    hours: 51,
    courseAttr: "必修",
    courseNature: "专业基础课",
    assessment: "考试",
    teacher: "周老师",
    department: "基础医学与临床药学学院",
  });
  assert.equal(result.list[1]?.midterm, undefined);
  assert.equal(result.list[2]?.midterm, "72.5");
  assert.throws(() => parseModernMidtermGrades("<html>未登录</html>"));
});
