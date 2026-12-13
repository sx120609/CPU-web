/**
 * What a timetable page works out over and over while it draws once: the grid's metrics alone ask for the
 * 全天 row height, the shown days and the merged 日程 for every cell and card. A value is kept until the
 * drawing pass that asked for it ends (the next microtask), so the next update always starts from the data
 * as it is then and nothing can go stale.
 */
export class ScheduleRenderMemo {
  private values: Map<string, Object> = new Map<string, Object>();
  private clearing: boolean = false;

  get<T>(key: string, compute: () => T): T {
    if (this.values.has(key)) return this.values.get(key) as T;
    const value: T = compute();
    this.values.set(key, value as Object);
    if (!this.clearing) {
      this.clearing = true;
      Promise.resolve().then(() => {
        this.values.clear();
        this.clearing = false;
      });
    }
    return value;
  }
}
