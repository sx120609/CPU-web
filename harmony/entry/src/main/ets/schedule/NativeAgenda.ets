import { NativeAgendaItem, NativeScheduleStore } from './NativeScheduleStore';

// 日程 in the HarmonyOS app: the items come from the site's bridge `CPUTimeNativeAgenda`
// (web/src/utils/nativeAgendaBridge.ts), the same records as the Web page and 药大拾间 NEXT.
// The rules below follow server/src/shared/agenda.ts. They are added, edited and ticked off in the
// timetable itself (NativeAgendaEditor.ets); every change goes through the page.

export interface NativeAgendaOccurrence {
  item: NativeAgendaItem;
  date: string;
  done: boolean;
}

export interface NativeAgendaReminder {
  id: string;
  date: string;
  at: number;
  title: string;
  text: string;
}

interface AgendaToggleRequest {
  action: string;
  id: string;
  date: string;
  done: boolean;
}

/** What a sentence such as 「周五 14:00 组会 @药学楼」 says, read by the page (`parseAgendaText`). */
export interface NativeAgendaDraft {
  title: string;
  date: string;
  start: string;
  end: string;
  location: string;
  remind: number;
  repeat: string;
}

interface AgendaSaveRequest {
  action: string;
  data: NativeAgendaItem;
}

interface AgendaRemoveRequest {
  action: string;
  id: string;
}

interface AgendaRelayRequest {
  action: string;
  on: boolean;
}

interface AgendaParseRequest {
  action: string;
  text: string;
}

interface AgendaExtractRequest {
  action: string;
  image?: string;
  text?: string;
}

/** One item 拾间AI read from a screenshot or a pasted notice (截图识别), to prefill a new one. */
export interface NativeAgendaExtracted {
  title: string;
  date: string;
  start: string;
  end: string;
  location: string;
  note: string;
  remind: number;
  repeat: string;
}

export interface AgendaReply {
  authenticated?: boolean;
  missing?: boolean;
  account?: string;
  items?: NativeAgendaItem[];
  relay?: boolean;
  saved?: NativeAgendaItem | null;
  error?: string;
  parsed?: NativeAgendaDraft;
  /** 截图识别: why nothing was read. */
  message?: string;
}

/**
 * The bridge's answer to `extract`: the items read, made safe for the editor, or why there are none.
 * A site without `extract` answers with the agenda list (it carries `authenticated`), which is never
 * taken for items read from the picture.
 */
export function agendaExtracted(reply: AgendaReply | undefined): NativeAgendaExtracted[] | string {
  if (!reply) return '拾间AI 没来得及回复，稍后再试';
  if (reply.missing) return '网页还没准备好，稍后再试';
  if (typeof reply.authenticated === 'boolean') return reply.authenticated ? '截图识别还没上线，稍后再试' : '登录后才能识别截图';
  const raw = (reply.items ?? []) as Object[] as NativeAgendaExtracted[];
  const text = (value: string): string => typeof value === 'string' ? value : '';
  const items: NativeAgendaExtracted[] = [];
  raw.forEach((entry: NativeAgendaExtracted) => {
    const title = entry ? text(entry.title).trim() : '';
    if (!title) return;
    const date = agendaDayNumber(text(entry.date)) >= 0 ? entry.date : '';
    const start = date && agendaMinutes(text(entry.start)) >= 0 ? entry.start : '';
    const end = start && agendaMinutes(text(entry.end)) > agendaMinutes(start) ? entry.end : '';
    items.push({
      title: title.substring(0, 60), date: date, start: start, end: end,
      location: text(entry.location).substring(0, 40), note: text(entry.note).substring(0, 1000),
      remind: date && typeof entry.remind === 'number' ? entry.remind : -1,
      repeat: date ? (text(entry.repeat) || 'none') : 'none',
    });
  });
  return items.length ? items : (reply.message || '没有在里面找到时间和要做的事');
}

