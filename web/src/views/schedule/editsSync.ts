/**
 * 课表编辑（隐藏、自定义课程、优先级）的云端读写，课表页和教务页的课表共用。
 *
 * 保存是整份覆盖的，所以有几条规矩：
 * - 只有这次打开后读到过（或保存成功过）的账号＋学期才允许保存，否则一次读取失败加一次保存就会清掉云端其余的修改；
 * - 读到的结果只用在发起时的账号＋学期上，期间换了就改读当前的；
 * - 有保存在排队或在途时先等它结束再读，读的途中又改了就重读，旧内容不会盖掉新保存；
 * - 读取失败时保留已确认的内容，不清空。
 */
export interface ScheduleEditsSyncOptions<T> {
  userId: () => number | string | null | undefined;
  semester: () => string;
  /** 当前账号、课表来源能不能读写课表编辑。 */
  enabled: () => boolean;
  load: (semester: string) => Promise<T>;
  save: (semester: string, edits: T) => Promise<unknown>;
  /** 把内容放到界面上；null 表示没有可用的内容（未登录、研究生课表或还没读到）。 */
  apply: (edits: T | null) => void;
  /** 一次保存失败，而且后面没有更新的保存。 */
  onSaveError: () => void;
  /** 连续修改合并成一次保存的等待时间。 */
  delay?: number;
}

export function createScheduleEditsSync<T>(options: ScheduleEditsSyncOptions<T>) {
  /** 云端确实是这份内容：读取成功或保存成功后才写入。 */
  const confirmed = new Map<string, T>();
  const pending = new Map<string, { user: string; semester: string; edits: T }>();
  /** 界面上的内容属于哪个账号＋学期；空串表示还没读到，不能拿去保存。 */
  let shownKey = "";
  let request: { key: string; promise: Promise<boolean> } | null = null;
  let saving: Promise<void> | null = null;
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const user = () => String(options.userId() ?? "");
  const keyFor = (semester: string) => `${user()}:${semester}`;
  const currentKey = () => (options.enabled() ? keyFor(options.semester()) : "");

  function show(key: string) {
    const known = confirmed.get(key);
    shownKey = known === undefined ? "" : key;
    options.apply(known ?? null);
  }

  /** 界面换成没有编辑的状态；已经排队的保存照常发出。 */
  function clear() {
    shownKey = "";
    options.apply(null);
  }

  /** 读取当前账号＋学期的编辑；读取成功、可以在此基础上修改时返回 true。 */
  function load(): Promise<boolean> {
    if (disposed) return Promise.resolve(false);
    const key = currentKey();
    if (!key) {
      clear();
      return Promise.resolve(false);
    }
    if (request?.key === key) return request.promise;
    // 别把另一个学期或另一个账号的编辑留在这份课表上。
    if (shownKey !== key) show(key);
    const next = { key, promise: Promise.resolve(false) };
    request = next;
    next.promise = read(next, options.semester()).finally(() => {
      if (request === next) request = null;
    });
    return next.promise;
  }

  async function read(self: { key: string }, semester: string): Promise<boolean> {
    for (;;) {
      while (saving || pending.size) await flush();
      const startedAt = revision;
      let result: { edits: T } | null = null;
      try {
        result = { edits: await options.load(semester) };
      } catch { /* 按读取失败处理 */ }
      if (disposed) return false;
      // 等的时候换了学期或账号：这份结果作废，改为等当前这一份。
      if (request !== self || currentKey() !== self.key) return load();
      if (revision !== startedAt) continue;
      if (result) confirmed.set(self.key, result.edits);
      show(self.key);
      return Boolean(result);
    }
  }

  /** 排队保存整份编辑；云端内容还没读到时拒绝并返回 false。 */
  function queue(edits: T): boolean {
    const key = currentKey();
    if (disposed || !key || key !== shownKey) return false;
    revision += 1;
    pending.set(key, { user: user(), semester: options.semester(), edits });
    clearTimeout(timer);
    timer = setTimeout(() => { void flush(); }, options.delay ?? 160);
    return true;
  }

  /** 立即发出排队的保存。保存一次只发一个，后发的不会被先发的盖掉。 */
  function flush(): Promise<void> | null {
    clearTimeout(timer);
    if (!saving && pending.size) {
      saving = drain().finally(() => {
        saving = null;
        if (pending.size) void flush();
      });
    }
    return saving;
  }

  async function drain() {
    for (const [key, item] of pending) {
      pending.delete(key);
      // 已经换了账号，这时发出去会写到别人名下。
      if (item.user !== user()) continue;
      try {
        await options.save(item.semester, item.edits);
        confirmed.set(key, item.edits);
      } catch {
        // 后面还有同一学期的保存在排队时，由那一次的结果说了算。
        if (pending.has(key)) continue;
        options.onSaveError();
        // 换回云端实际保存的内容。读取会先等保存结束，这里不能 await，否则互相等待。
        if (shownKey === key) void load();
      }
    }
  }

  return {
    load,
    clear,
    queue,
    flush,
    /** 界面上的编辑是否就是当前账号在这个学期的内容。 */
    isReady: (semester: string) => Boolean(shownKey) && options.enabled() && shownKey === keyFor(semester),
    /** 离开页面：排队的保存照常发出，之后不再改界面。 */
    dispose() {
      void flush();
      disposed = true;
    },
  };
}
