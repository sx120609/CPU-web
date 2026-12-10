<template>
  <div class="gd-page lt-page">
    <p v-if="loadError" class="gd-empty">
      {{ loadError }}
      <button v-if="!notFound" type="button" class="lt-link-button" @click="load">再试一次</button>
    </p>
    <p v-else-if="!campaign" class="gd-empty">正在加载…</p>

    <template v-else>
      <header class="lt-head">
        <span class="lt-phase" :data-phase="campaign.phase">{{ phaseLabel }}</span>
        <h1>{{ campaign.title }}</h1>
        <p v-if="campaign.summary" class="lt-summary">{{ campaign.summary }}</p>
        <p class="lt-meta">
          {{ formatDay(campaign.startsAt) }} – {{ formatDay(campaign.endsAt) }}
          · {{ formatTime(campaign.drawAt) }} 开奖
          <template v-if="campaign.participants"> · {{ campaign.participants }} 人参加</template>
        </p>
      </header>

      <div v-if="checkinNotice" class="lt-notice" :data-tone="checkinNotice.tone" role="status">
        <el-icon aria-hidden="true"><CircleCheckFilled v-if="checkinNotice.tone === 'ok'" /><WarningFilled v-else /></el-icon>
        <span>{{ checkinNotice.text }}</span>
      </div>

      <!-- 没登录：先看奖品和规则，打卡码留在地址里，登录回来自动打卡。 -->
      <section v-if="!campaign.me" class="gd-card lt-join">
        <div class="lt-join-copy">
          <strong>{{ pendingSpot ? "登录后自动完成打卡" : "登录后参加" }}</strong>
          <span>做几件小事就能领抽奖码，码越多中奖机会越大。</span>
        </div>
        <el-button type="primary" @click="goLogin">登录</el-button>
      </section>

      <section v-else-if="!campaign.me.eligible" class="gd-card lt-join">
        <div class="lt-join-copy">
          <strong>这个活动没有对你的学校开放</strong>
          <span>可以先看看奖品和规则。</span>
        </div>
      </section>

      <!-- 中奖了：领奖信息 -->
      <section v-if="win" class="gd-card lt-win">
        <div class="lt-win-head">
          <span class="lt-win-rank">{{ win.prizeRankLabel }}</span>
          <strong>你中了{{ win.prizeName }}</strong>
          <span class="lt-muted">中奖码 <code>{{ win.code }}</code></span>
        </div>
        <template v-if="win.status === 'delivered'">
          <p class="lt-win-state">奖品已发放。<template v-if="win.deliveryNote">{{ win.deliveryNote }}</template></p>
        </template>
        <template v-else-if="win.status === 'forfeited'">
          <p class="lt-win-state">已过领奖期限，这份奖品已经补抽给了别人。</p>
        </template>
        <template v-else>
          <p v-if="win.status === 'submitted' && !editingClaim" class="lt-win-state">
            已收到你的领奖信息（{{ win.claimMethod === "mail" ? "寄送" : "线下领取" }}，{{ win.recipientName }}），发放后会在这里告诉你。
            <button type="button" class="lt-link-button" @click="startEditClaim">修改</button>
          </p>
          <el-form v-else label-position="top" class="lt-claim" @submit.prevent="submitClaim">
            <p class="lt-muted lt-claim-hint">请在 {{ formatTime(win.claimDeadline) }} 前填写，过期视为放弃。信息只用于发奖，发放后电话和地址即删除。</p>
            <el-form-item label="领取方式">
              <el-radio-group v-model="claim.method">
                <el-radio-button value="pickup">线下领取</el-radio-button>
                <el-radio-button value="mail">寄送</el-radio-button>
              </el-radio-group>
            </el-form-item>
            <div class="lt-claim-grid">
              <el-form-item label="姓名"><el-input v-model="claim.name" maxlength="40" autocomplete="name" /></el-form-item>
              <el-form-item label="手机号"><el-input v-model="claim.phone" maxlength="20" inputmode="tel" autocomplete="tel" /></el-form-item>
            </div>
            <el-form-item v-if="claim.method === 'mail'" label="收件地址">
              <el-input v-model="claim.address" maxlength="200" autocomplete="street-address" />
            </el-form-item>
            <el-form-item label="备注（选填）">
              <el-input v-model="claim.note" maxlength="200" :placeholder="claim.method === 'pickup' ? '方便领取的时间' : ''" />
            </el-form-item>
            <div class="lt-claim-actions">
              <el-button v-if="editingClaim" @click="editingClaim = false">取消</el-button>
              <el-button type="primary" native-type="submit" :loading="claiming">提交</el-button>
            </div>
          </el-form>
        </template>
      </section>

      <!-- 我的抽奖码 -->
      <section v-if="campaign.me && campaign.me.eligible" class="gd-card lt-mine">
        <div class="lt-mine-count">
          <span class="lt-big">{{ campaign.me.tickets.length }}</span>
          <span class="lt-muted">个抽奖码<template v-if="campaign.phase === 'running'">，最多 {{ campaign.maxTicketsPerUser }} 个</template></span>
        </div>
        <ul v-if="campaign.me.tickets.length" class="lt-codes">
          <li v-for="ticket in campaign.me.tickets" :key="ticket.code" :title="ticket.label">
            <code>{{ ticket.code }}</code><span>{{ ticket.label }}</span>
          </li>
        </ul>
      </section>

      <!-- 开奖结果 -->
      <template v-if="campaign.results">
        <h2 class="gd-h2">中奖名单</h2>
        <section class="gd-card">
          <div v-for="row in campaign.results.winners" :key="row.drawIndex" class="gd-row lt-result" :class="{ 'is-void': row.forfeited }">
            <span class="lt-rank" :data-rank="row.prizeRank">{{ row.prizeRankLabel }}</span>
            <span class="gd-row-copy">
              <span class="gd-row-title">{{ row.name }}<template v-if="row.forfeited">（已放弃，已补抽）</template></span>
              <span class="gd-row-sub">{{ row.prizeName }}</span>
            </span>
            <code class="lt-result-code">{{ row.code }}</code>
          </div>
          <p v-if="!campaign.results.winners.length" class="gd-empty">这次没有人中奖。</p>
        </section>
        <details class="lt-verify">
          <summary>开奖怎么算的</summary>
          <p>
            开奖时把全部 {{ campaign.results.ticketCount }} 个抽奖码按发放先后排成一张表，第 n 次抽取用
            HMAC-SHA256(种子, n) 的前 8 字节对剩余码数取余，选中的码中奖，这个人的其他码随即退出，一人最多中一个奖。
            从一等奖开始依次抽；有人放弃时从没中过奖的人里接着往下抽。
          </p>
          <dl>
            <dt>开奖时间</dt><dd>{{ formatTime(campaign.results.drawnAt) }}</dd>
            <dt>随机种子</dt><dd><code>{{ campaign.results.seed }}</code></dd>
            <dt>码表摘要</dt><dd><code>{{ campaign.results.listHash }}</code></dd>
          </dl>
        </details>
      </template>

      <!-- 任务 -->
      <template v-if="campaign.tasks.length && campaign.phase !== 'drawn'">
        <h2 class="gd-h2">做任务领码 · 每项一个</h2>
        <section class="gd-card">
          <component
            :is="taskHref(task) ? 'router-link' : 'div'"
            v-for="task in campaign.tasks"
            :key="task.key"
            :to="taskHref(task) || undefined"
            class="gd-row lt-task"
            :class="{ 'is-done': taskDone(task.key) }"
          >
            <el-icon class="lt-check" aria-hidden="true"><CircleCheckFilled v-if="taskDone(task.key)" /><span v-else class="lt-dot" /></el-icon>
            <span class="gd-row-copy">
              <span class="gd-row-title">{{ task.title }}</span>
              <span class="gd-row-sub">{{ task.detail }}</span>
            </span>
            <span class="gd-row-more">{{ taskDone(task.key) ? "已领码" : taskHref(task) ? "去完成" : "" }}</span>
            <el-icon v-if="taskHref(task)" aria-hidden="true"><ArrowRight /></el-icon>
          </component>
        </section>
        <p v-if="campaign.me" class="lt-foot">做完回到这里刷新就能看到新码。</p>
      </template>

      <!-- 打卡点 -->
      <template v-if="campaign.checkpoints.length && campaign.phase !== 'drawn'">
        <h2 class="gd-h2">
          校园打卡 · 每处一个
          <template v-if="campaign.me"> · 已打卡 {{ doneSpotCount }}/{{ campaign.checkpoints.length }}</template>
        </h2>
        <section class="gd-card">
          <div v-for="spot in campaign.checkpoints" :key="spot.id" class="gd-row lt-task" :class="{ 'is-done': spotDone(spot.id) }">
            <el-icon class="lt-check" aria-hidden="true"><CircleCheckFilled v-if="spotDone(spot.id)" /><span v-else class="lt-dot" /></el-icon>
            <span class="gd-row-copy">
              <span class="gd-row-title">{{ spot.name }}</span>
              <span v-if="spot.place" class="gd-row-sub">{{ spot.place }}</span>
            </span>
            <span class="gd-row-more">{{ spotDone(spot.id) ? "已打卡" : "" }}</span>
          </div>
        </section>
        <p class="lt-foot">
          找到立牌，用手机扫旁边卡片上的二维码。
          <template v-if="campaign.checkpointBonusAt > 0">集满 {{ campaign.checkpointBonusAt }} 处再多送一个码。</template>
          打卡只是加分，不去也能参加。
        </p>
      </template>

      <!-- 奖品 -->
      <h2 class="gd-h2">奖品</h2>
      <section class="gd-card">
        <div v-for="prize in campaign.prizes" :key="`${prize.rank}-${prize.name}`" class="gd-row lt-prize">
          <img v-if="prize.imageUrl" :src="prize.imageUrl" alt="" class="lt-prize-img" loading="lazy">
          <span class="lt-rank" :data-rank="prize.rank">{{ prize.rankLabel }}</span>
          <span class="gd-row-copy">
            <span class="gd-row-title">{{ prize.name }}</span>
            <span v-if="prize.note" class="gd-row-sub">{{ prize.note }}</span>
          </span>
          <span class="lt-qty">{{ prize.quantity }} 份</span>
        </div>
        <p v-if="!campaign.prizes.length" class="gd-empty">奖品还在准备。</p>
      </section>

      <!-- 规则 -->
      <template v-if="ruleParagraphs.length">
        <h2 class="gd-h2">活动规则</h2>
        <section class="gd-card lt-rules">
          <p v-for="(paragraph, index) in ruleParagraphs" :key="index">{{ paragraph }}</p>
        </section>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { ArrowRight, CircleCheckFilled, WarningFilled } from "@element-plus/icons-vue";
