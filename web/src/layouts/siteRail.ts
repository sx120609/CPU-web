interface RailLink {
  to: string;
  label: string;
  icon: string;
}

interface RailOptions {
  /** 复用主站已按学校、登录状态和角色筛选的快捷入口。 */
  shortcuts: string[];
  assistant: boolean;
  forum: boolean;
  market: boolean;
  loggedIn: boolean;
  enabled: (path: string) => boolean;
}

export function siteRailSections(options: RailOptions) {
  const { shortcuts, forum, market, loggedIn, enabled } = options;
  function section(title: string, rows: Array<[string, string, string, boolean?]>) {
    const links: RailLink[] = [];
    for (const [to, label, icon, visible = true] of rows) {
      if (visible && enabled(to)) links.push({ to, label, icon });
    }
    return { title, links };
  }
  return [
    section("常用", [
      ["/search/results", "站内搜索", "search"],
      ["/search", "拾间 AI", "ai", options.assistant],
      ["/post", "发布内容", "new", forum && shortcuts.includes("system-post")],
    ]),
    section("校园", [
      ["/home", "校园首页", "home"],
      ["/forum/latest", "最新讨论", "forum", forum],
      ["/forum/hot", "热榜", "hot", forum],
      ["/forum/b/market", "二手交流", "market", forum && market && enabled("/market")],
      ["/lost-found", "失物招领", "target", forum],
      ["/services/tools", "校园小工具", "tools"],
      ["/library", "图书馆借阅", "course"],
    ]),
    section("个人", [
      ["/profile", "个人中心", "user", loggedIn],
      ["/messages", "消息", "bell", loggedIn],
      ["/profile/verification", "拾间认证", "shield", loggedIn],
      ["/profile/privacy", "账号与隐私", "lock", loggedIn],
      ["/admin", "管理后台", "settings", shortcuts.includes("system-admin")],
      ["/download", "客户端下载", "download", shortcuts.includes("system-download")],
      ["/guide", "使用指南", "document"],
    ]),
  ].filter(group => group.links.length);
}
