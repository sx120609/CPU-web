<template>
  <!-- 在 App 外打开站内链接时：唤起已装的 App 打开同一页面；微信等内置浏览器里先引导到浏览器。 -->
  <section v-if="platform && target" class="open-in-app" aria-label="在 App 中打开">
    <img :src="'/favicon.svg?v=20260830'" alt="" aria-hidden="true" decoding="async" class="open-in-app-icon" />
    <div class="open-in-app-body">
      <template v-if="inAppBrowser">
        <strong>已装{{ site.brandName }} App？</strong>
        <p>{{ inAppBrowser }}里不能直接打开 App：点右上角<b>「···」</b>，选<b>「在浏览器打开」</b>，再点“在 App 中打开”，不用重新登录。</p>
        <div class="open-in-app-actions">
          <button data-cpu-button="action" type="button" @click="copyLink">{{ copied ? "已复制" : "复制链接" }}</button>
        </div>
      </template>
      <template v-else>
        <strong>已装{{ site.brandName }} App？</strong>
        <p v-if="!stalled">在 App 里打开这个页面，用 App 里已登录的账号，不用重新登录。</p>
        <p v-else>没有反应的话，可能还没装 App。{{ fallbackText }}</p>
        <div class="open-in-app-actions">
          <a class="open-in-app-primary" :href="launchUrl" @click="launch">在 App 中打开</a>
          <a v-if="stalled && downloadUrl" data-cpu-button="action" :href="downloadUrl" :target="downloadExternal ? '_blank' : undefined" rel="noopener">下载 App</a>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useSiteStore } from "@/stores/site";
import { appLaunchUrl, appLinkPlatform, appLinkTargetPath, inAppBrowserName } from "@/utils/openInApp";
import { HARMONY_APP_STORE_URL, IOS_APP_STORE_URL } from "@/utils/clientInfo";

const props = withDefaults(defineProps<{ path: string; fallbackText?: string }>(), {
  fallbackText: "也可以在下方登录，继续在网页查看。",
});
const site = useSiteStore();

const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
const touchPoints = typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints || 0;
// 只给有拾间 App 的学校显示；学校信息还没到时先不显示。
const platform = computed(() => (site.loaded && site.clientAppsAvailable ? appLinkPlatform(ua, touchPoints) : null));
const target = computed(() => appLinkTargetPath(props.path));
const inAppBrowser = inAppBrowserName(ua);
const launchUrl = computed(() => (platform.value && target.value ? appLaunchUrl(platform.value, target.value) : ""));

const downloadUrl = computed(() => {
  if (platform.value === "ios") return IOS_APP_STORE_URL;
  if (platform.value === "harmony") return HARMONY_APP_STORE_URL;
  return "/download";
});
const downloadExternal = computed(() => platform.value !== "android");

const stalled = ref(false);
const copied = ref(false);
let stallTimer = 0;

function onHidden() {
  // 页面被切到后台，说明 App 已经打开了。
  if (document.visibilityState === "hidden") {
    window.clearTimeout(stallTimer);
    stalled.value = false;
  }
}

function launch() {
  window.clearTimeout(stallTimer);
  stalled.value = false;
  document.addEventListener("visibilitychange", onHidden);
  stallTimer = window.setTimeout(() => {
    if (document.visibilityState === "visible") stalled.value = true;
  }, 2200);
}

async function copyLink() {
  const link = new URL(target.value || "/", window.location.origin).toString();
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    const input = document.createElement("textarea");
    input.value = link;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    document.execCommand("copy");
    input.remove();
  }
  copied.value = true;
  window.setTimeout(() => { copied.value = false; }, 2000);
}

onBeforeUnmount(() => {
  window.clearTimeout(stallTimer);
  document.removeEventListener("visibilitychange", onHidden);
});
</script>

<style scoped lang="scss">
.open-in-app {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 0 0 16px;
  padding: 12px;
  border: 1px solid var(--cpu-border);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
}
.open-in-app-icon {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 9px;
}
.open-in-app-body {
  min-width: 0;
  flex: 1;
}
.open-in-app-body strong {
  display: block;
  color: var(--cpu-text);
  font-size: 14px;
  font-weight: 600;
}
.open-in-app-body p {
  margin: 4px 0 0;
  color: var(--cpu-text-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.open-in-app-body p b {
  color: var(--cpu-text);
  font-weight: 500;
}
.open-in-app-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
.open-in-app-primary {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 14px;
  border-radius: 999px;
  background: var(--cpu-primary);
  color: var(--cpu-on-primary);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
}
.open-in-app-primary:focus-visible {
  outline: 2px solid var(--cpu-primary);
  outline-offset: 2px;
}
.open-in-app-actions [data-cpu-button] {
  text-decoration: none;
}
</style>