const DAY_MS = 86400000;
const AGENDA_UNREACHABLE = '没能保存，请检查网络后再试';
const CHINA_OFFSET_MS = 8 * 3600000;

/** Days since 1970-01-01 for a valid YYYY-MM-DD, otherwise -1. */
export function agendaDayNumber(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!match) return -1;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const time = Date.UTC(year, month - 1, day);
  const back = new Date(time);
  if (back.getUTCFullYear() !== year || back.getUTCMonth() !== month - 1 || back.getUTCDate() !== day) return -1;
  return Math.round(time / DAY_MS);
}

export function agendaDateOf(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().substring(0, 10);
}

/** 1 = Monday … 7 = Sunday; 0 for an invalid date. */
export function agendaWeekday(date: string): number {
  const day = agendaDayNumber(date);
  if (day < 0) return 0;
  const sunday0 = new Date(day * DAY_MS).getUTCDay();
  return sunday0 === 0 ? 7 : sunday0;
}

/** "08:05" → 485; -1 when it is not a time of day. */
export function agendaMinutes(value: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(value ?? '');
  if (!match) return -1;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : -1;
}

export function agendaOccursOn(item: NativeAgendaItem, date: string): boolean {
  const first = agendaDayNumber(item.date);
  const day = agendaDayNumber(date);
  if (first < 0 || day < 0 || day < first) return false;
  const until = agendaDayNumber(item.until);
  if (until >= 0 && day > until) return false;
  if (item.repeat === 'daily') return true;
  if (item.repeat === 'weekdays') return agendaWeekday(date) <= 5;
  if (item.repeat === 'weekly') return agendaWeekday(date) === agendaWeekday(item.date);
  if (item.repeat === 'monthly') return date.substring(8) === item.date.substring(8);
  return day === first;
}

export function agendaDoneOn(item: NativeAgendaItem, date: string): boolean {
  return item.repeat === 'none' || !item.repeat ? item.done : item.doneDates.includes(date);
}

/** Everything on a day: all-day items first, then by start time, then in the order they were added. */
export function agendaOn(items: NativeAgendaItem[], date: string): NativeAgendaOccurrence[] {
  if (agendaDayNumber(date) < 0) return [];
  return items.filter((item: NativeAgendaItem) => agendaOccursOn(item, date))
    .sort((a: NativeAgendaItem, b: NativeAgendaItem) => (a.start ? 1 : 0) - (b.start ? 1 : 0)
      || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) || a.createdAt - b.createdAt)
    .map((item: NativeAgendaItem): NativeAgendaOccurrence => ({ item, date, done: agendaDoneOn(item, date) }));
}

/** A day with all-day items or to-dos still open: a dot in the week header. */
export function agendaHeaderDot(items: NativeAgendaItem[], date: string): boolean {
  return agendaOn(items, date).some((entry: NativeAgendaOccurrence) => !entry.item.start && !entry.done);
}

/** All-day items a week column shows before the rest fold into "+N". */
export const AGENDA_ALL_DAY_VISIBLE: number = 2;
export const AGENDA_ALL_DAY_CHIP: number = 28;
export const AGENDA_ALL_DAY_MORE: number = 16;
export const AGENDA_ALL_DAY_GAP: number = 3;

/** A day's all-day items and to-dos without a time, open ones first. */
export function agendaAllDay(items: NativeAgendaItem[], date: string): NativeAgendaOccurrence[] {
  const entries = agendaOn(items, date).filter((entry: NativeAgendaOccurrence) => !entry.item.start);
  return entries.filter((entry: NativeAgendaOccurrence) => !entry.done)
    .concat(entries.filter((entry: NativeAgendaOccurrence) => entry.done));
}

/** How many of `count` items a column draws as chips: all of up to three, else two and "+N". */
export function agendaAllDayShown(count: number): number {
  return count <= AGENDA_ALL_DAY_VISIBLE + 1 ? count : AGENDA_ALL_DAY_VISIBLE;
}

