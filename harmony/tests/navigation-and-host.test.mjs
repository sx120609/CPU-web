import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');
function compile(path, globals = {}) {
  const context=vm.createContext({module:{exports:{}}, ...globals});
  vm.runInContext(transformSync(readFileSync(new URL(path,import.meta.url),'utf8'),{loader:'ts',format:'cjs'}).code,context);
  return context.module.exports;
}
test('only the actual HTTPS app origin is allowed inside the privileged Web instance',()=>{
  const config=compile('../entry/src/main/ets/common/AppConfig.ets');
  for(const url of ['https://cputime.cn/home','https://cputime.cn:443/schedule']) assert.equal(config.isAppOrigin(url),true,url);
  for(const url of ['http://cputime.cn','https://cputime.cn:8443','https://cputime.cn:password@attacker.invalid','https://cputime.cn.attacker.invalid','https://pay.kaipay.cn']) assert.equal(config.isAppOrigin(url),false,url);
  assert.equal(config.destinationUrlForDeepLink('cpuweb://profile'),'');
  assert.match(config.destinationUrlForDeepLink('cpuweb://schedule?widgetWeek=2'),/week=current.*widgetWeek=2/);
});

test('the web open-in-app link reaches the same in-app path, and only site paths are accepted',()=>{
  const config=compile('../entry/src/main/ets/common/AppConfig.ets');
  const web=compile('../../web/src/utils/openInApp.ts');
  for(const path of ['/forum/topic/12?from=share#reply-3','/schedule/share/AB12CD','/services/tools/filestore/submit/x?a=1&b=中文']) {
    assert.equal(config.sharedPagePathForDeepLink(web.appLaunchUrl('harmony',path)),path,path);
  }
  for(const uri of ['cpuweb://open?path=https%3A%2F%2Fexample.com','cpuweb://open?path=%2F%2Fexample.com','cpuweb://open?path=%2Flogin%3Fredirect%3D%2Fhome',
    'cpuweb://open?path=%2Fapi%2Fuser%2Fme','cpuweb://open?path=%2Fx%0Ay','cpuweb://schedule?path=%2Fforum','https://cputime.cn/forum','cpuweb://open']) {
    assert.equal(config.sharedPagePathForDeepLink(uri),'',uri);
  }
  // A shared-page link is not a timetable deep link.
  assert.equal(config.destinationUrlForDeepLink(web.appLaunchUrl('harmony','/forum')),'');
});

test('Harmony identity preserves the website header without disabling its native schedule bridge',()=>{
  const config=compile('../entry/src/main/ets/common/AppConfig.ets');
  const client=compile('../../web/src/utils/clientInfo.ts',{
    require: id => id.endsWith('android.json') ? {versionCode:1,versionName:'test',fileName:'test.apk'} : {},
    window:{location:{search:''},sessionStorage:{getItem:()=>null}},URLSearchParams,
  });
  assert.equal(client.isHarmonyNativeApp(config.USER_AGENT_SUFFIX),true);
  assert.equal(client.isIosNextNativeShell(config.USER_AGENT_SUFFIX),false);
  assert.equal(client.isFlutterNativeShell(config.USER_AGENT_SUFFIX),false);
});

