<template>
  <div class="ld-pane" v-loading="loading">
    <div class="ld-toolbar">
      <div>
        <h3>抽奖活动</h3>
        <p>活动页 /campaign/网址名；推文里可以只放 /campaign，会自动打开最近一个公开的活动。做任务、扫打卡点各得一个码，结束后在这里开奖。</p>
      </div>
      <div class="ld-toolbar-actions">
        <el-button text :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" @click="openEditor(null)">新建活动</el-button>
      </div>
    </div>

    <el-empty v-if="!campaigns.length && !loading" description="还没有活动" />

    <el-card v-for="item in campaigns" :key="item.id" shadow="never" class="ld-card">
      <div class="ld-card-head">
        <div class="ld-card-title">
          <strong>{{ item.title }}</strong>
          <el-tag size="small" :type="phaseTag(item.phase)">{{ PHASE_LABELS[item.phase] }}</el-tag>
        </div>
        <a :href="`/campaign/${item.slug}`" target="_blank" rel="noopener">/campaign/{{ item.slug }}</a>
      </div>
      <p class="ld-card-meta">
        {{ formatTime(item.startsAt) }} – {{ formatTime(item.endsAt) }} · {{ formatTime(item.drawAt) }} 开奖
        · {{ item.participants }} 人 · {{ item.tickets }} 个码
        · 奖品 {{ item.prizes.map((prize) => `${prize.name}×${prize.quantity}`).join("、") || "未设置" }}
      </p>
      <div class="ld-card-actions">
        <el-button v-if="item.status !== 'drawn'" size="small" @click="openEditor(item)">编辑</el-button>
        <el-button v-if="item.status === 'draft'" size="small" type="success" plain @click="publish(item, true)">发布</el-button>
        <el-button v-if="item.status === 'published'" size="small" plain @click="publish(item, false)">撤回为草稿</el-button>
        <el-button size="small" @click="openCheckpoints(item)">打卡点</el-button>
        <el-button size="small" @click="openStats(item)">数据</el-button>
        <el-button v-if="item.status === 'published'" size="small" type="warning" plain :disabled="item.phase !== 'ended'" @click="draw(item)">开奖</el-button>
        <el-button v-if="item.status === 'drawn'" size="small" type="primary" plain @click="openWinners(item)">中奖名单与发奖</el-button>
        <el-button v-if="item.status === 'draft' && !item.tickets" size="small" type="danger" text @click="remove(item)">删除</el-button>
      </div>
    </el-card>

    <!-- 编辑活动 -->
    <el-dialog v-model="editorOpen" :title="editingId ? '编辑活动' : '新建活动'" width="min(820px, 94vw)" style="--cpu-dialog-max-width: 820px" append-to-body>
      <el-form label-position="top" class="ld-form">
        <div class="ld-grid">
          <el-form-item label="标题"><el-input v-model="form.title" maxlength="60" /></el-form-item>
          <el-form-item label="网址名（小写字母、数字、连字符）"><el-input v-model="form.slug" maxlength="48" placeholder="nailong-2026" /></el-form-item>
        </div>
        <el-form-item label="一句话介绍"><el-input v-model="form.summary" maxlength="200" /></el-form-item>
        <div class="ld-grid ld-grid--3">
          <el-form-item label="开始"><el-date-picker v-model="form.startsAt" type="datetime" style="width:100%" /></el-form-item>
          <el-form-item label="结束"><el-date-picker v-model="form.endsAt" type="datetime" style="width:100%" /></el-form-item>
          <el-form-item label="开奖"><el-date-picker v-model="form.drawAt" type="datetime" style="width:100%" /></el-form-item>
        </div>
        <el-form-item label="任务（每项一个码）">
          <el-checkbox-group v-model="form.tasks">
            <el-checkbox v-for="task in taskOptions" :key="task.key" :value="task.key">{{ task.title }}</el-checkbox>
          </el-checkbox-group>
          <p class="ld-hint">本校教务没有课表、考试的学校看不到对应任务。“报到”是打开活动页就给，建议保留。</p>
        </el-form-item>
        <div class="ld-grid ld-grid--3">
          <el-form-item label="集满几个打卡点再送一个码（0 不送）"><el-input-number v-model="form.checkpointBonusAt" :min="0" :max="100" style="width:100%" /></el-form-item>
          <el-form-item label="每人最多几个码"><el-input-number v-model="form.maxTicketsPerUser" :min="1" :max="200" style="width:100%" /></el-form-item>
          <el-form-item label="领奖期限（天）"><el-input-number v-model="form.claimDays" :min="1" :max="60" style="width:100%" /></el-form-item>
        </div>
        <el-form-item label="开放给哪些学校（不选为全部）">
          <el-select v-model="form.schoolIds" multiple clearable style="width:100%" placeholder="全部学校">
            <el-option v-for="school in schools" :key="school.id" :label="school.name" :value="school.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="奖品">
          <div class="ld-prizes">
            <div v-for="(prize, index) in form.prizes" :key="index" class="ld-prize-row">
              <el-select v-model="prize.rank" style="width:100px">
                <el-option v-for="rank in [1, 2, 3, 4, 5, 6]" :key="rank" :label="RANK_LABELS[rank]" :value="rank" />
              </el-select>
              <el-input v-model="prize.name" placeholder="奖品名称" maxlength="60" />
              <el-input-number v-model="prize.quantity" :min="1" :max="1000" style="width:120px" />
              <el-input v-model="prize.note" placeholder="说明（选填）" maxlength="200" />
              <el-input v-model="prize.imageUrl" placeholder="图片地址（选填）" maxlength="500" />
              <el-button text type="danger" @click="form.prizes.splice(index, 1)">删除</el-button>
            </div>
            <el-button size="small" @click="addPrize">添加奖品</el-button>
          </div>
        </el-form-item>
        <el-form-item label="活动规则（每段一行）">
          <el-input v-model="form.rules" type="textarea" :rows="8" maxlength="5000" show-word-limit />
          <el-button size="small" text @click="form.rules = defaultRules()">填入规则模板</el-button>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editorOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <!-- 打卡点 -->
    <el-dialog v-model="spotsOpen" :title="`打卡点 · ${current?.title ?? ''}`" width="min(900px, 94vw)" style="--cpu-dialog-max-width: 900px" append-to-body>
      <p class="ld-hint">每个打卡点有一张二维码卡片，贴在立牌旁边。卡片被拍下来到处传也没关系，对方照样要打开拾间；真要作废就“换码”，旧卡片随即失效，要重新打印。</p>
      <el-table :data="spots" size="small" v-loading="spotsLoading">
        <el-table-column label="名称" min-width="120">
          <template #default="{ row }"><el-input v-model="row.name" size="small" maxlength="40" /></template>
        </el-table-column>
        <el-table-column label="位置" min-width="150">
          <template #default="{ row }"><el-input v-model="row.place" size="small" maxlength="120" /></template>
        </el-table-column>
        <el-table-column label="只给本校看" width="130">
          <template #default="{ row }">
            <el-select v-model="row.schoolId" size="small" clearable placeholder="所有人">
              <el-option v-for="school in schools" :key="school.id" :label="school.shortName || school.name" :value="school.id" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="启用" width="60">
          <template #default="{ row }"><el-switch v-model="row.enabled" size="small" /></template>
        </el-table-column>
        <el-table-column label="打卡" width="56" prop="checkins" />
        <el-table-column label="" width="300">
          <template #default="{ row }">
            <el-button size="small" text @click="saveSpot(row)">保存</el-button>
            <el-button size="small" text @click="downloadCard(row)">下载卡片</el-button>
            <el-button size="small" text @click="rotateSpot(row)">换码</el-button>
            <el-button size="small" text type="danger" :disabled="row.checkins > 0" @click="removeSpot(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="ld-spot-add">
        <el-input v-model="newSpot.name" placeholder="名称，如“图书馆”" maxlength="40" />
        <el-input v-model="newSpot.place" placeholder="位置，如“图书馆一楼大厅”" maxlength="120" />
        <el-button type="primary" plain :disabled="!newSpot.name.trim()" @click="addSpot">添加打卡点</el-button>
        <el-button :disabled="!spots.length" @click="downloadAllCards">下载全部卡片</el-button>
      </div>
    </el-dialog>

    <!-- 数据 -->
    <el-dialog v-model="statsOpen" :title="`数据 · ${current?.title ?? ''}`" width="min(560px, 94vw)" append-to-body>
      <div v-if="stats" class="ld-stats">
        <h4>抽奖码来源</h4>
        <div v-for="row in stats.sources" :key="row.source" class="ld-stat-row"><span>{{ row.label }}</span><b>{{ row.count }}</b></div>
        <p v-if="!stats.sources.length" class="ld-hint">还没有人领码。</p>
        <h4>每天新参加的人数</h4>
        <div v-for="row in stats.dailyNewParticipants" :key="row.date" class="ld-stat-row"><span>{{ row.date }}</span><b>{{ row.count }}</b></div>
      </div>
    </el-dialog>

    <!-- 中奖名单 -->
    <el-dialog v-model="winnersOpen" :title="`中奖名单 · ${current?.title ?? ''}`" width="min(1000px, 94vw)" style="--cpu-dialog-max-width: 1000px" append-to-body>
      <div class="ld-winners-tools">
        <span class="ld-hint">标记已发放后，中奖人的电话和地址会被清掉，发货前先复制清单。</span>
        <el-button size="small" @click="copyShippingList">复制待发清单</el-button>
      </div>
      <el-table :data="winners" size="small" v-loading="winnersLoading">
        <el-table-column label="#" width="44" prop="drawIndex" />
        <el-table-column label="奖品" min-width="120">
          <template #default="{ row }">{{ row.prizeRankLabel }} · {{ row.prizeName }}</template>
        </el-table-column>
        <el-table-column label="中奖人" min-width="130">
          <template #default="{ row }">{{ row.user.nickname }}<br><small>{{ row.user.username }} · {{ row.code }}</small></template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag size="small" :type="WINNER_TAGS[row.status as WinnerStatus]">{{ WINNER_LABELS[row.status as WinnerStatus] }}</el-tag>
            <br><small v-if="row.status === 'pending'">{{ formatTime(row.claimDeadline) }} 截止</small>
          </template>
        </el-table-column>
        <el-table-column label="领奖信息" min-width="220">
          <template #default="{ row }">
            <template v-if="row.recipientName">
              {{ row.claimMethod === "mail" ? "寄送" : "线下领取" }} · {{ row.recipientName }} {{ row.recipientPhone }}
              <br v-if="row.recipientAddress"><small v-if="row.recipientAddress">{{ row.recipientAddress }}</small>
              <br v-if="row.claimNote"><small v-if="row.claimNote">备注：{{ row.claimNote }}</small>
            </template>
            <small v-if="row.deliveryNote">发放：{{ row.deliveryNote }}</small>
          </template>
        </el-table-column>
        <el-table-column label="" width="210">
          <template #default="{ row }">
            <el-button v-if="row.status === 'pending' || row.status === 'submitted'" size="small" text type="primary" @click="deliver(row)">标记已发放</el-button>
            <el-button v-if="row.status === 'pending' || row.status === 'submitted'" size="small" text type="danger" @click="redraw(row)">作废补抽</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import QRCode from "qrcode";