/** The height of a week's 全天 row under the date headers, as tall as its fullest day; 0 when none has one. */
export function agendaAllDayHeight(items: NativeAgendaItem[], dates: string[]): number {
  let tallest = 0;
  dates.forEach((date: string) => {
    const count = agendaAllDay(items, date).length;
    const shown = agendaAllDayShown(count);
    let height = shown * AGENDA_ALL_DAY_CHIP + Math.max(0, shown - 1) * AGENDA_ALL_DAY_GAP;
    if (count > shown) height += AGENDA_ALL_DAY_GAP + AGENDA_ALL_DAY_MORE;
    tallest = Math.max(tallest, height);
  });
  return tallest > 0 ? tallest + 2 * AGENDA_ALL_DAY_GAP : 0;
}

/**
 * Where a clock time falls down a grid of `rowHeight` periods `gap` apart: inside a period in
 * proportion, across a break in proportion, clamped before the first and after the last period.
 */
export function agendaGridOffset(minutes: number, starts: string[], ends: string[], rowHeight: number, gap: number): number {
  const step = rowHeight + gap;
  let previousEnd = -1;
  for (let index = 0; index < starts.length; index++) {
    const start = agendaMinutes(starts[index]);
    const end = agendaMinutes(ends[index]);
    if (start < 0 || end < 0) return 0;
    if (minutes < start) {
      if (index === 0) return 0;
      const breakStart = previousEnd >= 0 ? previousEnd : start;
      const length = Math.max(1, start - breakStart);
      return index * step - gap + gap * Math.min(length, Math.max(0, minutes - breakStart)) / length;
    }
    if (minutes <= end) return index * step + rowHeight * (minutes - start) / Math.max(1, end - start);
    previousEnd = end;
  }
  return Math.max(0, starts.length * step - gap);
}

/**
 * A timed item's place in a week column, in vp down the column's periods (NapTable's placement,
 * iOS `NativeAgendaChip`). An item that starts during a class (`beside`) gets no card of its own: it
 * counts on that class's card (`course`, an index into the column's class ranges), so the class's
 * name stays readable. Items in free time that cover each other too much share one cell
 * (`entries`, earliest first); `entry` is the one the cell shows on its face.
 */
export interface NativeAgendaChip {
  entry: NativeAgendaOccurrence;
  entries: NativeAgendaOccurrence[];
  y: number;
  height: number;
  beside: boolean;
  // The index in `courses` of the class a `beside` item belongs to, -1 otherwise.
  course: number;
}

interface AgendaSpan {
  top: number;
  bottom: number;
}

/**
 * The timed items of a day for a week column. `courses` are the [first, last] periods of its classes.
 * An item whose start falls on a class (one before the first period is pinned onto period 1) belongs
 * to that class. Any other gets a card whose top is its time, at least a period tall (its length when
 * it has an end), stopped at the next class and the foot of the column. Squeezed under min(half a
 * period, 22), or past the last period, the card is lifted instead, never over the class above it.
 * One that still cannot get that much (a short break) counts with the nearer class. A finished item
 * leaves the grid; the day list and the month keep it, struck through, so the tick can be undone there.
 */
