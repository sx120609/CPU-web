import { SCHOOL_MODULE_KEYS } from "./catalog";
import { PHARMACY_WECHAT } from "../shared/pharmacyWechat";
import type { SchoolProfile } from "./registry";
import { cpuClassExamSchedules } from "./cpu/classExams";
import cpuCampusPlaces from "./cpu/campusPlaces.json";
import type { CampusPlaces } from "./campusPlacesTypes";

export const cpuSchool: SchoolProfile = {
  id: "cpu",
  name: "中国药科大学",
  shortName: "药大",
  brandName: "药大拾间",
  tagline: "CPU 校园互助服务",
  enabled: true,
  academicSystem: "qiangzhi-jsxsd",
  ssoLogin: true,
  hosts: {
    sso: "id.cpu.edu.cn",
    jwxt: "jsxsd.cpu.edu.cn",
    graduate: "ygl.cpu.edu.cn",
    ecert: "dzpzstu.cpu.edu.cn",
    portal: "i.cpu.edu.cn",
  },
  defaultPeriods: [
    { no: 1, name: "第1节", start: "08:00", end: "08:45" },
    { no: 2, name: "第2节", start: "08:55", end: "09:40" },
    { no: 3, name: "第3节", start: "09:55", end: "10:40" },
    { no: 4, name: "第4节", start: "10:50", end: "11:35" },
    { no: 5, name: "第5节", start: "13:30", end: "14:15" },
    { no: 6, name: "第6节", start: "14:25", end: "15:10" },
    { no: 7, name: "第7节", start: "15:25", end: "16:10" },
    { no: 8, name: "第8节", start: "16:20", end: "17:05" },
    { no: 9, name: "第9节", start: "18:30", end: "19:15" },
    { no: 10, name: "第10节", start: "19:25", end: "20:10" },
    { no: 11, name: "第11节", start: "20:20", end: "21:05" },
    { no: 12, name: "第12节", start: "21:15", end: "22:00" },
  ],
  // 教学楼错峰上下课（教务处 2026-12-31 预通知）。D、E 楼和其余节次不变，一律以电铃为准。
  buildingBells: [{
    fromSemester: "2026-2027-2",
    // 「B211」「教学楼A101」「江宁校区教学楼(C204)」「求知楼A101」；实训楼、宿舍这类别处的房号不算。
    rooms: "^(?:江宁(?:校区)?)?(?:教学楼)?\\(?(?:[A-C](?:楼|区|座|栋)?-?\\d{3}(?!\\d)|[A-C]楼|求知楼|求实楼|求真楼)",
    periods: [
      { no: 3, start: "10:00", end: "10:45" },
      { no: 4, start: "10:55", end: "11:40" },
    ],
    note: "教学楼A、B、C楼第3节10:00-10:45、第4节10:55-11:40，比D、E楼晚5分钟",
    source: "https://jwc.cpu.edu.cn/d0/e3/c851a250083/page.htm",
  }],
  // 药大教务的考试接口各学期都是空的，考试安排按教务处公布的期末考试日程和学生所在班级排出来（classExamSchedules）。
  academicViews: [
    "schedule", "grades", "midtermGrades", "levelExams", "exams", "transcript", "progress", "graduationAudit", "retake", "studentStatus",
    "pyfa", "selection", "freeRooms", "timetableSearch",
  ],
  classExamSchedules: cpuClassExamSchedules,
  campusPlaces: cpuCampusPlaces as CampusPlaces,
  academicPortals: {
    undergraduate: "https://jwxt.cpu.edu.cn/jsxsd/sso.jsp",
    graduate: "http://ygl.cpu.edu.cn/gmis5/oauthLogin/zgyk",
  },
  clientApps: true,
  campuses: ["江宁校区", "玄武门校区"],
  userGroup: { qq: "704825850", joinUrl: "https://qm.qq.com/q/oVRbeagLXq" },
  publicLinks: [
    { name: "图书馆", icon: "course", url: "http://lib.cpu.edu.cn" },
    { name: "馆藏检索", icon: "search", url: "http://opac.cpu.edu.cn" },
    { name: "融合门户", icon: "school", url: "https://i.cpu.edu.cn" },
    { name: "教务处", icon: "document", url: "http://jwc.cpu.edu.cn" },
    { name: "校园新闻", icon: "announcement", url: "http://news.cpu.edu.cn" },
    { name: "就业平台", icon: "work", url: "https://cpu.91job.org.cn/sub-station/home/10316" },
  ],
  featuredLinks: [
    PHARMACY_WECHAT,
    { name: "CPU Date", summary: "校园交友平台", icon: "user", tone: "#d13a5e", url: "https://cpudate.com", hiddenInStoreApps: true },
  ],
  defaultModules: SCHOOL_MODULE_KEYS,
};
