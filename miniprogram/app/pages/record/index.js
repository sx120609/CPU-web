const api=require('../../lib/api')
const {page,today,toast}=require('../../lib/ui')
const {records}=require('../../lib/catalog')
const {results}=require('../../lib/records')
const indirect=['level-exams','free-rooms','term-courses','textbooks']
page({
  academicPage:true,
  data:{rows:[],stats:[],hint:'',terms:[],slots:[],slot:0,term:0,date:'',keyword:'',limit:40,loaded:false,downloading:false},
  load({kind}){
    const record=records.find(r=>r.kind===kind && r.page==='record')||records[0]
    wx.setNavigationBarTitle({title:record.title})
    this.setData({date:today(),kind:record.kind,title:record.title})
  },
  clear(){this.clearPDF();this.raw=null;this.rows=[];this.setData({date:today(),count:0})},
  unload(){this.clearPDF()},
  clearPDF(){
    api.discardDocument(this.filePath)
    this.filePath=null
  },
  pdf(){
    if(this.data.downloading || !api.academic())return
    const rev=api.revision()
    wx.showActionSheet({itemList:['预览中文电子成绩单','预览英文电子成绩单','预览教务导出的成绩单'],success:async r=>{
      if(rev!==api.revision() || !this.active || this.data.downloading)return
      this.setData({downloading:true})
      try{
        const path=await api.transcript(['ecert-zh','ecert-en','jwxt'][r.tapIndex])
        if(rev!==api.revision() || !this.active || !api.academic())return api.discardDocument(path)
        this.clearPDF()
        this.filePath=path
        wx.openDocument({filePath:path,fileType:'pdf',showMenu:false,fail:()=>{
          this.clearPDF()
          toast('当前微信版本无法打开成绩单')
        }})
      }catch(e){if(this.active)toast(e.message)}
      finally{if(this.active)this.setData({downloading:false})}
    }})
  },
  show(force){
    if(this.filePath)this.clearPDF()
    if(this.data.downloading)this.setData({downloading:false})
    if(!api.academic())return
    if(this.data.loaded && !force)return
    return this.fetch(!!force)
  },
  fetch(force){
    return this.run(async current=>{
      const {kind,terms,term,date}=this.data
      const query={}
      if(terms[term] && terms[term].value)query.semester=terms[term].value
      if(kind==='free-rooms')query.date=date
      const via=indirect.includes(kind)
      if(via)query.kind=kind
      if(force)query.refresh='1'
      const raw=(await api.read('/jwxt/'+(via?'records':kind),query,{timeout:55000})).parsed
      if(!current())return
      if(!raw)throw Error('教务未返回有效数据')
      this.raw=raw
      const choices=(raw.semesters||[]).filter(x=>x.value!==undefined)
      const semester=query.semester||raw.currentSemester||raw.semester
      const selected=choices.findIndex(x=>semester ? x.value===semester : x.current)
      if(selected<0 && choices.length)choices.unshift({label:'教务默认',value:''})
      const opts=results(kind,raw,0)
      this.rows=opts.rows
      return {...opts,stats:opts.stats.map(([label,value])=>({label,value})),slot:0,term:Math.max(0,selected),terms:choices,loaded:true,...this.filtered()}
    })
  },
  filtered(){
    const q=this.data.keyword.trim().toLowerCase()
    const items=q?this.rows.filter(r=>(r.name+' '+r.subtitle+' '+r.detail).toLowerCase().includes(q)):this.rows
    return {rows:items.slice(0,this.data.limit),count:items.length}
  },
  search(e){this.setData({keyword:e.detail.value,limit:40});if(this.rows)this.setData(this.filtered())},
  more(){this.setData({limit:this.data.limit+40});this.setData(this.filtered())},
  slot(e){
    const slot=Number(e.detail.value)
    this.rows=results(this.data.kind,this.raw,slot).rows
    this.setData({slot,...this.filtered()})
  },
  change(e){
    this.rows=[]
    const key=e.currentTarget.dataset.key
    this.setData({[key]:key==='term'?Number(e.detail.value):e.detail.value,loaded:false,rows:[],slots:[],stats:[],hint:'',limit:40})
    return this.fetch(false)
  }
})