export function agendaChips(items: NativeAgendaItem[], date: string, starts: string[], ends: string[],
  rowHeight: number, gap: number, courses: number[][]): NativeAgendaChip[] {
  const step = rowHeight + gap;
  const height = Math.max(0, starts.length * step - gap);
  if (rowHeight <= 0 || height <= 0) return [];
  const obstacles: AgendaSpan[] = courses.map((range: number[]): AgendaSpan => {
    const top = (range[0] - 1) * step;
    return { top, bottom: Math.max(top, range[1] * step - gap) };
  });
  const minimum = Math.min(rowHeight / 2, 22);
  const placed: NativeAgendaChip[] = [];
  agendaOn(items, date).forEach((entry: NativeAgendaOccurrence) => {
    const start = agendaMinutes(entry.item.start);
    if (entry.done || start < 0) return;
    const offset = agendaGridOffset(start, starts, ends, rowHeight, gap);
    const y = Math.min(Math.max(0, offset), height);
    const endValue = agendaMinutes(entry.item.end);
    const length = endValue > start ? Math.max(0, agendaGridOffset(endValue, starts, ends, rowHeight, gap) - offset) : 0;
    const inside = obstacles.findIndex((span: AgendaSpan) => span.top <= y && y <= span.bottom);
    if (inside >= 0) {
      placed.push({ entry, entries: [entry], y, height: length, beside: true, course: inside });
      return;
    }
    let top = y;
    const desired = Math.max(length, rowHeight);
    const above = obstacles.filter((span: AgendaSpan) => span.bottom <= top)
      .reduce((value: number, span: AgendaSpan) => Math.max(value, span.bottom), 0);
    if (top + desired > height) top = Math.max(above, height - desired);
    const below = obstacles.filter((span: AgendaSpan) => span.top > top)
      .reduce((value: number, span: AgendaSpan) => Math.min(value, span.top), height);
    const bottom = Math.min(top + desired, below, height);
    if (bottom - top < minimum) top = Math.max(above, bottom - minimum);
    if (bottom - top < minimum) {
      // A break too short to hold a card that can be tapped: it goes with the nearer class.
      let before = -1;
      let after = -1;
      obstacles.forEach((span: AgendaSpan, index: number) => {
        if (span.bottom <= y && (before < 0 || span.bottom > obstacles[before].bottom)) before = index;
        if (span.top > y && (after < 0 || span.top < obstacles[after].top)) after = index;
      });
      const nearer = before >= 0 && after >= 0
        ? (y - obstacles[before].bottom <= obstacles[after].top - y ? before : after) : before >= 0 ? before : after;
      if (nearer >= 0) {
        placed.push({ entry, entries: [entry], y, height: 0, beside: true, course: nearer });
        return;
      }
    }
    placed.push({ entry, entries: [entry], y: top, height: bottom - top, beside: false, course: -1 });
  });
  return placed.filter((chip: NativeAgendaChip) => chip.beside)
    .concat(agendaClusters(placed.filter((chip: NativeAgendaChip) => !chip.beside)));
}

/** The items each class carries, by its index in `courses`, in the order they start. */
export function agendaAttached(chips: NativeAgendaChip[], course: number): NativeAgendaOccurrence[] {
  const result: NativeAgendaOccurrence[] = [];
  chips.forEach((chip: NativeAgendaChip) => {
    if (chip.beside && chip.course === course) chip.entries.forEach((entry: NativeAgendaOccurrence) => result.push(entry));
  });
  return result;
}

/**
 * NapTable's cells for items in free time: in order down the column (then by time, then id), an item
 * joins the cell above when they overlap by more than min(8, a fifth of either); the cell then spans
 * both. A slight overlap keeps two cells, the later one covering the earlier one's bottom edge.
 */
export function agendaClusters(chips: NativeAgendaChip[]): NativeAgendaChip[] {
  const ordered = chips.slice().sort((a: NativeAgendaChip, b: NativeAgendaChip) => a.y - b.y
    || (a.entry.item.start < b.entry.item.start ? -1 : a.entry.item.start > b.entry.item.start ? 1 : 0)
    || (a.entry.item.id < b.entry.item.id ? -1 : a.entry.item.id > b.entry.item.id ? 1 : 0));
  const cells: NativeAgendaChip[] = [];
  let group: NativeAgendaOccurrence[] = [];
  let top = 0;
  let bottom = 0;
  const flush = () => {
    if (group.length) cells.push({ entry: group[0], entries: group, y: top, height: bottom - top, beside: false, course: -1 });
  };
  ordered.forEach((chip: NativeAgendaChip) => {
    const overlap = Math.min(bottom, chip.y + chip.height) - Math.max(top, chip.y);
    const allowance = Math.min(8, (bottom - top) / 5, chip.height / 5);
    if (group.length && overlap > allowance) {
      group = group.concat([chip.entry]);
      top = Math.min(top, chip.y);
      bottom = Math.max(bottom, chip.y + chip.height);
    } else {
      flush();
      group = [chip.entry];
      top = chip.y;
      bottom = chip.y + chip.height;
    }
  });
  flush();
  return cells;
}