test('window enters edge-to-edge mode before mounting and tracks changing system safe areas',async()=>{
  const storage=new Map(); const events=new Map(); const loads=[];
  let bottom=98; let finishLayout;
  const ready=new Promise(resolve=>finishLayout=resolve);
  const mainWindow={setWindowLayoutFullScreen:async enabled=>{assert.equal(enabled,true);await ready;},
    getWindowAvoidArea:type=>({topRect:{height:type===0?137:0},bottomRect:{height:type===4?bottom:0}}),
    on:(event,callback)=>events.set(event,callback),off:event=>events.delete(event)};
  const Ability=compile('../entry/src/main/ets/entryability/EntryAbility.ets',{
    AppStorage:{setOrCreate:(key,value)=>storage.set(key,value)},
    require:id=>id==='@ohos.app.ability.UIAbility'?class {}:id==='@ohos.window'?{AvoidAreaType:{TYPE_SYSTEM:0,TYPE_NAVIGATION_INDICATOR:4}}:{},
  }).default;
  const ability=new Ability();
  ability.onWindowStageCreate({getMainWindow:async()=>mainWindow,loadContent:path=>loads.push(path)});
  await new Promise(setImmediate); assert.equal(loads.length,0);
  finishLayout(); await new Promise(setImmediate);
  assert.deepEqual(loads,['pages/Index']); assert.equal(storage.get('systemTopInsetPx'),137);
  assert.equal(storage.get('systemBottomInsetPx'),98);
  bottom=0; events.get('avoidAreaChange')(); assert.equal(storage.get('systemBottomInsetPx'),0);
  ability.onWindowStageDestroy(); assert.equal(events.size,0);
});
test('cold deep links queue until the native host exists; cleared hosts never receive events',()=>{
  const host=compile('../entry/src/main/ets/schedule/NativeScheduleHost.ets'); const routes=[];
  const callbacks={onNavigate:path=>routes.push(path)};
  host.requestNativeScheduleOpen(); assert.equal(routes.length,0);
  host.setNativeScheduleHostCallbacks(callbacks); assert.equal(routes.length,1); assert.equal(routes[0],'/schedule?source=deeplink');
  host.requestNativeScheduleOpen(); assert.equal(routes.length,2);
  host.clearNativeScheduleHostCallbacks(); host.requestNativeScheduleOpen(); assert.equal(routes.length,2);
  host.setNativeScheduleHostCallbacks(callbacks); assert.equal(routes.length,3);
});

test('web proxy preserves account scope through the native host for cache isolation', () => {
  const host = compile('../entry/src/main/ets/schedule/NativeScheduleHost.ets');
  const received = [];
  host.setNativeScheduleHostCallbacks({ onAuthChanged: scope => received.push(scope) });
  const bridge = compile('../entry/src/main/ets/common/HarmonyBridge.ets', {
    require: id => id.endsWith('NativeScheduleHost') ? host : {},
  });
  const proxy = new bridge.HarmonyJavaScriptProxy();
  proxy.authChanged('user-1:undergraduate'); proxy.authChanged('user-2:graduate'); proxy.authChanged();
  assert.deepEqual(received, ['user-1:undergraduate', 'user-2:graduate', '']);
});

test('tab handoff keeps the schedule visible until the destination paints and ignores stale completions', async () => {
  const source = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');
  const methods = source.slice(source.indexOf('  private selectTab('), source.indexOf('  private configureScheduleWidget('));
  const timers = new Map(); let timerId = 0;
  const ctx = vm.createContext({module:{exports:{}}, setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id)});
  vm.runInContext(transformSync('export class Navigation {' + methods + '}', {loader:'ts',format:'cjs'}).code, ctx);
  const nav = new ctx.module.exports.Navigation();
  const frames = []; const routes = []; const navigations = [];
  Object.assign(nav, {navigationRevision:0,pendingWebNavigation:0,selectedTab:2,nativeScheduleVisible:true,scheduleMounted:true,
    scheduleStore:{load(){}},examsModel:{refresh(){}},controller:{runJavaScript:async script => {
      vm.runInNewContext(script, {window:{CPUTimeNative:{openWebRoute:path=>{routes.push(path);return new Promise(resolve=>navigations.push(resolve));}},CPUHarmony:{navigationReady:revision=>nav.finishWebNavigation(revision)}},
        requestAnimationFrame:callback=>frames.push(callback)});
    }}});
  nav.selectTab(0); assert.equal(nav.nativeScheduleVisible, true); assert.deepEqual(routes, ['/home']);
  navigations.shift()(); await new Promise(setImmediate);
  frames.shift()(); assert.equal(nav.nativeScheduleVisible, true);
  frames.shift()(); assert.equal(nav.nativeScheduleVisible, false);
  [...timers.values()].forEach(fn => fn());
  assert.equal(nav.scheduleLayerVisible, false);
  nav.selectTab(2); assert.equal(nav.nativeScheduleVisible, true);
  assert.equal(nav.scheduleLayerVisible, true);
  nav.selectTab(1); nav.selectTab(2);
  navigations.shift()(); await new Promise(setImmediate); frames.shift()(); frames.shift()();
  assert.equal(nav.selectedTab, 2); assert.equal(nav.nativeScheduleVisible, true);
  [...timers.values()].forEach(fn => fn());
  assert.equal(nav.scheduleLayerVisible, true);
});

