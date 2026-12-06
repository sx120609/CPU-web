import { SCHOOL_MODULE_KEYS } from "../catalog";
import type { SchoolPeriod, SchoolProfile } from "../registry";

function periods(times: Array<[string, string]>): SchoolPeriod[] {
  return times.map(([start, end], index) => ({ no: index + 1, name: `第${index + 1}节`, start, end }));
}

/** 下午和晚上两个校区一样，每节 45 分钟。 */
const AFTERNOON_EVENING: Array<[string, string]> = [
  ["14:00", "14:45"], ["14:55", "15:40"], ["16:00", "16:45"], ["16:55", "17:40"],
  ["18:30", "19:15"], ["19:25", "20:10"], ["20:20", "21:05"], ["21:15", "22:00"],
];

/**
 * 各校区作息（教务空闲教室按单节查出来的时间），键是教务的校区代码。
 * 南湖上午 8:00 开始，浑南 8:30 开始；课表按学生上课的校区取。
 */
export const NEU_CAMPUS_PERIODS: Readonly<Record<string, readonly SchoolPeriod[]>> = {
  "00": periods([["08:00", "08:45"], ["08:55", "09:40"], ["10:00", "10:45"], ["10:55", "11:40"], ...AFTERNOON_EVENING]),
  "01": periods([["08:30", "09:15"], ["09:25", "10:10"], ["10:30", "11:15"], ["11:25", "12:10"], ...AFTERNOON_EVENING]),
};

/** 认不出校区时用南湖。 */
export const NEU_DEFAULT_CAMPUS = "00";

/**
 * 东北大学。名称、品牌名、是否开放以 School 表为准（首次启动写入时默认不开放，平台管理员在后台打开）；
 * 这里是要写代码的部分：教务驱动（经 WebVPN）和统一认证。
 */
export const neuSchool: SchoolProfile = {
  id: "neu",
  name: "东北大学",
  shortName: "东大",
  brandName: "东大拾间",
  tagline: "",
  enabled: false,
  academicSystem: "wisedu-emap",
  ssoLogin: true,
  hosts: {
    sso: "pass.neu.edu.cn",
    vpn: "webvpn.neu.edu.cn",
    jwxt: "jwxt.neu.edu.cn",
  },
  defaultPeriods: NEU_CAMPUS_PERIODS[NEU_DEFAULT_CAMPUS],
  academicViews: ["schedule", "grades", "exams", "freeRooms"],
  academicPortals: { undergraduate: "https://webvpn.neu.edu.cn/http/62304135386136393339346365373340baf6bc2bc4cb43c8bc1d6f66c806db/jwapp/sys/homeapp/home/index.html" },
  clientApps: false,
  campuses: ["南湖校区", "浑南校区"],
  publicLinks: [
    { name: "教务处", icon: "document", url: "http://aao.neu.edu.cn" },
    { name: "学校官网", icon: "school", url: "https://www.neu.edu.cn" },
    { name: "图书馆", icon: "course", url: "http://www.lib.neu.edu.cn" },
  ],
  defaultModules: SCHOOL_MODULE_KEYS,
};