import { adminApi } from "@/api/admin";
import {
  luckyDrawAdminApi,
  luckyDrawCheckinUrl,
  type LuckyDrawAdminCampaign,
  type LuckyDrawAdminCheckpoint,
  type LuckyDrawAdminPrize,
  type LuckyDrawAdminWinner,
  type LuckyDrawPhase,
} from "@/api/luckyDraw";

type WinnerStatus = LuckyDrawAdminWinner["status"];

const PHASE_LABELS: Record<LuckyDrawPhase, string> = { draft: "草稿", upcoming: "未开始", running: "进行中", ended: "已结束待开奖", drawn: "已开奖" };
const RANK_LABELS: Record<number, string> = { 1: "一等奖", 2: "二等奖", 3: "三等奖", 4: "四等奖", 5: "五等奖", 6: "六等奖" };
const WINNER_LABELS: Record<WinnerStatus, string> = { pending: "待填信息", submitted: "待发放", delivered: "已发放", forfeited: "已作废" };
const WINNER_TAGS: Record<WinnerStatus, "warning" | "primary" | "success" | "info"> = { pending: "warning", submitted: "primary", delivered: "success", forfeited: "info" };

const loading = ref(false);
const campaigns = ref<LuckyDrawAdminCampaign[]>([]);
const taskOptions = ref<Array<{ key: string; title: string; detail: string }>>([]);
const schools = ref<Array<{ id: string; name: string; shortName: string }>>([]);
const current = ref<LuckyDrawAdminCampaign | null>(null);