test('the native header and tabs still work on a page outside the site app (药苑之声)', async () => {
  const source = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');
  const methods = source.slice(source.indexOf('  private handleHeaderAction('), source.indexOf('  private applyAppearance('));
  let menu = null; let picked = 0;
  const ctx = vm.createContext({ module: { exports: {} }, promptAction: {
    showToast() {}, showActionMenu: options => { menu = options; return Promise.resolve({ index: picked }); } } });
  vm.runInContext(transformSync('export class Header {' + methods + '}', { loader: 'ts', format: 'cjs' }).code, ctx);
  const header = new ctx.module.exports.Header();
  const selected = []; let refreshed = 0;
  Object.assign(header, { selectedTab: 3, selectTab: (index, destination) => selected.push([index, destination]) });
  const run = async (action, page) => {
    header.controller = { refresh: () => { refreshed += 1; }, runJavaScript: async script => String(vm.runInNewContext(script, page)) };
    header.handleHeaderAction(action);
    await new Promise(setImmediate); await new Promise(setImmediate);
  };
  const outside = state => {
    const page = { assigned: [], backs: 0 };
    page.location = { assign: path => page.assigned.push(path) };
    page.window = { history: { state, back: () => { page.backs += 1; } } };
    return page;
  };

  // The site's own app keeps handling everything itself.
  const calls = [];
  await run('more', { window: { CPUHarmonyHeaderAction: (action, root) => calls.push([action, root]) } });
  assert.deepEqual(calls, [['more', '/services']]); assert.equal(menu, null);

  // First page of the outside app: back leaves to the tab's root.
  let page = outside(null); await run('back', page);
  assert.deepEqual(page.assigned, ['/services']); assert.equal(page.backs, 0);
  // Deeper inside it: back steps through its own history.
  page = outside({ back: '/voicehub/' }); await run('back', page);
  assert.deepEqual(page.assigned, []); assert.equal(page.backs, 1);
  page = outside(null); await run('messages', page); assert.deepEqual(page.assigned, ['/messages']);
  page = outside(null); await run('login', page); assert.deepEqual(page.assigned, ['/login']);

  // 更多 has no site drawer to open there, so the shell shows its own menu.
  picked = 1; page = outside(null); await run('more', page);
  assert.equal(menu.buttons.map(button => button.text).join('|'), '刷新页面|返回服务|消息|回到首页');
  assert.deepEqual(selected, [[3, '/services']]);
  picked = 0; await run('more', outside(null)); assert.equal(refreshed, 1);
  picked = 3; await run('more', outside(null)); assert.deepEqual(selected.at(-1), [0, undefined]);
  header.handleHeaderAction('home'); assert.deepEqual(selected.at(-1), [0, undefined]);

  // A tab tapped there loads the site route, because the page has no site router to push to.
  const start = source.indexOf('bridge.openWebRoute = path => {');
  const body = source.slice(start, source.indexOf('window.CPUTimeNative = bridge;', start));
  const routes = []; const loaded = [];
  const openWith = app => {
    const bridge = {};
    vm.runInNewContext(body, { bridge, document: { getElementById: () => app }, location: { assign: path => loaded.push(path) } });
    return bridge.openWebRoute;
  };
  openWith({ __vue_app__: { config: { globalProperties: { $router: { push: path => routes.push(path) } } } } })('/profile');
  assert.deepEqual(routes, ['/profile']); assert.deepEqual(loaded, []);
  const pending = openWith(null)('/profile');
  assert.deepEqual(loaded, ['/profile']); assert.ok(pending instanceof Promise || typeof pending?.then === 'function');
});

