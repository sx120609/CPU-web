// 游戏页最先执行的一段，由 import-cpu-life.mjs 放进页面。外层页面见 CpuLife.vue。
(function () {
  "use strict";
  var SITE_PATH = "/services/tools/yaoda-can-fly/cpu-life";
  var SAVE_KEY = "yaoda-life.portable.v1";
  var host = null;
  try {
    if (window.parent !== window) host = window.parent.__cpuLifeHost || null;
  } catch (_) {
    host = null;
  }
  if (!host) {
    // 直接打开了 iframe 里的地址：回到站内页面。
    window.location.replace(SITE_PATH + window.location.hash);
    host = { scope: "guest", closed: true, changed: function () {} };
  }

  // 图片经 CDN 跨域返回，不带 crossOrigin 的话画到画布上就不能再导出照片。
  var NativeImage = window.Image;
  window.Image = function (width, height) {
    var image = new NativeImage(width, height);
    image.crossOrigin = "anonymous";
    return image;
  };
  window.Image.prototype = NativeImage.prototype;
  var createElement = document.createElement;
  document.createElement = function (name) {
    var element = createElement.apply(document, arguments);
    if (String(name).toLowerCase() === "img") element.crossOrigin = "anonymous";
    return element;
  };

  // 存储键按账号分开，同一台设备换人登录互不影响。
  var prefix = "cpu-web:cpu-life:v5:" + host.scope + ":";
  window.HostStore = {
    getItem: function (key) {
      return window.localStorage.getItem(prefix + key);
    },
    setItem: function (key, value) {
      // 换账号或换存档时，旧页面收尾的那次保存不能盖掉新进度。
      if (host.closed) return;
      try {
        window.localStorage.setItem(prefix + key, value);
      } finally {
        // 本机写不进去时，登录用户仍能存云端。
        if (key === SAVE_KEY) host.changed(String(value));
      }
    },
    removeItem: function (key) {
      window.localStorage.removeItem(prefix + key);
    },
  };
  window.HostPage = window.location.origin + SITE_PATH;
})();