import { luckyDrawApi, type LuckyDrawCampaign, type LuckyDrawTask } from "@/api/luckyDraw";
import { useAuthStore } from "@/stores/auth";
import "../guide/guide.css";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const campaign = ref<LuckyDrawCampaign | null>(null);
const loadError = ref("");
const notFound = ref(false);
const checkinNotice = ref<{ tone: "ok" | "warn"; text: string } | null>(null);
const claiming = ref(false);
const editingClaim = ref(false);
const claim = reactive({ method: "pickup" as "mail" | "pickup", name: "", phone: "", address: "", note: "" });

const slug = computed(() => (typeof route.params.slug === "string" && route.params.slug) || null);
const pendingSpot = computed(() => (typeof route.query.spot === "string" ? route.query.spot.trim() : ""));
const win = computed(() => campaign.value?.me?.win ?? null);
const doneSpotCount = computed(() => {
  const done = new Set(campaign.value?.me?.doneCheckpoints ?? []);
  return campaign.value?.checkpoints.filter((spot) => done.has(spot.id)).length ?? 0;
});
const ruleParagraphs = computed(() => (campaign.value?.rules ?? "").split(/\n+/u).map((line) => line.trim()).filter(Boolean));

const phaseLabel = computed(() => ({
  draft: "草稿（仅管理员可见）",
  upcoming: "即将开始",
  running: "进行中",
  ended: "已结束 · 等待开奖",
  drawn: "已开奖",
}[campaign.value?.phase ?? "running"]));