function phaseTag(phase: LuckyDrawPhase) {
  return ({ draft: "info", upcoming: "info", running: "success", ended: "warning", drawn: "primary" } as const)[phase];
}

const timeFormat = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function formatTime(value: string | Date) { return timeFormat.format(new Date(value)); }

function errorMessage(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { message?: string } } })?.response?.data;
  return data?.message || fallback;
}

async function load() {
  loading.value = true;
  try {
    const result = await luckyDrawAdminApi.list();
    campaigns.value = result.campaigns;
    taskOptions.value = result.tasks;
  } catch (error) {
    ElMessage.error(errorMessage(error, "活动列表加载失败"));
  } finally {
    loading.value = false;
  }
}

async function loadSchools() {
  try {
    const result = await adminApi.schools({ suppressErrorMessage: true });
    schools.value = result.schools.map((school) => ({ id: school.id, name: school.name, shortName: school.shortName }));
  } catch {
    schools.value = [];
  }
}

onMounted(() => {
  void load();
  void loadSchools();
});

// ---- 编辑 ----

const editorOpen = ref(false);
const saving = ref(false);
const editingId = ref<number | null>(null);
const form = reactive({
  title: "",
  slug: "",
  summary: "",
  rules: "",
  startsAt: new Date() as Date,
  endsAt: new Date() as Date,
  drawAt: new Date() as Date,
  claimDays: 7,
  tasks: [] as string[],
  schoolIds: [] as string[],
  checkpointBonusAt: 0,
  maxTicketsPerUser: 20,
  prizes: [] as LuckyDrawAdminPrize[],
});

