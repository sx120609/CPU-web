const path = require('node:path')
const appDir=path.resolve(__dirname,'../app')
function runtime() {
  const store=new Map(), notices=[],app={}, requests=[]
  let next, current, size={windowWidth:390,windowHeight:712}
  const wx = global.wx={
    getWindowInfo:()=>size,
    getStorageSync:k=>store.has(k)?structuredClone(store.get(k)):'',
    setStorageSync:(k,v)=>store.set(k,structuredClone(v)),removeStorageSync:k=>store.delete(k),
    showToast:e=>notices.push(e.title),
    setNavigationBarTitle(){},navigateBack(){},switchTab(e){next=e.url},navigateTo(e){next=e.url},
    stopPullDownRefresh(){},reLaunch(){},showModal(){},showActionSheet(){},
    request(o){requests.push(o);if (!handler) throw Error('Unexpected request '+o.url);return handler(o)}
  }
  global.Page=p=>current=p
  global.getApp=()=>app
  global.getCurrentPages=()=>[{},{}]
  let handler
  const api=require('../app/lib/api')
  api.init()
  function mount(name,q={}) {
    const file=path.join(appDir,'pages',name,'index.js')
    delete require.cache[file];require(file)
    const p={...current,data:structuredClone(current.data),setData(patch,done){
      for(const [k,value] of Object.entries(patch)){
        const chain=k.replace(/\[(\d+)\]/g,'.$1').split('.')
        let root=this.data
        for(const key of chain.slice(0,-1))root=root[key]
        root[chain.at(-1)]=structuredClone(value)
      }
      if(done)done()
    }}
    p.onLoad({...q})
    return p
  }
  return {wx,store,api,notices,requests,mount,app,getNext:()=>next,
    size:(w,h)=>size={windowWidth:w,windowHeight:h},respond:f=>{handler=f}}
}
const result=(o,data,code=0,statusCode=200,message='')=>o.success({statusCode,data:{data,code,message}})
const tap=(dataset={},value)=>({currentTarget:{dataset},detail:{value}})
const login=(id=1)=>({siteToken:'test-site-'+id,jwxtToken:'test-school-'+id,user:{id,nickname:'同学'+id,schoolId:'cpu',studentSso:true}})
module.exports={runtime,result,tap,login,appDir}
