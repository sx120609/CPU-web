<template>
  <div class="pharmacy-wechat">
    <a
      class="article"
      :href="account.url"
      :target="target"
      rel="noopener noreferrer"
      referrerpolicy="no-referrer"
      :aria-label="'打开' + account.name + '的微信文章'"
    >
      <span class="tile"><AppIcon :name="account.icon" /></span>
      <span class="copy">
        <b>{{ account.name }}</b>
        <small>阅读公众号文章 <el-icon aria-hidden="true"><TopRight /></el-icon></small>
      </span>
    </a>
    <button
      class="qr-button"
      type="button"
      data-cpu-button="surface"
      aria-haspopup="dialog"
      :aria-label="'查看' + account.name + '公众号二维码'"
      @click="pharmacyQrOpen = true"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 13v4h4v4m3-8v4m-8 4h2m3-8h-1m4 8h1" />
      </svg>
      二维码
    </button>

    <el-dialog
      v-model="pharmacyQrOpen" :title="account.name" width="min(360px, 92vw)"
      modal-class="cpu-overlay-above-native-bar" append-to-body align-center @open="imageFailed = false"
    >
      <div class="qr-body">
        <img v-if="!imageFailed" :src="account.wechatQr" :alt="account.name + '公众号二维码'"
          width="205" height="205" @error="imageFailed = true" />
        <p v-else>二维码加载失败，请在微信搜索“{{ account.name }}”。</p>
        <p v-if="!imageFailed">用微信扫一扫，或在微信中长按识别二维码。</p>
        <p v-if="!imageFailed">也可以在微信中搜索“<strong>{{ account.name }}</strong>”。</p>
      </div>
      <template #footer>
        <el-button @click="copyName">复制名称</el-button>
        <a class="read-link" :href="account.url" :target="target" rel="noopener noreferrer" referrerpolicy="no-referrer">阅读文章</a>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { TopRight } from "@element-plus/icons-vue";
import { ElMessage } from "element-plus";
import AppIcon from "@/components/common/AppIcon.vue";
import { isAndroidNativeApp, isFlutterNativeShell, isIosOrHarmonyNativeApp } from "@/utils/clientInfo";
import { copyText } from "@/utils/userGroup";
import { isWechatBrowser } from "@/utils/wechatBridge";
import { PHARMACY_WECHAT as account } from "../../../../../server/src/shared/pharmacyWechat";
import { useInjectedServicesPage } from "../servicesPage";

const { pharmacyQrOpen } = useInjectedServicesPage();
const imageFailed = ref(false);
// 微信和移动 WebView 由当前页面的导航处理器接收链接，不依赖弹窗或自定义协议。
const target = isWechatBrowser() || isAndroidNativeApp() || isIosOrHarmonyNativeApp() || isFlutterNativeShell()
  ? "_self" : "_blank";

async function copyName() {
  try {
    await copyText(account.name);
    ElMessage.success("已复制公众号名称");
  } catch {
    ElMessage.warning("请长按名称手动复制");
  }
}
</script>

<style scoped>
.pharmacy-wechat {
  display: flex; min-width: 0; align-items: center; gap: 8px; padding-right: 12px;
  background: var(--cpu-card); color: var(--cpu-text); border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l); box-shadow: var(--cpu-shadow-sm);
}
.article {
  display: flex; min-width: 0; align-self: stretch; flex: 1; align-items: center; gap: 12px;
  padding: 12px 0 12px 14px; text-decoration: none; color: inherit; border-radius: var(--cpu-radius-l);
}
.tile {
  display: grid; flex: none; place-items: center; width: 42px; height: 42px;
  color: var(--cpu-success); background: color-mix(in srgb, var(--cpu-success) 12%, var(--cpu-card));
  font-size: 22px; border-radius: var(--cpu-radius-m);
}
.copy { display: flex; flex-direction: column; min-width: 0; gap: 3px; }
.copy b { display: flex; align-items: center; gap: 5px; font-size: var(--cpu-fs-m); font-weight: 600; }
.copy small .el-icon { vertical-align: middle; font-size: 13px; }
.copy small { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.qr-button, .read-link {
  display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; padding: 0 12px; font: inherit; font-size: var(--cpu-fs-s); font-weight: 500;
  background: var(--cpu-primary-soft); color: var(--cpu-primary); border: 0; border-radius: var(--cpu-radius-m);
  cursor: pointer; text-decoration: none; white-space: nowrap;
}
.read-link { margin-left: 10px; vertical-align: middle; }
.pharmacy-wechat :focus-visible, .read-link:focus-visible { outline: 2px solid var(--cpu-primary); outline-offset: 2px; }
.qr-body { display: grid; place-items: center; gap: 6px; text-align: center; }
.qr-body img { width: min(205px, 100%); height: auto; background: white; border-radius: 12px; -webkit-touch-callout: default; }
.qr-body p { margin: 0; line-height: 1.6; color: var(--cpu-text-secondary); }
.qr-body strong { user-select: text; color: var(--cpu-text); }
@media (hover:hover) {
  .article:hover b, .read-link:hover, .qr-button:hover { color: var(--cpu-primary); text-decoration: underline; }
}
@media (max-width: 480px) {
  .article { padding-left: 12px; gap: 9px; }
  .tile { width: 38px; height: 38px; }
  .qr-button { padding: 0 9px; }
}
</style>
