const fs = require('node:fs')
const pages = {
  schedule:'课表', home:'药大拾间', academic:'教务', services:'校园服务', me:'我的', login:'账号登录',
  record:'教务查询', agenda:'我的日程', contacts:'部门联系', feed:'校园动态', article:'详情', lost:'失物招领',
  electricity:'宿舍电费', messages:'消息中心', share:'共享课表', legal:'关于药大拾间',
  courses:'课程点评', compose:'发布主题', settings:'显示设置', calendar:'教学周历', service:'服务详情',
  redlist:'红色资源', redread:'红色资源'
}
const tabs = [
  ['home','首页','house'], ['academic','教务','graduation-cap'], ['schedule','课表','calendar-days'],
  ['services','服务','layout-grid'], ['me','我的','user-round']
]
const themes = {
  light:{bg:'#f4f7f7',ink:'#1c292c',head:'#ffffff',text:'black',line:'white',muted:'#76828c',accent:'#0f8879'},
  dark:{bg:'#11191b',ink:'#edf8f7',head:'#182325',text:'white',line:'black',muted:'#a4b5b6',accent:'#5ce0c5'}
}
const json = (file, value) => fs.writeFileSync('app/'+file+'.json',JSON.stringify(value,null,2)+'\n')
const path = name=>'pages/'+name+'/index'
json('app',{
  pages: Object.keys(pages).map(path),
  window: {navigationBarTitleText:'药大拾间', backgroundColor:'@bg',navigationBarBackgroundColor:'@head',
    navigationBarTextStyle:'@text',pageOrientation:'portrait', enablePullDownRefresh:false},
  resizable:true,darkmode:true,themeLocation:'theme.json',sitemapLocation:'sitemap.json',style:'v2',
  networkTimeout: { request: 96000 },
  tabBar: { color:'@muted',selectedColor:'@accent',borderStyle:'@line',backgroundColor:'@head',
    list: tabs.map(([id,text,icon])=>({pagePath:path(id),text,iconPath:'assets/'+icon+'-off.png',selectedIconPath:'assets/'+icon+'.png'})) }
})
json('theme',themes)
json('sitemap',{rules:[{action:'disallow',page:'*'}]})
for (const [name,title] of Object.entries(pages)) {
  fs.mkdirSync('app/pages/'+name,{recursive:true})
  const enablePullDownRefresh=!['login','legal','settings','compose','service','share'].includes(name)
  json(path(name),{navigationBarTitleText:title,enablePullDownRefresh})
  if (!fs.existsSync('app/'+path(name)+'.wxss')) fs.writeFileSync('app/'+path(name)+'.wxss','')
}