function defaultRules() {
  const day = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  return [
    `活动时间：${day.format(form.startsAt)} 至 ${day.format(form.endsAt)}，${day.format(form.drawAt)} 开奖。`,
    "登录后在本页完成任务、到校园打卡点扫码，每完成一项得到一个抽奖码；码越多，中奖机会越大。",
    `每人最多 ${form.maxTicketsPerUser} 个抽奖码，最多中一个奖。`,
    "开奖由系统随机抽取，随机种子和码表摘要会在开奖后公布在本页，可以复核。",
    `中奖后请在 ${form.claimDays} 天内在本页填写领奖信息，过期视为放弃，奖品补抽给其他同学。`,
    "领奖信息只用于发放奖品，发放后即删除电话和地址。",
    "参加活动不需要转发或分享。使用不正当手段（如批量注册账号）获得的抽奖码作废。",
    "奖品为购买的正版商品，本活动与奖品品牌方无合作关系。",
  ].join("\n");
}

function openEditor(item: LuckyDrawAdminCampaign | null) {
  editingId.value = item?.id ?? null;
  const now = new Date();
  const days = (n: number) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);
  Object.assign(form, item ? {
    title: item.title,
    slug: item.slug,
    summary: item.summary,
    rules: item.rules,
    startsAt: new Date(item.startsAt),
    endsAt: new Date(item.endsAt),
    drawAt: new Date(item.drawAt),
    claimDays: item.claimDays,
    tasks: [...item.tasks],
    schoolIds: [...item.schoolIds],
    checkpointBonusAt: item.checkpointBonusAt,
    maxTicketsPerUser: item.maxTicketsPerUser,
    prizes: item.prizes.map((prize) => ({ ...prize })),
  } : {
    title: "",
    slug: "",
    summary: "",
    rules: "",
    startsAt: days(1),
    endsAt: days(15),
    drawAt: days(15),
    claimDays: 7,
    tasks: taskOptions.value.map((task) => task.key),
    schoolIds: [],
    checkpointBonusAt: 0,
    maxTicketsPerUser: 20,
    prizes: [],
  });
  editorOpen.value = true;
}