/**
 * The time on a week cell: 「课前 」 or 「课后 」 when it falls outside the periods, then the start,
 * then 「 截止」 for a to-do (NapTable's caption).
 */
export function agendaChipCaption(entry: NativeAgendaOccurrence, starts: string[], ends: string[]): string {
  const minute = agendaMinutes(entry.item.start);
  const first = starts.length ? agendaMinutes(starts[0]) : 0;
  const last = ends.length ? agendaMinutes(ends[ends.length - 1]) : 1440;
  const edge = minute >= 0 && first >= 0 && minute < first ? '课前 ' : minute >= 0 && last >= 0 && minute > last ? '课后 ' : '';
  return edge + entry.item.start + (entry.item.kind === 'todo' ? ' 截止' : '');
}

function chinaParts(epoch: number): string[] {
  const shifted = epoch + CHINA_OFFSET_MS;
  const day = Math.floor(shifted / DAY_MS);
  return [agendaDateOf(day), String(Math.floor((shifted - day * DAY_MS) / 60000))];
}

/** The reminders due in (from, until], earliest first; an occurrence already ticked off is skipped. */
export function agendaReminders(items: NativeAgendaItem[], from: number, until: number, limit: number): NativeAgendaReminder[] {
  const result: NativeAgendaReminder[] = [];
  const today = agendaDayNumber(chinaParts(from)[0]);
  const lastDay = agendaDayNumber(chinaParts(until + 7 * DAY_MS)[0]);
  items.forEach((item: NativeAgendaItem) => {
    if (item.remind < 0 || !item.date) return;
    const first = agendaDayNumber(item.date);
    if (first < 0) return;
    for (let day = Math.max(first, today - 1); day <= lastDay; day++) {
      const date = agendaDateOf(day);
      if (agendaOccursOn(item, date) && !agendaDoneOn(item, date)) {
        const start = agendaMinutes(item.start);
        const minutes = start >= 0 ? start - item.remind : 8 * 60 - (item.remind >= 1440 ? 1440 : 0);
        const at = day * DAY_MS + minutes * 60000 - CHINA_OFFSET_MS;
        if (at > from && at <= until) {
          const when: string[] = [];
          if (day !== today) when.push(day === today + 1 ? '明天' : `${Number(date.substring(5, 7))}月${Number(date.substring(8))}日`);
          if (item.start) when.push(item.end ? `${item.start}–${item.end}` : item.start);
          if (item.location) when.push(item.location);
          result.push({ id: item.id, date, at, title: `日程提醒 · ${item.title}`.substring(0, 60), text: when.join(' · ') });
        }
        // An exam from 教务 is reminded again 30 minutes before it starts (iOS NativeAgendaRules.reminders).
        const soon = day * DAY_MS + (start - 30) * 60000 - CHINA_OFFSET_MS;
        if (item.id.startsWith('exam:') && start >= 0 && soon > from && soon <= until) {
          result.push({ id: item.id, date, at: soon, title: `考试提醒 · ${item.title.replace(/^考试 · /, '')}`.substring(0, 60),
            text: ['30 分钟后开考', item.location].filter((part: string) => !!part).join(' · ') });
        }
      }
      if (!item.repeat || item.repeat === 'none') break;
    }
  });
  return result.sort((a: NativeAgendaReminder, b: NativeAgendaReminder) => a.at - b.at).slice(0, limit);
}

