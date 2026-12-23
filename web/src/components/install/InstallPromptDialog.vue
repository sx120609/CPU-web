<template>
  <el-dialog
    v-model="open"
    :title="title"
    :width="dialogWidth"
    align-center
    append-to-body
    :close-on-click-modal="false"
    class="install-dialog"
  >
    <!-- 已安装 / App 内打开：理论上根本看不到这个组件，但保险起见 -->
    <div v-if="isStandalone || isNativeApp" class="content">
      <p class="muted">当前已经在独立应用环境中打开。</p>
    </div>

    <!-- 微信 / QQ 内置浏览器：先引导外部浏览器 -->
    <div v-else-if="inAppBrowser.isInApp" class="content">
      <p>
        检测到当前可能在 <b>{{ inAppBrowser.label }}</b> 内打开。
        内置浏览器通常不支持完整的添加桌面或安装流程。
      </p>
      <ul class="bullets">
        <li>请点击右上角菜单</li>
        <li>选择“在浏览器打开”或“用默认浏览器打开”</li>
        <li>进入外部浏览器后，再按页面提示继续</li>
      </ul>
    </div>

    <div v-else-if="platform === 'harmony'" class="content">
      <p>建议前往华为应用市场安装 <b>{{ site.brandName }}鸿蒙原生版</b>。</p>
      <ul class="bullets">
        <li>打开应用详情页，按应用市场提示完成安装</li>
        <li>登录原有账号即可使用，后续通过应用市场更新</li>
      </ul>
      <p class="muted">支持的系统版本以华为应用市场详情页为准。</p>
    </div>

    <!-- Android 普通浏览器：优先提供 APK -->
    <div v-else-if="platform === 'android'" class="content">
      <p>建议安装 <b>{{ site.brandName }} Android 原生客户端</b>，支持 Android 8.0 及以上的手机、平板。</p>
      <p class="migration-note">若手机里还保留 2.x 旧版，确认新版可用后可手动卸载旧版。</p>
      <ul class="bullets">
        <li>原生周／日课表，支持课程编辑、离线查看和桌面小组件</li>
        <li>可自定义主题与背景、分享课表文本或导出日历</li>
        <li>教务、服务等栏目与网站同步，支持站内消息和应用内更新</li>
        <li>下载完成后打开 APK，按系统提示安装</li>
      </ul>
      <p class="muted">如果系统提示“未知来源”，需要允许当前浏览器安装应用。</p>
    </div>

    <!-- iOS 优先推荐原生客户端，保留主屏幕兼容版入口；系统过旧时直接给出主屏幕步骤。 -->
    <div v-else-if="platform === 'ios'" class="content">
      <template v-if="iosAppInstallable">
        <p><b>{{ site.brandName }} iOS 原生版已上线</b>，推荐前往 App Store 下载。</p>
        <p class="muted">登录原有账号即可使用；需要 iOS / iPadOS {{ IOS_APP_MIN_MAJOR_VERSION }}.0 或更高版本。</p>
        <p class="muted">iOS 15–16 使用网页兼容界面，原生课表与小组件需 iOS 17 或更高版本。</p>
      </template>
      <p v-else class="muted">iOS 原生版需要 iOS / iPadOS {{ IOS_APP_MIN_MAJOR_VERSION }}.0 或更高版本，当前系统可继续使用 Safari 主屏幕版。</p>
      <details class="home-screen-steps" :open="!iosAppInstallable">
        <summary>
          {{ iosAppInstallable ? "继续使用 Safari 主屏幕版" : "添加 Safari 主屏幕版" }}
          <AppIcon name="arrow-down" />
        </summary>
        <p>{{ iosAppInstallable ? "也可" : "" }}通过 Safari 分享菜单添加到主屏幕：</p>
        <!-- iPad Safari has no bottom toolbar: the share button sits in the top bar, right of the address field. -->
        <ol v-if="isIpad" class="steps">
          <li>
            <span class="num">1</span>
            <span class="step-text">
              点击顶部地址栏右侧的 <strong>共享按钮</strong>
              <svg class="ic" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 1.5l3 3-1 1-1.3-1.3V10H7.3V4.2L6 5.5l-1-1z" fill="currentColor"/>
                <path d="M3 7h2v6h6V7h2v8H3z" fill="currentColor"/>
              </svg>
              <span class="step-hint">（若未显示，先点地址栏中的 <strong>「…」</strong>）</span>
            </span>
          </li>
          <li>
            <span class="num">2</span>
            <span class="step-text">选择 <strong>「添加到主屏幕」</strong></span>
          </li>
          <li>
            <span class="num">3</span>
            <span class="step-text">确认名称后点击 <strong>「添加」</strong></span>
          </li>
        </ol>
        <ol v-else class="steps">
          <li>
            <span class="num">1</span>
            <span class="step-text">
              点击右下角 <strong>三个点</strong>，再点 <strong>共享按钮</strong>
              <svg class="ic" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 1.5l3 3-1 1-1.3-1.3V10H7.3V4.2L6 5.5l-1-1z" fill="currentColor"/>
                <path d="M3 7h2v6h6V7h2v8H3z" fill="currentColor"/>
              </svg>
            </span>
          </li>
          <li>
            <span class="num">2</span>
            <span class="step-text">选择 <strong>「查看更多」</strong></span>
          </li>
          <li>
            <span class="num">3</span>
            <span class="step-text">选择 <strong>「添加到主屏幕」</strong></span>
          </li>
        </ol>
        <p class="muted">请使用 Safari 浏览器；微信/QQ 等内置浏览器不支持添加到主屏幕。</p>
      </details>
    </div>

    <!-- 桌面浏览器：只提供原生桌面客户端，不再展示 PWA，避免用户选错。 -->
    <div v-else class="content">
      <DesktopClientDownloadCard
        v-if="desktopDownloadPlatform"
        :platform="desktopDownloadPlatform"
      />
      <div v-else class="desktop-unsupported">
        <strong>当前桌面系统暂未提供客户端</strong>
        <p>桌面客户端目前支持 Windows 10/11 64 位，以及 Apple Silicon（M 芯片）macOS。</p>
      </div>
    </div>

    <p v-if="!isStandalone && !isNativeApp && userGroupQq" class="support-note">
      仍有疑问，建议
      <button data-cpu-button="text" type="button" @click="openUserGroup">加入用户 QQ 群 {{ userGroupQq }}</button>
      咨询。
    </p>

    <template #footer>
      <div class="footer cpu-button-row">
        <a v-if="platform === 'harmony' && !isNativeApp && !inAppBrowser.isInApp" data-cpu-button="primary" class="ios-store-link" :href="HARMONY_APP_STORE_URL" target="_blank" rel="noopener noreferrer" @click="dismissDialog">在华为应用市场下载</a>
        <a v-if="platform === 'ios' && iosAppInstallable && !isNativeApp && !inAppBrowser.isInApp" data-cpu-button="primary" class="ios-store-link" :href="IOS_APP_STORE_URL" target="_blank" rel="noopener noreferrer" @click="dismissDialog">在 App Store 下载</a>
        <el-button
          v-if="canDownloadAndroidApk"
          :type="deferredPrompt && platform !== 'android' ? 'default' : 'primary'"
          size="default"
          @click="downloadApk"
        >
          下载 Android 客户端
        </el-button>
        <el-button
          v-else-if="deferredPrompt && platform !== 'desktop' && platform !== 'harmony'"
          type="primary"
          size="default"
          @click="installNow"
        >
          添加到主屏幕
        </el-button>
        <el-button size="default" @click="dismissDialog">
          {{ deferredPrompt && platform !== "desktop" && platform !== "harmony" ? "稍后" : "我知道了" }}
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import AppIcon from "@/components/common/AppIcon.vue";
import DesktopClientDownloadCard from "@/components/install/DesktopClientDownloadCard.vue";
import { detectInAppBrowser } from "@/utils/inAppBrowser";
import { openUserGroup, useUserGroupQq } from "@/utils/userGroup";
import { useSiteStore } from "@/stores/site";
const userGroupQq = useUserGroupQq();
const site = useSiteStore();
import {
  ANDROID_APP_DOWNLOAD_URL,
  IOS_APP_MIN_MAJOR_VERSION,
  IOS_APP_STORE_URL,
  HARMONY_APP_STORE_URL,
  canInstallIosNativeApp,
  isDesktopNativeApp,
  isFlutterNativeShell,
  isIosNativeApp,
  isLikelyAndroidDevice,
  isLikelyHarmonyDevice,
  isLikelyIosDevice,
  isLikelyIpadDevice,
} from "@/utils/clientInfo";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const APK_DOWNLOAD_URL = ANDROID_APP_DOWNLOAD_URL;

