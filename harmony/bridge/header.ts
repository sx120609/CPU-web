import { liveApp } from './adapters';
import { isForumDestination } from '../../web/src/utils/nativeForumVisibility';

const ROOT_TITLES: Record<string, string> = {
  '/home': '药大拾间', '/home/services': '药大拾间', '/jwxt': '教务', '/schedule': '课表', '/services': '服务', '/profile': '我的',
};

export function readHeaderState(router: any, stores: Map<string, any>, doc: Document = document) {
  const route = router.currentRoute.value;
  const auth = stores.get('auth');
  const hidden = Boolean(auth?.forumHidden);
  const blocked = hidden && isForumDestination(route.path);
  const path = blocked ? '/home' : route.path;
  const authenticated = Boolean(auth?.isLoggedIn);
  const messages = stores.get('message');
  return {
    path, title: ROOT_TITLES[path] || String(route.meta?.title || '药大拾间'),
    contentReady: doc.body?.dataset?.cpuAppReady === '1',
    visible: Boolean(doc.querySelector('.layout-root > .topbar')),
    back: !Object.prototype.hasOwnProperty.call(ROOT_TITLES, path), authenticated,
    unread: authenticated && !hidden ? Math.max(0, Number(messages?.unreadCount) || 0) : 0,
    directUnread: authenticated && !hidden ? Math.max(0, Number(messages?.directUnreadCount) || 0) : 0,
  };
}

/** The page's own colour as #rrggbb, for the native header and the status bar over it; empty when it has none. */
export function pageBackground(colors: string[]): string {
  for (const color of colors) {
    const match = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color);
    if (!match || (match[4] !== undefined && Number(match[4]) < 1)) continue;
    return '#' + match.slice(1, 4).map(part => Number(part).toString(16).padStart(2, '0')).join('');
  }
  return '';
}

export function runHeaderAction(action: string, root: string, router: any, stores: Map<string, any>) {
  if (action === 'back') {
    if (typeof (window as any).CPUHarmonyBack === 'function') return (window as any).CPUHarmonyBack(root);
    const back = window.history.state?.back;
    if (typeof back === 'string' && back.startsWith('/') && !back.startsWith('//')) router.back();
    else return router.push(root);
  } else if (action === 'messages') {
    return router.push(stores.get('auth')?.isLoggedIn
      ? (!stores.get('auth')?.forumHidden && stores.get('message')?.directUnreadCount ? '/messages?tab=private' : '/messages') : '/login');
  } else if (action === 'login') {
    return router.push({ path: '/login', query: { redirect: router.currentRoute.value.fullPath } });
  } else if (action === 'more') {
    // Keep server-configured shortcuts and account actions in the existing drawer.
    document.querySelector<HTMLButtonElement>('.topbar .mobile-actions button[aria-label="更多"]')?.click();
  } else if (action === 'refresh') {
    window.location.reload();
  }
}

export function installHarmonyHeader(): void {
  const host = window as any;
  const globals = liveApp()?.config.globalProperties;
  const router = globals?.$router;
  const stores = globals?.$pinia?._s;
  if (host.__cpuHarmonyHeader || !host.CPUHarmony?.headerChanged || !router?.currentRoute || !document.body) return;
  host.__cpuHarmonyHeader = true;
  let previous = '';
  let queued = false;
  // Read when the page or the theme changes, not on every change to the page: it makes the browser settle its styles.
  let background = '';
  const measure = () => {
    const elements = [document.querySelector('.layout-root'), document.body, document.documentElement];
    background = pageBackground(elements.flatMap(element => element ? [getComputedStyle(element).backgroundColor] : []));
    schedule();
  };
  const subscribed = new Set<string>();
  const update = () => {
    queued = false;
    for (const name of ['auth', 'message']) {
      const store = stores?.get(name);
      if (store && !subscribed.has(name)) {
        subscribed.add(name);
        store.$subscribe(schedule, { detached: true });
      }
    }
    const payload = JSON.stringify({ ...readHeaderState(router, stores), background });
    if (payload !== previous) {
      previous = payload;
      host.CPUHarmony.headerChanged(payload);
    }
  };
  const schedule = () => {
    if (!queued) { queued = true; requestAnimationFrame(update); }
  };
  host.CPUHarmonyHeaderAction = (action: string, root: string) => runHeaderAction(action, root, router, stores);
  router.afterEach(() => { schedule(); setTimeout(measure, 60); });
  new MutationObserver(() => setTimeout(measure, 60)).observe(document.documentElement, { attributes: true,
    attributeFilter: ['class', 'data-theme', 'data-appearance-mode', 'data-site-theme'] });
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { subtree: true, childList: true,
    attributes: true, attributeFilter: ['data-cpu-app-ready'] });
  measure();
  update();
}