/** A bridge item made safe to draw; null when it lacks an id or title. */
export function agendaSanitize(raw: NativeAgendaItem): NativeAgendaItem | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id || typeof raw.title !== 'string' || !raw.title) return null;
  const text = (value: string): string => typeof value === 'string' ? value : '';
  return {
    id: raw.id,
    kind: raw.kind === 'todo' ? 'todo' : 'event',
    title: raw.title,
    date: agendaDayNumber(text(raw.date)) >= 0 ? raw.date : '',
    start: agendaMinutes(text(raw.start)) >= 0 ? raw.start : '',
    end: agendaMinutes(text(raw.end)) >= 0 ? raw.end : '',
    location: text(raw.location),
    note: text(raw.note),
    remind: typeof raw.remind === 'number' ? raw.remind : -1,
    repeat: text(raw.repeat) || 'none',
    until: agendaDayNumber(text(raw.until)) >= 0 ? raw.until : '',
    done: raw.done === true,
    doneDates: Array.isArray(raw.doneDates) ? raw.doneDates.filter((day: string) => agendaDayNumber(day) >= 0) : [],
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
  };
}

/**
 * Reads 日程 through the page and keeps them on the timetable store. Requests run in the Web
 * session (`requester`), the reply comes back through `accept` with the same id.
 */
export class NativeAgendaModel {
  private store: NativeScheduleStore;
  private requester?: (id: string, payload: string) => void;
  private persist?: (raw: string) => void;
  private remind?: (items: NativeAgendaItem[]) => void;
  private pending: Set<string> = new Set<string>();
  // Requests whose caller waits for the answer (saving, deleting, reading a sentence).
  private callbacks: Map<string, (reply: AgendaReply | undefined) => void> = new Map<string, (reply: AgendaReply | undefined) => void>();
  // Sentences are read without an account; their answers never touch the list.
  private parsing: Set<string> = new Set<string>();
  private sequence: number = 0;
  private lastLoaded: number = 0;
  /** The site answered for a signed-in account. */
  available: boolean = false;

  constructor(store: NativeScheduleStore) {
    this.store = store;
  }

  attach(requester: (id: string, payload: string) => void, persist: (raw: string) => void,
    remind: (items: NativeAgendaItem[]) => void): void {
    this.requester = requester;
    this.persist = persist;
    this.remind = remind;
  }

  /** The copy saved last time, shown before the page answers. */
  restore(raw: string): void {
    const items = this.parseItems(raw);
    if (items.length) this.store.agendaItems = items;
  }

  /** Reads the items again; without `force` at most every 20 seconds. */
  refresh(force: boolean = false): void {
    const now = Date.now();
    if (!this.requester || (!force && now - this.lastLoaded < 20000)) return;
    this.lastLoaded = now;
    this.send('{"action":"list"}');
  }

  /** Ticks an occurrence off or back on: shown at once, then saved through the page. */
  toggle(id: string, date: string, done: boolean): void {
    this.store.agendaItems = this.store.agendaItems.map((item: NativeAgendaItem): NativeAgendaItem => {
      if (item.id !== id) return item;
      const copy = agendaSanitize(item) ?? item;
      if (!copy.repeat || copy.repeat === 'none') copy.done = done;
      else copy.doneDates = done ? copy.doneDates.concat([date]) : copy.doneDates.filter((day: string) => day !== date);
      return copy;
    });
    const request: AgendaToggleRequest = { action: 'toggle', id: id, date: date, done: done };
    this.send(JSON.stringify(request));
  }

  /**
   * Adds `item` (an empty id makes a new one) or saves the edits to it, through the page. `done` gets
   * the item as the site stored it, or an empty one and why it was not stored.
   */
  save(item: NativeAgendaItem, done: (error: string, saved?: NativeAgendaItem) => void): void {
    const request: AgendaSaveRequest = { action: 'save', data: item };
    this.send(JSON.stringify(request), (reply: AgendaReply | undefined) => {
      const saved = reply?.saved ? agendaSanitize(reply.saved) : null;
      if (saved) done('', saved);
      else done(reply?.error || AGENDA_UNREACHABLE);
    });
  }