const open = ref(false);
const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null);
const isStandalone = ref(false);
const isNativeApp = ref(false);
const inAppBrowser = computed(() => detectInAppBrowser());
let disposed = false;

const platform = computed<"ios" | "android" | "harmony" | "desktop">(() => {
  if (isLikelyHarmonyDevice()) return "harmony";
  // Shared iOS check: also covers desktop-class iPadOS Safari, whose UA claims Macintosh.
  if (isLikelyIosDevice()) return "ios";
  if (isLikelyAndroidDevice()) return "android";
  return "desktop";
});
const desktopDownloadPlatform = computed<"windows" | "macos" | null>(() => {
  // An iPad is never offered the Windows / macOS client.
  if (isLikelyIosDevice()) return null;
  const ua = navigator.userAgent.toLowerCase();
  const looksLikeDesktopMac = ua.includes("mac") && navigator.maxTouchPoints <= 1;
  if (looksLikeDesktopMac) return "macos";
  if (ua.includes("windows")) return "windows";
  return null;
});

const iosAppInstallable = computed(() => canInstallIosNativeApp());
// The UA and screen size do not change during a visit, so a constant is enough.
const isIpad = isLikelyIpadDevice();

const title = computed(() => {
  if (inAppBrowser.value.isInApp) return "建议使用外部浏览器打开";
  if (platform.value === "harmony") return "下载鸿蒙原生客户端";
  if (platform.value === "android") return "下载 Android 原生客户端";
  if (platform.value === "ios") return iosAppInstallable.value ? "下载 iOS 原生客户端" : "添加到主屏幕";
  if (desktopDownloadPlatform.value === "macos") return "下载 macOS 桌面客户端";
  if (desktopDownloadPlatform.value === "windows") return "下载 Windows 桌面客户端";
  return "桌面客户端";
});