function addPrize() {
  const rank = Math.min((form.prizes.at(-1)?.rank ?? 0) + 1, 6);
  form.prizes.push({ rank, name: "", quantity: 1, note: "", imageUrl: null });
}

async function save() {
  saving.value = true;
  try {
    const input = {
      ...form,
      title: form.title.trim(),
      slug: form.slug.trim(),
      startsAt: form.startsAt.toISOString(),
      endsAt: form.endsAt.toISOString(),
      drawAt: form.drawAt.toISOString(),
      prizes: form.prizes.filter((prize) => prize.name.trim()).map((prize) => ({ ...prize, imageUrl: prize.imageUrl?.trim() || null })),
    };
    if (editingId.value) await luckyDrawAdminApi.update(editingId.value, input);
    else await luckyDrawAdminApi.create(input);
    editorOpen.value = false;
    ElMessage.success("已保存");
    await load();
  } catch {
    // 请求层已提示。
  } finally {
    saving.value = false;
  }
}

async function publish(item: LuckyDrawAdminCampaign, published: boolean) {
  if (published) {
    try {
      await ElMessageBox.confirm(`发布后所有人都能看到「${item.title}」，开始时间一到就能领码。`, "发布活动", { type: "warning", confirmButtonText: "发布" });
    } catch { return; }
  }
  await luckyDrawAdminApi.publish(item.id, published);
  await load();
}

async function remove(item: LuckyDrawAdminCampaign) {
  try {
    await ElMessageBox.confirm(`删除草稿「${item.title}」？`, "删除", { type: "warning" });
  } catch { return; }
  await luckyDrawAdminApi.remove(item.id);
  await load();
}

async function draw(item: LuckyDrawAdminCampaign) {
  try {
    await ElMessageBox.confirm(`现在为「${item.title}」开奖？共 ${item.tickets} 个码、${item.participants} 人。开奖后结果立即公布，不能重来。`, "开奖", { type: "warning", confirmButtonText: "开奖" });
  } catch { return; }
  try {
    const result = await luckyDrawAdminApi.draw(item.id);
    ElMessage.success(`已开奖：${result.winners} 人中奖`);
    await load();
    openWinners(campaigns.value.find((row) => row.id === item.id) ?? item);
  } catch {
    // 请求层已提示。
  }
}

// ---- 打卡点 ----

const spotsOpen = ref(false);
const spotsLoading = ref(false);
const spots = ref<LuckyDrawAdminCheckpoint[]>([]);
const newSpot = reactive({ name: "", place: "" });

async function loadSpots() {
  if (!current.value) return;
  spotsLoading.value = true;
  try {
    spots.value = await luckyDrawAdminApi.checkpoints(current.value.id);
  } finally {
    spotsLoading.value = false;
  }
}

function openCheckpoints(item: LuckyDrawAdminCampaign) {
  current.value = item;
  spots.value = [];
  spotsOpen.value = true;
  void loadSpots();
}

function spotInput(spot: Pick<LuckyDrawAdminCheckpoint, "name" | "place" | "schoolId" | "enabled" | "sortOrder">) {
  return { name: spot.name.trim(), place: spot.place.trim(), schoolId: spot.schoolId || null, enabled: spot.enabled, sortOrder: spot.sortOrder };
}

