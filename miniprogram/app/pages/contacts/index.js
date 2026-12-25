const {page,copy,dataset}=require('../../lib/ui')
const api=require('../../lib/api')
page({
  data:{queryText:'',list:[],total:0,campus:0,campuses:['所有校区'],category:0,categories:['所有类别'],loaded:false},
  show(){return this.search()},
  input(e){this.setData({queryText:e.detail.value})},
  select(e){this.setData({[dataset(e).key]:Number(e.detail.value)});return this.search()},
  more(){return this.search(true)},
  search(more){
    const previous=more===true?this.data.list:[]
    if(!previous.length)this.setData({list:[],loaded:false})
    return this.run(async()=>{
      const {queryText,campus,campuses,category,categories}=this.data
      const q={q:queryText.trim(),offset:previous.length,limit:20}
      if(campus)q.campus=campuses[campus]
      if(category)q.category=categories[category]
      const r=await api.read('/tools/department-contacts',q)
      const options=['所有校区',...r.campuses],groups=['所有类别',...r.categories]
      const list=previous.concat(r.contacts.map(c=>({id:c.id,department:c.department,office:c.office,purpose:c.purpose,
        address:[c.campus,c.address].filter(Boolean).join(' · '),phones:c.phones.map(x=>x.number),emails:c.emails,hours:c.serviceHours})))
      return {campuses:options,categories:groups,category:Math.max(0,groups.indexOf(q.category)),campus:Math.max(0,options.indexOf(q.campus)),list,total:r.total,loaded:true}
    })
  },
  number(e){
    const number=dataset(e).number
    wx.showActionSheet({itemList:['拨打电话','复制电话号码'],success:r=>{
      if(r.tapIndex===1)return copy(number)
      const tel=number.replace(/[\s()-]/g,'')
      if(!/^\+?\d{5,15}$/.test(tel))return copy(number)
      wx.makePhoneCall({phoneNumber:tel})
    }})
  }
})