const dialogWidth = computed(() => {
  return window.innerWidth < 480 ? "92dvw" : "440px";
});
const canDownloadAndroidApk = computed(() => {
  return platform.value === "android" && !isNativeApp.value && !inAppBrowser.value.isInApp;
});

function detectStandalone() {
  isStandalone.value = window.matchMedia?.("(display-mode: standalone)").matches
    || (navigator as any).standalone === true;
}

/**
 * 是否在自家原生客户端的 WebView 里。
 * 严格按客户端注入的 UA token 判定（不区分大小写）。
 * 不再做 `; wv` / `Version/X Chrome/X` 这种宽松匹配 —— 那些模式把许多系统浏览器
 * （Chrome / 三星 / 华为等）误判为客户端。
 *
 * 客户端侧需要在 WebView 的 userAgent 里追加 `CPUWebScheduleApp`、`CPUWebHarmonyApp`
 * 或 `CPUWebIOSApp`。同时支持对应的 `?client=*-app` 参数，便于开发期测试。
 */
function detectNativeApp() {
  const ua = navigator.userAgent.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  isNativeApp.value = ua.includes("cpuwebscheduleapp")
    || ua.includes("cpuwebharmonyapp")
    || isIosNativeApp()
    || isDesktopNativeApp()
    || isFlutterNativeShell()
    || params.get("client") === "android-app"
    || params.get("client") === "harmony-app"
    || params.get("client") === "ios-app";
}

function onBeforeInstall(e: Event) {
  e.preventDefault();
  deferredPrompt.value = e as BeforeInstallPromptEvent;
}

function onAppInstalled() {
  // 安装完成 → 关掉对话框，记忆已安装
  deferredPrompt.value = null;
  open.value = false;
  isStandalone.value = true;
}

onMounted(() => {
  disposed = false;
  detectStandalone();
  detectNativeApp();
  window.addEventListener("beforeinstallprompt", onBeforeInstall);
  window.addEventListener("appinstalled", onAppInstalled);
});
onBeforeUnmount(() => {
  disposed = true;
  window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  window.removeEventListener("appinstalled", onAppInstalled);
});

async function installNow() {
  if (!deferredPrompt.value) return;
  try {
    await deferredPrompt.value.prompt();
    await deferredPrompt.value.userChoice;
  } finally {
    deferredPrompt.value = null;
    open.value = false;
  }
}

function downloadApk() {
  const absoluteUrl = new URL(APK_DOWNLOAD_URL, window.location.origin).toString();
  const link = document.createElement("a");
  link.href = absoluteUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
  open.value = false;
}

function dismissDialog() {
  open.value = false;
}

/** 父组件主动调用：手动打开 install 引导（任何平台都打开）；拾间 App 不服务本校时不打开。 */
function openDialog() {
  if (disposed || !site.clientAppsAvailable) return;
  detectNativeApp();
  if (isStandalone.value || isNativeApp.value) return;
  open.value = true;
}