async function addSpot() {
  if (!current.value) return;
  await luckyDrawAdminApi.createCheckpoint(current.value.id, spotInput({ name: newSpot.name, place: newSpot.place, schoolId: null, enabled: true, sortOrder: spots.value.length }));
  newSpot.name = "";
  newSpot.place = "";
  await loadSpots();
}

async function saveSpot(spot: LuckyDrawAdminCheckpoint) {
  if (!current.value) return;
  await luckyDrawAdminApi.updateCheckpoint(current.value.id, spot.id, spotInput(spot));
  ElMessage.success("已保存");
}

async function rotateSpot(spot: LuckyDrawAdminCheckpoint) {
  if (!current.value) return;
  try {
    await ElMessageBox.confirm(`给「${spot.name}」换一个二维码？旧卡片马上失效，要重新打印。`, "换码", { type: "warning" });
  } catch { return; }
  await luckyDrawAdminApi.rotateCheckpoint(current.value.id, spot.id);
  await loadSpots();
}

async function removeSpot(spot: LuckyDrawAdminCheckpoint) {
  if (!current.value) return;
  try {
    await ElMessageBox.confirm(`删除打卡点「${spot.name}」？`, "删除", { type: "warning" });
  } catch { return; }
  await luckyDrawAdminApi.removeCheckpoint(current.value.id, spot.id);
  await loadSpots();
}

