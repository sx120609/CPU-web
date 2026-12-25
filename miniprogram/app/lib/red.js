const api=require('./api')
const PATH='/services/red-resources'
const text=v=>typeof v==='string'?v.trim():''
const validSlug=v=>typeof v==='string'&&v.length<=80&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)
function day(value){
  const p=/^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value))
  return p?p[1]+'年'+Number(p[2])+'月'+Number(p[3])+'日':text(value)
}
const summary=x=>({slug:x.slug,title:text(x.title),summary:text(x.summary),category:text(x.category),day:day(x.publishedOn)})
// 只给普通 HTTPS 来源提供复制；带账号信息的地址只显示名称
function source(x){
  const url=text(x&&x.url),match=/^https:\/\/([^\s/?#@]+)(?:[/?#]\S*)?$/i.exec(url)
  return {name:text(x&&x.name) || (match?match[1]:''),url:match?url:'',host:match?match[1].replace(/^www\./,''):''}
}
// 公开内容，请求不带登录凭据
async function list(){
  const data=await api.read(PATH,{},{guest:true})
  return (data&&Array.isArray(data.items)?data.items:[]).filter(x=>x&&validSlug(x.slug)).map(summary)
}
async function detail(slug){
  const x=await api.read(PATH+'/'+slug,{},{guest:true})
  return {...summary(x),
    sections:(x.sections||[]).map((s,i)=>({key:i,heading:text(s.heading),paragraphs:(s.paragraphs||[]).map(text).filter(Boolean)})),
    sources:(x.sources||[]).map((s,i)=>({key:i,...source(s)})).filter(s=>s.name)}
}
module.exports={list,detail,validSlug}