  /** Deletes an item (every day of a repeating one); `done` gets an empty string once it is gone. */
  remove(id: string, done: (error: string) => void): void {
    const request: AgendaRemoveRequest = { action: 'remove', id: id };
    this.send(JSON.stringify(request), (reply: AgendaReply | undefined) => {
      const gone = !!reply && reply.authenticated === true
        && !this.store.agendaItems.some((item: NativeAgendaItem) => item.id === id);
      done(gone ? '' : reply?.error || AGENDA_UNREACHABLE);
    });
  }

  /** 微信也提醒: shown at once, then saved through the page. */
  setRelay(on: boolean): void {
    this.store.agendaRelay = on;
    const request: AgendaRelayRequest = { action: 'relay', on: on };
    this.send(JSON.stringify(request));
  }

  /** Reads a sentence into the fields of an item; `done` gets nothing when the page cannot. */
  parse(text: string, done: (draft?: NativeAgendaDraft) => void): void {
    const request: AgendaParseRequest = { action: 'parse', text: text };
    const id = this.send(JSON.stringify(request), (reply: AgendaReply | undefined) => done(reply?.parsed));
    if (id) this.parsing.add(id);
  }

  /**
   * 截图识别: what 拾间AI reads from a screenshot (a `data:` URL) or a pasted notice. `done` gets the
   * items for the editor to show, or why there are none; nothing is saved here.
   */
  extract(image: string, text: string, done: (result: NativeAgendaExtracted[] | string) => void): void {
    const request: AgendaExtractRequest = { action: 'extract' };
    if (image) request.image = image;
    if (text.trim()) request.text = text.trim().substring(0, 4000);
    const id = this.send(JSON.stringify(request), (reply: AgendaReply | undefined) => done(agendaExtracted(reply)));
    if (id) this.parsing.add(id);
  }

  accept(id: string, raw: string): void {
    if (!this.pending.has(id)) return;
    this.pending.delete(id);
    const callback = this.callbacks.get(id);
    this.callbacks.delete(id);
    let reply: AgendaReply | undefined;
    try { reply = JSON.parse(raw) as AgendaReply; } catch (_) { reply = undefined; }
    if (this.parsing.delete(id)) {
      callback?.(reply);
      return;
    }
    this.take(reply);
    callback?.(reply);
  }

  private take(reply: AgendaReply | undefined): void {
    // An older site without the bridge, or no answer: keep what is shown.
    if (!reply || reply.missing) return;
    if (!reply.authenticated) {
      this.clear();
      return;
    }
    this.store.agendaRelay = reply.relay === true;
    const items = (reply.items ?? []).map((item: NativeAgendaItem) => agendaSanitize(item))
      .filter((item: NativeAgendaItem | null) => item !== null) as NativeAgendaItem[];
    this.available = true;
    this.store.agendaAvailable = true;
    this.store.agendaItems = items;
    this.persist?.(JSON.stringify(items));
    this.remind?.(items);
  }

  clear(): void {
    this.available = false;
    this.store.agendaAvailable = false;
    this.store.agendaRelay = false;
    this.store.agendaItems = [];
    this.persist?.('');
    this.remind?.([]);
  }

  private send(payload: string, callback?: (reply: AgendaReply | undefined) => void): string {
    if (!this.requester) {
      callback?.(undefined);
      return '';
    }
    const id = `agenda-${Date.now()}-${++this.sequence}`;
    this.pending.add(id);
    if (callback) this.callbacks.set(id, callback);
    this.requester(id, payload);
    return id;
  }

  private parseItems(raw: string): NativeAgendaItem[] {
    if (!raw) return [];
    try {
      const list = JSON.parse(raw) as NativeAgendaItem[];
      if (!Array.isArray(list)) return [];
      return list.map((item: NativeAgendaItem) => agendaSanitize(item))
        .filter((item: NativeAgendaItem | null) => item !== null) as NativeAgendaItem[];
    } catch (_) {
      return [];
    }
  }
}