const dayFormat = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function formatDay(value: string) { return dayFormat.format(new Date(value)); }
function formatTime(value: string) { return timeFormat.format(new Date(value)); }

function taskDone(key: string) { return Boolean(campaign.value?.me?.doneTasks.includes(key)); }
function spotDone(id: number) { return Boolean(campaign.value?.me?.doneCheckpoints.includes(id)); }
function taskHref(task: LuckyDrawTask) {
  if (!task.link || !campaign.value?.me || taskDone(task.key) || campaign.value.phase !== "running") return null;
  return task.link;
}

function goLogin() {
  void router.push({ name: "login", query: { redirect: route.fullPath } });
}

function fillClaim() {
  const current = win.value;
  claim.method = current?.claimMethod ?? "pickup";
  claim.name = current?.recipientName ?? "";
  claim.phone = current?.recipientPhone ?? "";
  claim.address = current?.recipientAddress ?? "";
  claim.note = current?.claimNote ?? "";
}

function startEditClaim() {
  fillClaim();
  editingClaim.value = true;
}

async function submitClaim() {
  if (!campaign.value) return;
  if (!claim.name.trim() || !claim.phone.trim()) { ElMessage.warning("姓名和手机号都要填"); return; }
  if (claim.method === "mail" && !claim.address.trim()) { ElMessage.warning("寄送要填收件地址"); return; }
  claiming.value = true;
  try {
    campaign.value = await luckyDrawApi.claim(campaign.value.slug, {
      method: claim.method,
      name: claim.name.trim(),
      phone: claim.phone.trim(),
      address: claim.method === "mail" ? claim.address.trim() : null,
      note: claim.note.trim() || null,
    });
    editingClaim.value = false;
    ElMessage.success("已提交");
  } catch {
    // 请求层已经提示了原因。
  } finally {
    claiming.value = false;
  }
}