/** 父组件主动调用：安卓和鸿蒙显示对应客户端下载提示，其他平台走系统安装/手动引导 */
async function requestInstall() {
  if (disposed || !site.clientAppsAvailable) return;
  detectNativeApp();
  if (isStandalone.value || isNativeApp.value) return;
  if (platform.value === "android" || platform.value === "harmony") {
    open.value = true;
    return;
  }
  if (platform.value !== "desktop" && deferredPrompt.value) {
    await installNow();
    return;
  }
  open.value = true;
}

/**
 * 父组件主动调用：自动提示。规则：
 *  - 已 standalone 不弹
 *  - desktop 不弹（桌面用户不太关心"加到桌面"，太骚扰）
 *  - 每次进入页面都可重新提示
 *  - 页面就绪后立即提示，避免用户先开始操作却错过引导
 */
function autoPromptIfEligible() {
  if (disposed || !site.clientAppsAvailable) return;
  detectStandalone();
  detectNativeApp();
  if (isStandalone.value || isNativeApp.value) return;
  if (inAppBrowser.value.isInApp) return;
  if (platform.value === "desktop" || platform.value === "ios") return;
  open.value = true;
}

const canShow = computed(() => site.clientAppsAvailable && !isStandalone.value && !isNativeApp.value);

defineExpose({ openDialog, requestInstall, autoPromptIfEligible, canShow, platform, isStandalone, isNativeApp });
</script>

<style scoped>
.ios-store-link { display: inline-flex; align-items: center; justify-content: center; text-decoration: none; font-weight: 500; }
.ios-store-link:focus-visible { outline: 2px solid var(--cpu-button-primary); outline-offset: 2px; }
.home-screen-steps summary { display: flex; min-height: 44px; align-items: center; justify-content: space-between; gap: 8px; color: var(--cpu-text); font-weight: 500; cursor: pointer; list-style: none; }
.home-screen-steps summary::-webkit-details-marker { display: none; }
.home-screen-steps summary .cpu-app-icon { flex: none; color: var(--cpu-text-secondary); transition: transform 150ms ease; }
.home-screen-steps[open] summary .cpu-app-icon { transform: rotate(180deg); }
.home-screen-steps summary:focus-visible { outline: 2px solid var(--cpu-button-primary); outline-offset: 2px; border-radius: var(--cpu-radius-s); }
.steps .step-text { min-width: 0; }
.steps .step-hint { color: var(--cpu-text-secondary); }
@media (prefers-reduced-motion: reduce) {
  .home-screen-steps summary .cpu-app-icon { transition: none; }
}
.content { font-size: var(--cpu-fs-m); line-height: 1.7; color: var(--cpu-text); }
.content p { margin: 0 0 10px; }
.content .muted { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); line-height: 1.6; }
.content b { color: var(--cpu-primary); }
.desktop-unsupported {
  display: grid;
  gap: 5px;
  padding: 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-surface-soft);
}
.desktop-unsupported strong { color: var(--cpu-text); font-size: var(--cpu-fs-s); }
.desktop-unsupported p { margin: 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.migration-note {
  padding: 10px 12px;
  border: 1px solid var(--cpu-primary-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-primary-soft);
  color: var(--cpu-primary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.6;
}

.bullets {
  list-style: none;
  padding: 0;
  margin: 8px 0 0;
  font-size: var(--cpu-fs-s);
  color: var(--cpu-text-secondary);
}
.bullets li {
  padding: 4px 0 4px 18px;
  position: relative;
}
.bullets li::before {
  width: 6px;
  height: 10px;
  position: absolute;
  left: 0;
  top: 3px;
  border-right: 2px solid currentColor;
  border-bottom: 2px solid currentColor;
  content: "";
  transform: rotate(45deg);
  color: var(--cpu-primary);
  font-weight: 700;
}

.steps {
  list-style: none;
  padding: 0;
  margin: 8px 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.steps li {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--cpu-fs-s);
  color: var(--cpu-text);
  line-height: 1.5;
}
.steps .num {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--cpu-primary);
  color: var(--cpu-on-primary);
  display: grid;
  place-items: center;
  font-size: var(--cpu-fs-xs);
  font-weight: 500;
}
.steps strong { color: var(--cpu-primary); }
.ic {
  display: inline-block;
  width: 18px;
  height: 18px;
  vertical-align: -3px;
  color: var(--cpu-primary);
  margin-left: 2px;
}

.footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.support-note {
  margin: 12px 0 0;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.6;
}

.support-note button {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--cpu-primary);
  font: inherit;
  font-weight: 500;
  padding: 0;
  cursor: pointer;
}
</style>