/**
 * Whether the user already put this exam into their 日程 from the site's 考试 tab
 * (web/src/components/jwxt/examAgenda.ts: id `ex…`, title 「考试：课程 @考场」): then the timetable shows
 * that one, and the exam from 教务 steps aside, so the same exam is never drawn twice.
 */
export function examAlreadyInAgenda(exam: NativeAgendaItem, items: NativeAgendaItem[]): boolean {
  const course = exam.title.replace(/^考试 · /, '');
  return items.some((item: NativeAgendaItem) => item.id.startsWith('ex') && !item.id.startsWith('exam:') && item.date === exam.date
    && (item.title === `考试：${course}` || item.title.startsWith(`考试：${course} @`)));
}

/** One line of the 日程 card. */
export interface AgendaCardRow {
  id: string;
  date: string;
  title: string;
  // 逾期 · 11.09, 今天 14:00, 周五 11.14, 待办.
  when: string;
  done: boolean;
  overdue: boolean;
}

const CARD_WEEKDAYS: string[] = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function cardDay(date: string, today: string): string {
  const gap = agendaDayNumber(date) - agendaDayNumber(today);
  if (gap === 0) return '今天';
  if (gap === 1) return '明天';
  return `${CARD_WEEKDAYS[agendaWeekday(date) - 1] ?? ''} ${Number(date.substring(5, 7))}.${Number(date.substring(8, 10))}`;
}

/**
 * The 日程 card (iOS AgendaWidget): to-dos past their day and not done, then the next two weeks
 * (today's done ones stay, ticked), then to-dos without a date. At most `limit` lines.
 */
export function agendaCardRows(items: NativeAgendaItem[], today: string, limit: number): AgendaCardRow[] {
  const rows: AgendaCardRow[] = [];
  const first = agendaDayNumber(today);
  items.filter((item: NativeAgendaItem) => (!item.repeat || item.repeat === 'none') && !item.done && !!item.date
    && agendaDayNumber(item.date) >= 0 && agendaDayNumber(item.date) < first)
    .sort((a: NativeAgendaItem, b: NativeAgendaItem) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    .forEach((item: NativeAgendaItem) => rows.push({ id: item.id, date: item.date, title: item.title, done: false, overdue: true,
      when: `逾期 · ${Number(item.date.substring(5, 7))}.${Number(item.date.substring(8, 10))}` }));
  for (let offset = 0; offset < 14; offset += 1) {
    const date = agendaDateOf(first + offset);
    agendaOn(items, date).forEach((entry: NativeAgendaOccurrence) => {
      if (entry.done && offset > 0) return;
      rows.push({ id: entry.item.id, date, title: entry.item.title, done: entry.done, overdue: false,
        when: cardDay(date, today) + (entry.item.start ? ' ' + entry.item.start : '') });
    });
  }
  items.filter((item: NativeAgendaItem) => !item.date && !item.done)
    .forEach((item: NativeAgendaItem) => rows.push({ id: item.id, date: '', title: item.title, done: false, overdue: false, when: '待办' }));
  return rows.slice(0, Math.max(0, limit));
}

/** Ticks an occurrence in a saved list, as the page would: one day of a repeating item, or the item. */
export function agendaToggled(items: NativeAgendaItem[], id: string, date: string, done: boolean): NativeAgendaItem[] {
  return items.map((item: NativeAgendaItem): NativeAgendaItem => {
    if (item.id !== id) return item;
    const copy: NativeAgendaItem = JSON.parse(JSON.stringify(item)) as NativeAgendaItem;
    if (!copy.repeat || copy.repeat === 'none') copy.done = done;
    else copy.doneDates = done ? copy.doneDates.concat([date]) : copy.doneDates.filter((day: string) => day !== date);
    return copy;
  });
}