test('药苑之声 owns its navigation, so the shell shows no top bar or tab bar over it', () => {
  const config = compile('../entry/src/main/ets/common/AppConfig.ets');
  for (const page of ['/voicehub', '/voicehub/', '/voicehub/songs?tab=1', '/services/tools/voicehub',
    'https://cputime.cn/voicehub/', 'https://cputime.cn/voicehub/admin#top']) {
    assert.equal(config.pageOwnsNavigation(page), true, page);
  }
  for (const page of ['', '/', '/services', '/services/tools', '/voicehubs', '/home?next=/voicehub/',
    'https://cputime.cn/services', 'https://example.com/voicehub/', 'http://cputime.cn/voicehub/']) {
    assert.equal(config.pageOwnsNavigation(page), false, page);
  }
  const source = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');
  assert.match(source, /this\.webHeader\.visible && !this\.requiresLogin && !this\.pageOwnsChrome \? Visibility\.Visible/);
  assert.match(source, /!this\.webOverlayVisible && !this\.pageOwnsChrome\)\) \? Visibility\.Visible : Visibility\.Hidden/);
});

test('小游戏页不渲染站点顶栏，壳据此隐藏自己的顶栏和底栏，游戏全屏', () => {
  // 壳按网页里有没有站点顶栏决定显不显示自己的两条栏（已发布的版本也是这样），所以只改网页就能全屏。
  const header = readFileSync(new URL('../bridge/header.ts', import.meta.url), 'utf8');
  assert.match(header, /visible: Boolean\(doc\.querySelector\('\.layout-root > \.topbar'\)\)/);
  const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');
  assert.match(index, /this\.startupFinished && this\.webHeader\.visible && !this\.webOverlayVisible/);
  const layout = readFileSync(new URL('../../web/src/layouts/MainLayout.vue', import.meta.url), 'utf8');
  assert.match(layout, /<header v-if="[^"]*!immersivePage[^"]*" class="topbar">/);
  assert.match(layout, /const immersivePage = computed\(\(\) => Boolean\(route\.meta\?\.immersive\)\);/);
  const router = readFileSync(new URL('../../web/src/router/index.ts', import.meta.url), 'utf8');
  const routeLine = (name) => router.split('\n').find((line) => line.includes(`name: "${name}"`)) || '';
  for (const name of ['service-yaoda-can-fly', 'service-tomato-egg-noodles', 'service-zombie-defense', 'service-yaoda-nai']) {
    assert.match(routeLine(name), /immersive: true/, name);
  }
  // 合集页是普通页面，保留壳的顶栏和底栏。
  assert.doesNotMatch(routeLine('service-games'), /immersive/);
  // 没有底栏以后，游戏底部按手势条的高度留白。
  const shell = readFileSync(new URL('../../web/src/views/services/games/gameShell.css', import.meta.url), 'utf8');
  assert.match(shell, /--game-safe-bottom: max\(env\(safe-area-inset-bottom, 0px\), calc\(var\(--cpu-harmony-bottom-clearance, 72px\) - 72px\)\);/);
  const layoutSource = readFileSync(new URL('../entry/src/main/ets/common/NativeNavigationLayout.ets', import.meta.url), 'utf8');
  assert.match(layoutSource, /NATIVE_TAB_BAR_HEIGHT: number = 56;/);
  assert.match(layoutSource, /return NATIVE_TAB_BAR_HEIGHT \+ nativeNavigationBottomInset\(systemInsetVp\) \+ 8;/);
});