function errorText(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { message?: string } } })?.response?.data;
  return data?.message || (error instanceof Error && error.message) || fallback;
}

async function load() {
  loadError.value = "";
  notFound.value = false;
  try {
    campaign.value = await luckyDrawApi.get(slug.value);
    if (!slug.value && campaign.value) void router.replace({ path: `/campaign/${campaign.value.slug}`, query: route.query });
    if (win.value && win.value.status === "pending") fillClaim();
  } catch (error) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    notFound.value = status === 404;
    loadError.value = notFound.value ? "现在没有这个活动。" : errorText(error, "活动没有加载出来。");
  }
}

/** 扫码进来的：登录后打卡一次，再把口令从地址里去掉，免得刷新时重复提示。 */
async function checkinFromLink() {
  const token = pendingSpot.value;
  if (!token || !auth.isLoggedIn) return;
  try {
    const result = await luckyDrawApi.checkin(token, slug.value);
    if (result.granted) {
      checkinNotice.value = { tone: "ok", text: `「${result.checkpoint}」打卡成功，多了一个抽奖码${result.bonus ? "，集齐奖励也到账了" : ""}。` };
    } else if (result.already) {
      checkinNotice.value = { tone: "ok", text: `你已经在「${result.checkpoint}」打过卡了。` };
    } else {
      checkinNotice.value = { tone: "warn", text: `「${result.checkpoint}」打卡成功，但你的抽奖码已经到上限了。` };
    }
  } catch (error) {
    checkinNotice.value = { tone: "warn", text: errorText(error, "打卡没有成功，稍后再扫一次。") };
  }
  const query = { ...route.query };
  delete query.spot;
  await router.replace({ query });
}

async function init() {
  if (auth.token && !auth.user) await auth.fetchMe().catch(() => undefined);
  await checkinFromLink();
  await load();
}

// 首次加载里 fetchMe 也会改登录状态，那一次不重复加载（否则同一个打卡码会提交两次）。
let started = false;
watch(() => auth.isLoggedIn, (loggedIn, before) => {
  if (started && loggedIn !== before) void init();
});

onMounted(async () => {
  await init();
  started = true;
});
</script>

<style scoped>
.lt-page { gap: 14px; }

.lt-head { display: flex; flex-direction: column; gap: 4px; }
.lt-head h1 { margin: 0; font-size: var(--cpu-fs-xxl); font-weight: 700; line-height: 1.3; }
.lt-summary { margin: 0; color: var(--cpu-text-secondary); }
.lt-meta { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.lt-phase {
  align-self: flex-start;
  padding: 1px 8px;
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-surface-subtle);
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  font-weight: 600;
}
.lt-phase[data-phase="running"] { background: var(--cpu-hue-brand-bg); color: var(--cpu-hue-brand-ink); }
.lt-phase[data-phase="drawn"] { background: var(--cpu-hue-amber-bg); color: var(--cpu-hue-amber-ink); }

