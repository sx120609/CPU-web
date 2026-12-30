const Track=(()=>{
 const names=['学术深造','自主创业','学生工作','职业实践','公益服务'];
 const subnames=['做调查、跟课题，在答辩中检验自己的想法。','从商赛的第一笔预算到开店、升级和实习。','参加竞选、分配工作，亲手办一场校庆活动。','做一份简历，练面试，完成企业实习。','参加志愿活动，从需求访谈做到社区评估。'];
 const marks=['book','shop','friends','diary','sprout'];
 const titles=[['参与课题组','完成研究汇报'],['校园商赛','药店实习'],['竞选学生干部','统筹校庆活动'],['求职模拟面试','实习转正考核'],['志愿项目策划','社区项目评估']];
 const chapters=[
 [
 ['社团说同学不喜欢早八。去哪里收集证据？','只问经常迟到的人','分专业和年级抽样',1,'尽量覆盖不同作息和专业，减少选择偏差。'],
 ['图书馆延长开放后，到馆人数增加了。能直接下结论吗？','排除期末周等因素再比较','可以，人数就是证据',0,'时间先后并不一定说明因果。'],
 ['有几条测量值离平均值很远，怎么处理？','直接删除','核查来源并记录处理理由',1,'异常也可能反映了真实差异。']
 ],[
 ['两家店的面积相差一倍，比较经营效率时先看什么？','单位面积销售额','收银台数量',0,'先统一比较口径。'],
 ['论文引用了同学整理的图表，要怎么做？','换个颜色直接用','确认授权并注明出处',1,'图片和数据也需要说明来源。'],
 ['听众发现研究只覆盖一所学校。','说明样本局限和后续研究计划','删掉学校名称',0,'明确适用范围能让结论更可靠。']
 ],null,null,[
 ['准备竞选班委。第一步你会做什么？','先收集同学最想解决的事','承诺所有人都能拿奖',0,'可兑现的目标比空泛承诺更可靠。'],
 ['迎新现场有三个小组都在发地图。','继续增派人手','明确组长和分工，协调补位',1,'先找出重复劳动和缺口。'],
 ['两个部门的活动同时占用报告厅。','查预约顺序并协商备选场地','等当天再处理',0,'协调资源是组织工作的关键。']
 ],[
 ['校庆活动需要审批。应先确定什么？','流程、责任人和时间表','先印五百张海报',0,'确定范围和时间能减少返工。'],
 ['志愿者临时请假，签到台排起长队。','责备请假的人','启用备用排班并开放分流点',1,'及时调整分工能缓解拥堵。'],
 ['怎样判断活动办得怎么样？','只看报名人数','对照目标看实际参与、反馈与成本',1,'需要综合评价活动效果。']
 ],[
 ['面试官请你介绍一次团队协作。','介绍目标、个人行动和结果','只说自己很擅长合作',0,'具体的行动比形容词更有说服力。'],
 ['简历里的增长率没有原始数据支持。','用可核实的成果替代','保留，显得专业',0,'清楚界定自己的贡献。'],
 ['收到两个互相冲突的任务。','只做自己喜欢的','说明冲突，确认优先顺序',1,'沟通截止时间和任务影响。']
 ],[
 ['明天要交调研报告，数据口径却不统一。','先统一口径并保留原表','直接相加',0,'先把数据定义对齐。'],
 ['主管要求你复盘一个未达标项目。','只展示最好看的指标','说明差距、原因和下一步试验',1,'复盘需要能执行的改进措施。'],
 ['同事接手你的工作时最需要什么？','只有最终截图','清晰的流程、文件位置和待办清单',1,'交接要让人能延续工作。']
 ],[
 ['给社区老人设计手机课堂。先做什么？','先问他们最常遇到的困难','直接讲最复杂的软件',0,'从实际需求出发安排内容。'],
 ['要把活动合影公开展示。','默认大家同意','说明用途并征得参与者同意',1,'参加活动不代表同意公开照片。'],
 ['场地容纳人数有限。','分时预约并留出无障碍座位','只接待最早到的人',0,'让有不同需求的人都能参与。']
 ],[
 ['活动结束后收集反馈。','只采访主办方','让参加者匿名表达意见',1,'减少人情压力带来的偏差。'],
 ['公益项目只有一笔小额经费。','列明预算和实际去向','活动结束后凭记忆汇总',0,'清楚记录收支有助于监督。'],
 ['如何判断手机课堂有没有用？','数发出了多少传单','观察学员能否独立完成操作',1,'成效应与项目目标一致。']
 ]];
 const episode=a=>a.plus.focus*2+a.life.year-1;
 function tasks(a){
  let l=a.life,p=a.plus,i=p.focus,y=l.year;
  if(y!==1&&y!==2)return null;
  if(i===1)return null;
  if(i<0)return [['选一个发展方向',0,1,'choosePath']];
  let rel=l.bond.filter(x=>x>=2).length,done=a.units.reduce((t,b)=>t+b,0);
  let goals=[
   [['累计学习章节',done,8,'class'],['期中最高分',Math.max(0,...a.scores.map(x=>x[0])),70,'class']],
   [],
   [['社团活动次数',l.visits,2,'clubs'],['熟悉两位伙伴',rel,2,'peers']],
   [['解锁课程能力',Life.skills.filter((_,k)=>Life.skill(a,k)).length,2,'skills'],['兼职或实习次数',p.work,2,'partJob']],
   [['累计志愿服务',p.vol,2,'toVol'],['累计志愿服务',p.vol,4,'toVol']]
  ][i];
  let row=[goals[y-1],[titles[i][y-1],p.progress[episode(a)],3,'takePath']];
  if(i===2&&y===2)row.unshift(['活动执行次数',l.visits,4,'clubs']);
  if(i===4&&y===2)row.unshift(['校园声誉',a.rep,12,'toVol']);
  return row
 }
 function name(a=s){let k=a.plus.focus;return k<0?'自由探索':names[k]}
 function routeBtn(){let i=s.plus.focus;return button('choosePath',icon(i<0?'compass':marks[i])+'　'+(i<0?'选择发展方向':name()+'　·　查看或切换')+icon('right'),'','trackBtn')}
 function choose(){
  pop('我的大学 · 发展方向','<p class="muted">大一适应校园，大二和大三按方向实践，大四完成考试和答辩。大四前可以换方向，任务进度和年级都会保留。</p>'+
   names.map((n,i)=>button('pathInfo',icon(marks[i])+'<span><b>'+n+'</b><small>'+subnames[i]+'</small></span>'+(s.plus.focus===i?'<b class="seal">当前</b>':icon('right')),i,'pathOption')).join('')+button('road','返回成长手册'))
 }
 function info(i){
  let a={...s,plus:{...s.plus,focus:i}};
  pop(names[i],'<img class="cover" alt="" src="'+ASSETS.chapters[[3,1,0,2,0][i]]+'">'+subnames[i]+[1,2].map(j=>sub(Life.years[j]+'实践')+Life.tasks({...a,life:{...a.life,year:j}}).slice(1).map(t=>'<div class="lineapart"><span>'+t[0]+'</span><b>'+Math.min(t[1],t[2])+' / '+t[2]+'</b></div>').join('')).join('')+notice(i===1?'这个方向需要开店，其余方向都可以不开店毕业。':'本方向无需开店。你仍可以自由经营模拟药店。')+(s.life.year<3?button('pathSet',s.plus.focus===i?'继续本方向':'选择'+names[i],i,'primary'):notice('进入大四后，发展方向已确定。'))+button('choosePath','比较其他方向'))
 }
 function task(){
  let z=episode(s),n=s.plus.progress[z],qs=chapters[z];if(s.life.year<1||s.life.year>2||!qs)return choose();
  if(n>=3)return pop('实践已完成',notice(titles[s.plus.focus][s.life.year-1]+' · 3 / 3')+button('road','返回成长手册'));
  let q=qs[n];
  pop(titles[s.plus.focus][s.life.year-1]+' · '+(n+1)+' / 3','<p class="question">'+q[0]+'</p>'+[0,1].map(j=>button('answerPath',q[j+1],j,'opt')).join('')+'<small>1 小时 · 体力 −5。答错可重试，三关完成获得 ¥200。</small>'+button('road','稍后继续'))
 }
 function answer(i){
  let z=episode(s),p=s.plus,n=p.progress[z],q=chapters[z]?.[n];if(!q||!NX.spend(1,5))return;
  let ok=q[3]===i;if(ok)p.progress[z]++;
  let end=p.progress[z]===3;if(end){s.cash+=200;s.rep=Math.min(100,s.rep+3)}
  NX.note(name()+' · '+(end?'完成项目，获得 ¥200，声誉 +3':ok?'实践进度 '+(n+1)+' / 3':'回顾实践案例'));
  pop(ok?'实践通过':'再考虑一下',notice(q[4])+(end?'<p>项目完成，获得 ¥200 和 3 点声誉。</p>':button('takePath',ok?'下一关':'重试','','primary'))+button('road','返回成长手册'))
 }
 function handle(k,i){
  if(k==='choosePath')choose();
  else if(k==='pathInfo')info(i);
  else if(k==='pathSet'){if(s.life.year>=3)return true;s.plus.focus=i;NX.note('选择发展方向 · '+names[i]);Story.handler('road');toast('已选择'+names[i]+'，随时可以切换。')}
  else if(k==='takePath')task();
  else if(k==='answerPath')answer(i);
  else if(k==='partJob')travel('canteen');
  else if(k==='toVol')Park.visit(3);
  else return false;
  return true
 }
 function target(){let y=s.life.year,i=s.plus.focus;return y===1||y===2?i<0?'选择你的方向':titles[i][y-1]:Life.themes[y]}
 function activeHome(){
  let l=s.life,a=Life.tasks(s),n=a.filter(t=>t[1]>=t[2]).length,d=a.find(t=>t[1]<t[2]);
  if(!s.studyCount&&s.credits===0&&l.year===0)return '';
  if(s.plus.focus===1&&l.year===1&&!s.open&&s.quest===2)return '';
  let busy=s.hour>=21||s.energy<6,title=l.year===4?Life.exits[l.career]:target(),txt=l.year===4?'继续体验其他结局。':d?'下一步 · '+d[0]:'本学年任务已完成。';
  return '<section class="mission">'+Cast.guide()+'<div class="eyebrow">'+icon('star')+' '+name()+' '+(a.length?n+' / '+a.length:'')+'</div><h2 style="max-width:67%">'+title+'</h2><p>'+(busy?'回宿舍歇一歇吧。':txt)+'</p>'+(busy?button('go','回宿舍','dorm','primary'):button('road','查看成长手册'+icon('arrow'),'','primary'))+'</section>'
 }
 return {name,routeBtn,handle,tasks,activeHome,target,names}
})();
