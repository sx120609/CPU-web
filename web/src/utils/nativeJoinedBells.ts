// 安卓、鸿蒙原生壳会把同一天相邻的两段同一门课并成一格，时间沿用其中一段自己的：第 1–2 节照全校作息、
// 第 3–4 节按教学楼错开时，整格会被写成 10:00 上课。这里照它们的合并规则（ScheduleStore.kt 的
// canMergeBlocks、NativeScheduleStore.ets 的 canMergeBlocks）先找出会并在一起的几段，给每段都写上
// 整格的起止时间，并出来就是对的。iOS 只合并时间相同的段，不需要。
import { courseWithBuildingBells, type BuildingBells } from "../../../server/src/shared/buildingBells";
import type { ScheduleCell, ScheduleCourse } from "@/views/schedule/types";

type Piece = { course: ScheduleCourse; start: number; end: number };
type Chain = { lead: ScheduleCourse; start: number; end: number; pieces: Piece[] };

const identityPart = (value?: string) => (value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, "")
  .replace(/[.,，。:：;；/\\()[\]{}【】_—–~～-]+/g, "");
const teacherIdentity = (value?: string) => identityPart(value)
  .replace(/(?:其他正高级|其他副高级|正高级|副高级|主任医师|副主任医师|高级实验师|副研究员|实验师|研究员|副教授|教授|讲师|助教|未评级)$/u, "");
function locationIdentity(value?: string) {
  const compact = identityPart(value);
  const match = compact.match(/[a-z]?\d{2,4}[a-z]?$/i);
  if (!match) return compact;
  const prefix = compact.slice(0, compact.length - match[0].length);
  return !prefix || !/[a-z0-9]$/i.test(prefix) ? match[0] : compact;
}
const compatible = (a: string, b: string) => !a || !b || a === b;
const sharesWeek = (a: ScheduleCourse, b: ScheduleCourse) => !a.weekList.length || !b.weekList.length
  || a.weekList.some((week) => b.weekList.includes(week));

function joins(chain: Chain, piece: Piece) {
  const { lead } = chain;
  const { course } = piece;
  // 自己填了时间的课、自定义课程只和自己的重复行合并，不在这里处理。
  if (lead.customId || course.customId) return false;
  if (lead.sourceKey && course.sourceKey && lead.sourceKey !== course.sourceKey) return false;
  return chain.start <= piece.end + 1 && piece.start <= chain.end + 1
    && identityPart(lead.name) === identityPart(course.name)
    && compatible(teacherIdentity(lead.teacher), teacherIdentity(course.teacher))
    && compatible(locationIdentity(lead.location), locationIdentity(course.location))
    && chain.pieces.some((item) => sharesWeek(item.course, course));
}

export function withJoinedBells(cells: ScheduleCell[], tables: readonly BuildingBells[] | undefined): ScheduleCell[] {
  if (!tables?.length) return cells;
  const replaced = new Map<ScheduleCourse, ScheduleCourse>();
  for (const day of new Set(cells.map((cell) => cell.day))) {
    const chains: Chain[] = [];
    for (const cell of cells.filter((item) => item.day === day)) {
      for (const course of cell.courses) {
        const start = course.startSlot ?? cell.bigSlot * 2 - 1;
        const piece = { course, start, end: Math.max(start, course.endSlot ?? cell.bigSlot * 2) };
        const chain = chains.find((item) => joins(item, piece));
        if (!chain) {
          chains.push({ lead: course, start: piece.start, end: piece.end, pieces: [piece] });
          continue;
        }
        chain.start = Math.min(chain.start, piece.start);
        chain.end = Math.max(chain.end, piece.end);
        chain.lead = { ...chain.lead, teacher: chain.lead.teacher ?? course.teacher, location: chain.lead.location ?? course.location };
        chain.pieces.push(piece);
      }
    }
    for (const chain of chains) {
      if (chain.pieces.length < 2 || !chain.pieces.some((piece) => piece.course.bells)) continue;
      const whole = courseWithBuildingBells(1, { ...chain.lead, startSlot: chain.start, endSlot: chain.end }, tables);
      // 有的周只上其中一段时没有一个时间对每周都成立，退回全校作息（差 5 分钟，不会差一节课）。
      const sameWeeks = chain.pieces.every((piece) => piece.course.weekList.join() === chain.pieces[0].course.weekList.join());
      for (const { course } of chain.pieces) {
        const { customStartTime: _start, customEndTime: _end, bells: _bells, ...plain } = course;
        replaced.set(course, sameWeeks && whole.bells
          ? { ...plain, customStartTime: whole.customStartTime, customEndTime: whole.customEndTime, bells: whole.bells }
          : plain);
      }
    }
  }
  return replaced.size
    ? cells.map((cell) => ({ ...cell, courses: cell.courses.map((course) => replaced.get(course) ?? course) }))
    : cells;
}
