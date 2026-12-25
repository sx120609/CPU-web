const {plain,shortTime}=require('./ui')
const api=require('./api')
function submission(page,type,data){
  const signature=JSON.stringify(data)
  if(page.lastBody!==signature){
    page.lastBody=signature
    page.submissionId=type+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12)
  }
  return api.post(type==='topic'?'/topics':'/replies',{...data,submissionId:page.submissionId})
}
function resultText(r){
  const result=r.submissionResult
  if(r.blocked || (result && ['blocked_ai','failed'].includes(result.status))) throw Error(result && result.reason || '未通过审核，请修改后再提交')
  return result && result.status==='pending' || r.hidden ? '已提交审核' : '已发布'
}
function body(t){
  const raw=String(t.content||'')
  const pictures=[]
  const pattern=/!\[[^\]]*\]\(([^)\s]+)\)|<img[^>]+src=["']([^"']+)/gi
  let found
  while((found=pattern.exec(raw)) && pictures.length<9){
    const url=found[1]||found[2]
    const path=url.replace(/^https:\/\/(?:miniapp\.)?cputime\.cn\//i,'/')
    if(/^\/(?:uploads|api\/storage)\//.test(path) && !/\.\.|%2e|\\/i.test(path)) pictures.push(api.ORIGIN+path)
  }
  return {id:t.id,author:t.isAnonymous?(t.anonymousAlias||'匿名同学'):t.author && t.author.nickname || t.board && t.board.name || '同学',
    content:plain(raw),pictures,when:shortTime(t.createdAt),likeCount:t.likeCount||0,locked:!!t.locked}
}
module.exports={submission,resultText,body}
