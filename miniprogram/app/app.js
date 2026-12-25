const api = require('./lib/api')
App({
  onLaunch() {
    api.init()
    if (wx.getUpdateManager) {
      const manager = wx.getUpdateManager()
      manager.onUpdateReady(() => wx.showModal({title:'药大拾间已更新', content:'现在重启小程序？未保存的内容会丢失。', confirmText:'重启', success:r=>{ if(r.confirm) manager.applyUpdate() }}))
    }
  }
})
