const {page}=require('../../lib/ui')
const docs=require('../../lib/legal')
const titles={privacy:'隐私政策',terms:'用户协议',about:'关于我们','community-rules':'社区治理规则'}
page({
  data:{items:[],kind:''},
  load({kind}){
    if(!Object.hasOwnProperty.call(titles,kind))kind='about'
    wx.setNavigationBarTitle({title:titles[kind]})
    this.setData({items:docs[kind].map((text,index)=>({text,index})),kind})
  }
})
