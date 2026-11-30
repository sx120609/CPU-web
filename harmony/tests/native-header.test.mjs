import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');
const policy = readFileSync(new URL('../../web/src/utils/nativeForumVisibility.ts', import.meta.url), 'utf8');
const source = readFileSync(new URL('../bridge/header.ts', import.meta.url), 'utf8');
function setup() {
  const timers = [];
  let color = 'rgba(0, 0, 0, 0)';
  const routes = [], notifications = [], frames = [], subscribers = [];
  let more = 0, back = 0, routeChanged, mutation, hasHeader = true;
  const router = {currentRoute:{value:{path:'/home',fullPath:'/home',meta:{title:'首页'}}},
    push:value=>routes.push(value),back:()=>back++,afterEach:cb=>routeChanged=cb};
  const stores = new Map([['auth',{isLoggedIn:true,$subscribe:cb=>subscribers.push(cb)}],
    ['message',{unreadCount:3,directUnreadCount:2,$subscribe:cb=>subscribers.push(cb)}]]);
  const host = {history:{state:{}},CPUHarmony:{headerChanged:p=>notifications.push(JSON.parse(p))}};
  const doc = {body:{},documentElement:{},querySelector:s=>s.includes('button')?{click:()=>more++}:hasHeader?{}:null};
  const context = vm.createContext({module:{exports:{}},window:host,document:doc,
    URL, setTimeout:cb=>timers.push(cb), getComputedStyle:()=>({backgroundColor:color}),
    require:(name)=> name.includes('nativeForumVisibility') ? policyApi
      : ({liveApp:()=>({config:{globalProperties:{$router:router,$pinia:{_s:stores}}}})}),
    requestAnimationFrame:cb=>frames.push(cb),MutationObserver:class {constructor(cb){mutation=cb;}observe(){}},
  });
  const policyModule = { exports: {} };
  vm.runInNewContext(transformSync(policy,{loader:'ts',format:'cjs'}).code,{module:policyModule,URL});
  const policyApi = policyModule.exports;
  vm.runInContext(transformSync(source,{loader:'ts',format:'cjs'}).code,context);
  return {api:context.module.exports,router,stores,host,doc,routes,notifications,subscribers,
    paint:value=>{color=value;while(timers.length)timers.shift()();},more:()=>more,back:()=>back,route:()=>routeChanged(),mutate:()=>mutation(),hide:()=>hasHeader=false,
    flush:()=>{while(frames.length)frames.shift()();}};
}
test('native titles track routes and preserve pages with their own header',()=>{
  const h=setup(); h.api.installHarmonyHeader(); h.api.installHarmonyHeader();
  assert.equal(h.notifications.length,1); assert.equal(h.subscribers.length,2);
  assert.equal(h.notifications[0].title,'药大拾间'); assert.equal(h.notifications[0].back,false);
  h.router.currentRoute.value={path:'/messages',meta:{title:'消息中心'}};h.route();h.flush();
  assert.equal(h.notifications.at(-1).title,'消息中心'); assert.equal(h.notifications.at(-1).back,true);
  h.hide();h.mutate();h.flush(); assert.equal(h.notifications.at(-1).visible,false);
});
test('the header takes the colour of the page, and keeps its own when there is none',()=>{
  const h=setup(); h.api.installHarmonyHeader();
  assert.equal(h.notifications.at(-1).background,'');
  h.route();h.paint('rgb(242, 243, 245)');h.flush(); assert.equal(h.notifications.at(-1).background,'#f2f3f5');
  h.route();h.paint('rgb(16, 19, 24)');h.flush(); assert.equal(h.notifications.at(-1).background,'#101318');
  assert.equal(h.api.pageBackground(['rgba(0, 0, 0, 0)','rgba(1, 2, 3, 0.5)','rgb(255, 0, 9)']),'#ff0009');
  assert.equal(h.api.pageBackground(['transparent','color(srgb 1 1 1)']),'');
});
test('account and unread updates reach native chrome without leaking counts after logout',()=>{
  const h=setup();h.api.installHarmonyHeader();assert.equal(h.notifications.at(-1).unread,3);
  h.stores.get('message').unreadCount=0;h.subscribers[1]();h.flush();assert.equal(h.notifications.at(-1).unread,0);
  h.stores.get('auth').isLoggedIn=false;h.subscribers[0]();h.flush();
  assert.equal(h.notifications.at(-1).authenticated,false);assert.equal(h.notifications.at(-1).directUnread,0);
});
test('native actions use live message state, route history and existing configured shortcuts',()=>{
  const h=setup();const act=a=>h.api.runHeaderAction(a,'/services',h.router,h.stores);
  act('messages');assert.equal(h.routes.at(-1),'/messages?tab=private');
  h.stores.get('message').directUnreadCount=0;act('messages');assert.equal(h.routes.at(-1),'/messages');
  act('back');assert.equal(h.routes.at(-1),'/services');assert.equal(h.back(),0);
  h.host.history.state.back='/home';act('back');assert.equal(h.back(),1);
  act('more');assert.equal(h.more(),1);
  h.stores.get('auth').isLoggedIn=false;act('messages');assert.equal(h.routes.at(-1),'/login');
});

test('startup readiness follows the painted app marker, including pages with their own header', () => {
  const h = setup(); h.api.installHarmonyHeader();
  assert.equal(h.notifications.at(-1).contentReady, false);
  h.doc.body.dataset = { cpuAppReady: '1' }; h.hide(); h.mutate(); h.flush();
  assert.equal(h.notifications.at(-1).contentReady, true);
  assert.equal(h.notifications.at(-1).visible, false);
});

test('restricted Harmony header never exposes forum titles or stale private unread badges', () => {
  const h = setup();
  h.stores.get('auth').forumHidden = true;
  h.router.currentRoute.value = { path: '/forum/topic/9', meta: { title: 'Secret topic' } };
  const state = h.api.readHeaderState(h.router, h.stores, h.doc);
  assert.equal(state.path, '/home');
  assert.equal(state.title, '药大拾间');
  assert.equal(state.unread, 0);
  assert.equal(state.directUnread, 0);
  h.api.runHeaderAction('messages', '/home', h.router, h.stores);
  assert.equal(h.routes.at(-1), '/messages');
  h.router.currentRoute.value = { path: '/home/services' };
  assert.equal(h.api.readHeaderState(h.router, h.stores, h.doc).back, false);
});