/** 打卡卡片：A6 竖版（105×148mm，按 300dpi 约 1240×1748），打印后贴在立牌旁边。 */
async function renderCard(spot: LuckyDrawAdminCheckpoint) {
  const campaign = current.value!;
  const url = luckyDrawCheckinUrl(window.location.origin, campaign.slug, spot.token);
  const width = 1240;
  const height = 1748;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const font = (size: number, weight = 400) => `${weight} ${size}px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#0a6b5f";
  ctx.font = font(52, 600);
  ctx.fillText("扫码打卡 · 领抽奖码", width / 2, 190);
  ctx.fillStyle = "#16191d";
  ctx.font = font(104, 700);
  ctx.fillText(spot.name, width / 2, 330, width - 160);
  if (spot.place) {
    ctx.fillStyle = "#4e5661";
    ctx.font = font(44);
    ctx.fillText(spot.place, width / 2, 410, width - 160);
  }
  const qrSource = await QRCode.toDataURL(url, { width: 820, margin: 0, color: { dark: "#16191d", light: "#ffffff" } });
  const qr = new Image();
  await new Promise<void>((resolve, reject) => {
    qr.onload = () => resolve();
    qr.onerror = () => reject(new Error("二维码生成失败"));
    qr.src = qrSource;
  });
  ctx.drawImage(qr, (width - 820) / 2, 500, 820, 820);
  ctx.fillStyle = "#16191d";
  ctx.font = font(48, 600);
  ctx.fillText("用手机相机或微信扫一扫", width / 2, 1420);
  ctx.fillStyle = "#4e5661";
  ctx.font = font(40);
  ctx.fillText("登录拾间后自动打卡，不用转发", width / 2, 1490);
  ctx.fillStyle = "#666e7a";
  ctx.font = font(36);
  ctx.fillText(campaign.title, width / 2, 1640, width - 160);
  return canvas.toDataURL("image/png");
}

async function downloadCard(spot: LuckyDrawAdminCheckpoint) {
  const href = await renderCard(spot);
  const link = document.createElement("a");
  link.href = href;
  link.download = `打卡卡片-${spot.name}.png`;
  link.click();
}

async function downloadAllCards() {
  for (const spot of spots.value.filter((item) => item.enabled)) {
    await downloadCard(spot);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

// ---- 数据 ----

const statsOpen = ref(false);
const stats = ref<Awaited<ReturnType<typeof luckyDrawAdminApi.stats>> | null>(null);

async function openStats(item: LuckyDrawAdminCampaign) {
  current.value = item;
  stats.value = null;
  statsOpen.value = true;
  stats.value = await luckyDrawAdminApi.stats(item.id);
}

// ---- 中奖与发奖 ----

const winnersOpen = ref(false);
const winnersLoading = ref(false);
const winners = ref<LuckyDrawAdminWinner[]>([]);

async function loadWinners() {
  if (!current.value) return;
  winnersLoading.value = true;
  try {
    winners.value = await luckyDrawAdminApi.winners(current.value.id);
  } finally {
    winnersLoading.value = false;
  }
}

function openWinners(item: LuckyDrawAdminCampaign) {
  current.value = item;
  winners.value = [];
  winnersOpen.value = true;
  void loadWinners();
}

async function deliver(row: LuckyDrawAdminWinner) {
  if (!current.value) return;
  let note = "";
  try {
    const result = await ElMessageBox.prompt("发放备注，中奖人能看到（快递单号，或领取的时间地点）。确认后电话和地址会被清掉。", "标记已发放", {
      inputPlaceholder: "选填",
      confirmButtonText: "已发放",
    });
    note = String(result.value || "").trim();
  } catch { return; }
  await luckyDrawAdminApi.deliver(current.value.id, row.id, note || null);
  await loadWinners();
}

async function redraw(row: LuckyDrawAdminWinner) {
  if (!current.value) return;
  try {
    await ElMessageBox.confirm(`作废 ${row.user.nickname} 的${row.prizeRankLabel}，从没中过奖的人里补抽一位？`, "作废补抽", { type: "warning", confirmButtonText: "作废并补抽" });
  } catch { return; }
  const result = await luckyDrawAdminApi.redraw(current.value.id, row.id);
  ElMessage.success(result.replaced ? "已补抽" : "已作废，没有可以补抽的人了");
  await loadWinners();
}

async function copyShippingList() {
  const rows = winners.value.filter((row) => row.status === "submitted");
  if (!rows.length) { ElMessage.info("没有待发放的记录"); return; }
  const text = [
    ["奖品", "领取方式", "姓名", "电话", "地址", "备注", "中奖码"].join("\t"),
    ...rows.map((row) => [
      `${row.prizeRankLabel} ${row.prizeName}`,
      row.claimMethod === "mail" ? "寄送" : "线下领取",
      row.recipientName ?? "",
      row.recipientPhone ?? "",
      row.recipientAddress ?? "",
      row.claimNote ?? "",
      row.code,
    ].join("\t")),
  ].join("\n");
  await navigator.clipboard.writeText(text);
  ElMessage.success(`已复制 ${rows.length} 条，可以直接粘到表格里`);
}
</script>

<style scoped>
.ld-pane { display: flex; flex-direction: column; gap: 12px; }
.ld-toolbar { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.ld-toolbar h3 { margin: 0; font-size: var(--cpu-fs-l); }
.ld-toolbar p { margin: 2px 0 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.ld-toolbar-actions { display: flex; gap: 8px; }
.ld-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }
.ld-card-title { display: flex; align-items: center; gap: 8px; }
.ld-card-head a { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.ld-card-meta { margin: 6px 0 10px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.ld-card-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.ld-card-actions .el-button { margin-left: 0; }
.ld-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
.ld-grid--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ld-hint { width: 100%; margin: 4px 0 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 1.5; }
.ld-prizes { display: flex; width: 100%; flex-direction: column; gap: 6px; }
.ld-prize-row { display: grid; grid-template-columns: 100px 1.2fr 120px 1fr 1fr auto; gap: 6px; align-items: center; }
.ld-spot-add { display: grid; grid-template-columns: 1fr 1.4fr auto auto; gap: 8px; margin-top: 12px; }
.ld-stats h4 { margin: 12px 0 6px; font-size: var(--cpu-fs-m); }
.ld-stats h4:first-child { margin-top: 0; }
.ld-stat-row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid var(--cpu-border-soft); font-size: var(--cpu-fs-s); }
.ld-winners-tools { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
@media (max-width: 720px) {
  .ld-grid, .ld-grid--3 { grid-template-columns: 1fr; }
  .ld-prize-row { grid-template-columns: 1fr 1fr; }
  .ld-spot-add { grid-template-columns: 1fr; }
}
</style>
