const api=require('../../lib/api')
const {page,toast}=require('../../lib/ui')
const {mine,info}=require('../../lib/catalog')
page({
  data:{mine,info,pending:'',renaming:false},
  show(){
    if(!api.profile()) return
    return this.run(async()=>{
      const user=await api.read('/user/me')
      api.updateProfile(user)
      return {user:api.profile(),pending:user.nicknameReview && user.nicknameReview.pendingNickname || ''}
    })
  },
  rename(){
    wx.showModal({title:'修改昵称',editable:true,placeholderText:'输入 2 至 20 个字符',confirmText:'提交审核',
      success:async r=>{
        if(!r.confirm || this.data.renaming) return
        const nickname=(r.content || '').trim()
        if(Array.from(nickname).length<2 || Array.from(nickname).length>20) return toast('昵称需为 2 至 20 个字符')
        this.setData({renaming:true})
        try {
          const result=await api.post('/user/mini-program/profile',{nickname})
          api.updateProfile(result)
          this.setData({user:api.profile(),pending:result.nicknameReview && result.nicknameReview.pendingNickname || ''})
          toast(this.data.pending?'昵称已提交审核':'资料已同步')
        } catch(e){toast(e.status===404?'资料同步尚未上线':e.message)}
        finally{this.setData({renaming:false})}
      }})
  },
  logout(){
    wx.showModal({title:'退出药大拾间？',content:'清除此设备上的登录凭据和课表缓存。云端日程不受影响。',confirmText:'退出',
      success:r=>{if(r.confirm){api.logout();wx.reLaunch({url:'/pages/me/index'})}}})
  }
})
