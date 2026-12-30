const NX=(()=>{
 const layout=[[554,312,100],[624,446,100],[391,443,100],[139,449,100],[216,153,100]],sizes=[96,172,110,184,49];
 const copy=a=>a.map(x=>x.slice());
 const def=()=>({focus:-1,progress:Array(10).fill(0),routes:[],vol:0,work:0,placeDay:[0,0,0,0],plan:[0,1,2,3,4,-1,-1],owned:[],slots:copy(layout),moneyLog:[],bal:1000,mood:80,health:80,stress:12,festival:0,checkin:0,commute:0,metHere:[0,0,0],visits:[0,0,0,0],phoneDay:0,posts:[],decorated:false,bike:false});
 const int=(a,b,c,d=0)=>Number.isInteger(a)&&a>=b&&a<=c?a:d,clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 function restore(s,o){
  let a=o.plus||{},p=s.plus;
  p.focus=int(a.focus,-1,4,o.version<4&&s.life.year>=1?1:-1);
  for(let key of ['mood','health','stress'])p[key]=int(a[key],0,100,p[key]);
  for(let key of ['vol','work','festival','checkin','commute','phoneDay'])p[key]=int(a[key],0,100000);
  for(let [key,min,max] of [['placeDay',0,s.day],['progress',0,3],['metHere',0,s.day],['visits',0,1e6],['plan',-1,COURSES.length-1]])p[key]=p[key].map((x,i)=>int(a[key]?.[i],min,max,x));
  p.routes=Array.isArray(a.routes)?a.routes.slice(0,3).map(x=>int(x,-1,4,-1)):[];
  p.owned=Array.isArray(a.owned)?[0,1,2,3,4].filter(i=>a.owned.includes(i)):Array.from({length:s.room},(_,i)=>i);s.room=p.owned.length;
  p.slots=p.slots.map(([x,y,w],i)=>[int(a.slots?.[i]?.[0],25,743,x),int(a.slots?.[i]?.[1],50,503,y),int(a.slots?.[i]?.[2],65,135,w)]);
  p.decorated=a.decorated===true;p.bike=a.bike===true;
  if(Array.isArray(a.posts))p.posts=a.posts.filter(x=>Number.isInteger(x)&&x>0&&x<=s.day).slice(-10);
  p.bal=s.cash;
  if(Array.isArray(a.moneyLog))p.moneyLog=a.moneyLog.filter(x=>Array.isArray(x)&&x.length===4&&Number.isInteger(x[0])&&Number.isInteger(x[1])&&Number.isFinite(x[2])&&typeof x[3]==='string').slice(0,40).map(x=>[x[0],x[1],x[2],x[3].slice(0,42)]);
 }
 function sync(s){
  let p=s.plus;
  if(p.bal!==s.cash){p.moneyLog.unshift([s.day,s.hour,s.cash-p.bal,s.logs[0]?.text||'余额变动']);p.moneyLog=p.moneyLog.slice(0,40);p.bal=s.cash}
 }
 function stats(s,m=0,h=0,d=0){
  let p=s.plus;for(let [k,n] of [['mood',m],['health',h],['stress',d]])p[k]=clamp(p[k]+n,0,100)
 }
 function after(s,id){
  let p=s.plus;
  if(['study','read','exam','review','paper'].includes(id))stats(s,0,0,id==='paper'?9:4);
  if(['work','sell','research','delegate','buy'].includes(id))stats(s,0,0,3);
  if(id==='work')p.work++;
  if(id==='eat')stats(s,4,5,-6);
  if(id==='rest')stats(s,3,0,-10);
  if(id==='sleep'){let n=p.stress>=70?12:0,rest=p.health>=75?5:0;stats(s,-(n?8:1),-2,-18);s.energy=clamp(95+rest-n,0,100);if(n)Engine.log(s,'最近压力有点高，今早少恢复了 12 点体力。')}
 }
 function spend(h,e,c=0){
  if(s.activeQuiz!==null)return false;
  if(s.hour+h>22||s.energy<e||s.cash<c){toast(s.cash<c?'资金不足，去食堂兼职可以赚取生活费。':'时间或体力不足，回宿舍休息一下。');return false}
  s.hour+=h;s.energy-=e;s.cash-=c;return true
 }
 function note(t){Engine.log(s,t);render();tone()}
 function curr(){return Life.years[s.life.year]+' · 第 '+s.day+' 天'}
 return {layout,sizes,def,copy,restore,clamp,sync,stats,after,spend,note,curr}
})();