.lt-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-hue-green-bg);
  color: var(--cpu-hue-green-ink);
  font-size: var(--cpu-fs-s);
}
.lt-notice[data-tone="warn"] { background: var(--cpu-accent-soft); color: var(--cpu-accent); }
.lt-notice .el-icon { flex: 0 0 auto; font-size: 16px; }

.lt-join {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 14px;
}
.lt-join-copy { display: flex; min-width: 0; flex: 1 1 220px; flex-direction: column; }
.lt-join-copy span { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }

.lt-muted { color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.lt-link-button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--cpu-primary);
  font: inherit;
  cursor: pointer;
}

.lt-mine { padding: 14px; }
.lt-mine-count { display: flex; align-items: baseline; gap: 6px; }
.lt-big { font-size: 32px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.lt-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}
.lt-codes li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 3px 8px;
  border-radius: var(--cpu-radius-s);
  background: var(--cpu-surface-soft);
  font-size: var(--cpu-fs-xs);
}
.lt-codes code, .lt-result-code, .lt-win code {
  font-family: var(--cpu-font-mono);
  font-weight: 600;
  letter-spacing: 0.04em;
}
.lt-codes li span { overflow: hidden; color: var(--cpu-text-muted); text-overflow: ellipsis; white-space: nowrap; }

.lt-task .lt-check { flex: 0 0 auto; color: var(--cpu-primary); font-size: 18px; }
.lt-dot {
  display: block;
  width: 14px;
  height: 14px;
  border: 1.5px solid var(--cpu-border);
  border-radius: 50%;
}
.lt-task.is-done .gd-row-title { color: var(--cpu-text-secondary); }

.lt-rank {
  flex: 0 0 auto;
  min-width: 48px;
  padding: 1px 6px;
  border-radius: var(--cpu-radius-s);
  background: var(--cpu-surface-subtle);
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  font-weight: 600;
  text-align: center;
}
.lt-rank[data-rank="1"] { background: var(--cpu-hue-amber-bg); color: var(--cpu-hue-amber-ink); }
.lt-rank[data-rank="2"] { background: var(--cpu-hue-blue-bg); color: var(--cpu-hue-blue-ink); }
.lt-rank[data-rank="3"] { background: var(--cpu-hue-brand-bg); color: var(--cpu-hue-brand-ink); }
.lt-qty { flex: 0 0 auto; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); font-variant-numeric: tabular-nums; }
.lt-prize-img {
  width: 44px;
  height: 44px;
  flex: 0 0 auto;
  border-radius: var(--cpu-radius-s);
  background: var(--cpu-surface-soft);
  object-fit: cover;
}

.lt-result.is-void { opacity: 0.55; }
.lt-result-code { flex: 0 0 auto; font-size: var(--cpu-fs-s); }

.lt-verify { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.lt-verify summary { cursor: pointer; }
.lt-verify p { margin: 6px 0; }
.lt-verify dl { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 0; }
.lt-verify dt { color: var(--cpu-text-muted); }
.lt-verify dd { margin: 0; overflow-wrap: anywhere; }
.lt-verify code { font-family: var(--cpu-font-mono); }

.lt-win { padding: 14px; border-color: var(--cpu-hue-amber-bg); }
.lt-win-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.lt-win-head strong { font-size: var(--cpu-fs-l); }
.lt-win-rank {
  padding: 1px 8px;
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-hue-amber-bg);
  color: var(--cpu-hue-amber-ink);
  font-size: var(--cpu-fs-xs);
  font-weight: 600;
}
.lt-win-state { margin: 10px 0 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.lt-claim { margin-top: 10px; }
.lt-claim-hint { margin: 0 0 8px; }
.lt-claim-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0 12px; }
.lt-claim-actions { display: flex; justify-content: flex-end; gap: 8px; }

.lt-rules { padding: 12px 14px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.lt-rules p { margin: 0 0 6px; }
.lt-rules p:last-child { margin-bottom: 0; }

.lt-foot { margin: -6px 2px 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
</style>
