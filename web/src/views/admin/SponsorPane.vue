<template>
  <div class="sponsor-pane admin-sections">
    <dl class="stats-grid" v-loading="overviewLoading" aria-label="赞助概况">
      <div><dt>累计赞助</dt><dd>¥{{ overview.totalAmount || "0.00" }}</dd></div>
      <div><dt>赞助人数</dt><dd>{{ overview.sponsorCount || 0 }}</dd></div>
      <div><dt>今日赞助</dt><dd>¥{{ overview.todayAmount || "0.00" }}</dd></div>
      <div><dt>本月赞助</dt><dd>¥{{ overview.monthAmount || "0.00" }}</dd></div>
      <div><dt>待支付订单</dt><dd>{{ overview.pendingOrders || 0 }}</dd></div>
    </dl>

    <section class="sponsor-panel config-panel" aria-labelledby="sponsor-config">
      <header class="panel-head">
        <h2 id="sponsor-config">赞助配置</h2>
        <el-button type="primary" :loading="savingConfig" :disabled="configLoading || savingConfig" @click="saveConfig">保存配置</el-button>
      </header>
      <p class="section-desc">设置个人中心的赞助说明、可选金额和鸣谢墙。</p>
      <div class="config-grid" v-loading="configLoading">
        <label class="sponsor-field">
          <span>标题</span>
          <el-input v-model="config.title" maxlength="40" />
        </label>
        <label class="sponsor-field">
          <span>预设金额（元）</span>
          <el-input v-model="presetAmountsText" placeholder="用逗号分隔，如 5, 10, 20, 50" />
        </label>
        <label class="sponsor-field field--wide">
          <span>说明文案</span>
          <el-input v-model="config.description" type="textarea" :rows="2" maxlength="300" />
        </label>
        <label class="sponsor-field">
          <span>最低金额（元）</span>
          <el-input v-model="config.minAmount" inputmode="decimal" />
        </label>
        <label class="sponsor-field">
          <span>最高金额（元）</span>
          <el-input v-model="config.maxAmount" inputmode="decimal" />
        </label>
        <div class="switch-row">
          <span>启用鸣谢墙</span>
          <el-switch v-model="config.wallEnabled" aria-label="启用鸣谢墙" />
        </div>
        <div class="switch-row">
          <span>允许留言</span>
          <el-switch v-model="config.allowMessage" aria-label="允许留言" />
        </div>
      </div>

      <div class="category-config-head">
        <h3>赞助类别</h3>
        <el-button plain :disabled="configLoading" @click="addCategory"><SjIcon name="plus" />新增类别</el-button>
      </div>
      <p class="section-desc">历史订单保留提交时的类别名称。</p>
      <div class="category-config-list" ref="categoryList">
        <article v-for="(category, index) in config.categories" :key="categoryKey(category)" class="category-config-card">
          <header class="category-config-title">
            <h4>{{ category.title || `赞助类别 ${index + 1}` }}</h4>
            <div class="category-actions">
              <div class="switch-row">
                <span>默认选中</span>
                <el-switch
                  :model-value="category.featured"
                  :aria-label="`默认选中${category.title || '类别 ' + (index + 1)}`"
                  @change="setFeaturedCategory(index, Boolean($event))"
                />
              </div>
              <div class="switch-row">
                <span>{{ category.enabled ? "已启用" : "已停用" }}</span>
                <el-switch v-model="category.enabled" :aria-label="`启用${category.title || '类别 ' + (index + 1)}`" />
              </div>
              <el-button
                text type="danger"
                :aria-label="`删除${category.title || '类别 ' + (index + 1)}`"
                :disabled="config.categories.length <= 1"
                @click="removeCategory(index)"
              >删除</el-button>
            </div>
          </header>
          <div class="config-grid category-fields">
            <label class="sponsor-field">
              <span>类别名称</span>
              <el-input v-model="category.title" maxlength="40" />
            </label>
            <label class="sponsor-field">
              <span>稳定标识（保存后勿改）</span>
              <el-input v-model="category.id" maxlength="40" placeholder="app-store-2026" />
            </label>
            <label class="sponsor-field">
              <span>目标金额（元，留空为长期支持）</span>
              <el-input v-model="category.goalAmount" inputmode="decimal" placeholder="750.00" />
            </label>
            <label class="sponsor-field">
              <span>截止日期（留空为长期）</span>
              <input v-model="category.deadline" class="native-date-input" type="date" />
            </label>
            <label class="sponsor-field field--wide">
              <span>类别说明</span>
              <el-input v-model="category.description" type="textarea" :rows="2" maxlength="200" />
            </label>
          </div>
        </article>
      </div>
    </section>

    <section class="sponsor-panel" aria-labelledby="sponsor-orders">
      <header class="panel-head">
        <h2 id="sponsor-orders">赞助订单</h2>
        <el-button :loading="ordersLoading" :disabled="ordersLoading" @click="reloadOrders">刷新</el-button>
      </header>
      <p class="section-desc">可修改展示方式、关闭待支付订单，或在对账后手动修复状态。</p>
      <div class="filters">
        <el-input v-model="filters.q" clearable aria-label="搜索赞助订单" placeholder="订单号 / 用户 / 流水号" @keyup.enter="searchOrders" />
        <el-select v-model="filters.status" aria-label="订单状态">
          <el-option label="全部状态" value="all" />
          <el-option label="待支付" value="pending" />
          <el-option label="已支付" value="paid" />
          <el-option label="已关闭" value="closed" />
        </el-select>
        <el-select v-model="filters.categoryId" aria-label="赞助类别">
          <el-option label="全部类别" value="all" />
          <el-option v-for="category in config.categories" :key="categoryKey(category)" :label="category.title" :value="category.id" />
        </el-select>
        <el-button type="primary" :loading="ordersLoading" :disabled="ordersLoading" @click="searchOrders">查询</el-button>
      </div>
      <el-table :data="orders" v-loading="ordersLoading" border size="small" class="interactive-table">
        <el-table-column label="订单号 / 时间" min-width="208">
          <template #default="{ row }">
            <span class="order-number">{{ row.outTradeNo }}</span>
            <span class="order-detail">{{ fmtDate(row.paidAt || row.createdAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="用户" min-width="104">
          <template #default="{ row }">
            {{ row.user?.nickname || "—" }}
            <span class="order-detail">{{ row.user?.username }}</span>
          </template>
        </el-table-column>
        <el-table-column label="金额 / 方式" width="100">
          <template #default="{ row }">
            <strong>¥{{ row.amount }}</strong>
            <span class="order-detail">{{ paymentLabel(row.payType) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="categoryTitle" label="赞助类别" min-width="134" show-overflow-tooltip />
        <el-table-column label="状态" width="76">
          <template #default="{ row }">
            <el-tag size="small" :type="statusType(row.status)">{{ statusText(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="展示" width="102">
          <template #default="{ row }">
            <el-select v-model="row.displayMode" :aria-label="`订单 ${row.outTradeNo} 的展示方式`" size="small" :disabled="isOrderBusy(row)" @change="saveOrder(row, { displayMode: row.displayMode })">
              <el-option label="公开" value="public" />
              <el-option label="匿名" value="anonymous" />
              <el-option label="隐藏" value="hidden" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column prop="message" label="留言" min-width="116" show-overflow-tooltip />
        <el-table-column label="操作" width="184">
          <template #default="{ row }">
            <el-button v-if="row.status === 'pending'" text size="small" :loading="isOrderBusy(row)" :disabled="isOrderBusy(row)" @click="saveOrder(row, { status: 'closed' })">关闭</el-button>
            <el-button v-if="row.status !== 'paid'" text size="small" type="warning" :loading="isOrderBusy(row)" :disabled="isOrderBusy(row)" @click="markPaid(row)">标记已付</el-button>
            <el-button text size="small" :disabled="isOrderBusy(row)" @click="editMessage(row)">改留言</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="record-list" v-loading="ordersLoading">
        <article v-for="row in orders" :key="row.id" class="record-card">
          <header class="record-head">
            <strong>¥{{ row.amount }}</strong>
            <el-tag :type="statusType(row.status)">{{ statusText(row.status) }}</el-tag>
          </header>
          <dl class="record-meta">
            <dt>订单号</dt><dd>{{ row.outTradeNo }}</dd>
            <dt>用户</dt><dd>{{ row.user?.nickname || "—" }} <span class="muted">{{ row.user?.username }}</span></dd>
            <dt>类别</dt><dd>{{ row.categoryTitle || "支持拾间" }}</dd>
            <dt>方式</dt><dd>{{ paymentLabel(row.payType) }}</dd>
            <dt>留言</dt><dd>{{ row.message || "—" }}</dd>
            <dt>时间</dt><dd>{{ fmtDate(row.paidAt || row.createdAt) }}</dd>
          </dl>
          <div class="record-display">
            <span>展示方式</span>
            <el-select v-model="row.displayMode" :aria-label="`订单 ${row.outTradeNo} 的展示方式`" :disabled="isOrderBusy(row)" @change="saveOrder(row, { displayMode: row.displayMode })">
              <el-option label="公开" value="public" />
              <el-option label="匿名" value="anonymous" />
              <el-option label="隐藏" value="hidden" />
            </el-select>
          </div>
          <div class="record-actions">
            <el-button v-if="row.status === 'pending'" text :loading="isOrderBusy(row)" :disabled="isOrderBusy(row)" @click="saveOrder(row, { status: 'closed' })">关闭</el-button>
            <el-button v-if="row.status !== 'paid'" text type="warning" :loading="isOrderBusy(row)" :disabled="isOrderBusy(row)" @click="markPaid(row)">标记已付</el-button>
            <el-button text :disabled="isOrderBusy(row)" @click="editMessage(row)">改留言</el-button>
          </div>
        </article>
        <el-empty v-if="!ordersLoading && !orders.length" description="暂无订单" />
      </div>
      <el-pagination
        v-if="ordersTotal > filters.size"
        layout="prev, pager, next, total"
        :pager-count="5"
        :page-size="filters.size"
        :total="ordersTotal"
        v-model:current-page="filters.page"
        @current-change="reloadOrders"
      />
    </section>

    <section class="sponsor-panel" aria-labelledby="sponsor-logs">
      <header class="panel-head">
        <h2 id="sponsor-logs">回调日志</h2>
        <el-button :loading="logsLoading" @click="reloadLogs">刷新</el-button>
      </header>
      <p class="section-desc">查看易支付通知的原始参数、验签和处理结果，排查到账问题。</p>
      <el-table :data="logs" v-loading="logsLoading" border size="small" class="log-table">
        <el-table-column prop="createdAt" label="时间" min-width="150">
          <template #default="{ row }">{{ fmtDate(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column prop="outTradeNo" label="订单号" min-width="180" show-overflow-tooltip />
        <el-table-column label="验签" width="80">
          <template #default="{ row }"><el-tag size="small" :type="row.signOk ? 'success' : 'danger'">{{ row.signOk ? "通过" : "失败" }}</el-tag></template>
        </el-table-column>
        <el-table-column label="处理" width="80">
          <template #default="{ row }"><el-tag size="small" :type="row.handled ? 'success' : 'info'">{{ row.handled ? "已处理" : "未处理" }}</el-tag></template>
        </el-table-column>
        <el-table-column prop="result" label="结果" min-width="130" />
        <el-table-column prop="rawPayload" label="原始参数" min-width="260" show-overflow-tooltip />
      </el-table>
      <div class="log-list" v-loading="logsLoading">
        <article v-for="log in logs" :key="log.id" class="record-card">
          <header class="record-head">
            <strong>{{ log.outTradeNo || "—" }}</strong>
            <el-tag :type="log.handled ? 'success' : 'info'">{{ log.handled ? "已处理" : "未处理" }}</el-tag>
          </header>
          <dl class="record-meta">
            <dt>时间</dt><dd>{{ fmtDate(log.createdAt) }}</dd>
            <dt>验签</dt><dd><el-tag :type="log.signOk ? 'success' : 'danger'">{{ log.signOk ? "通过" : "失败" }}</el-tag></dd>
            <dt>结果</dt><dd>{{ log.result || "—" }}</dd>
          </dl>
          <details v-if="log.rawPayload">
            <summary>原始参数</summary>
            <code>{{ log.rawPayload }}</code>
          </details>
        </article>
        <el-empty v-if="!logsLoading && !logs.length" description="暂无回调日志" />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { adminApi, type SponsorConfig } from "@/api/admin";
import { fmtDate } from "@/utils/format";
import SjIcon from "@/views/search/SjIcon.vue";

const overview = ref<any>({});
const overviewLoading = ref(false);
const configLoading = ref(false);
const savingConfig = ref(false);
const ordersLoading = ref(false);
const logsLoading = ref(false);
const orderBusyId = ref<number | null>(null);
const orders = ref<any[]>([]);
const logs = ref<any[]>([]);
const ordersTotal = ref(0);
const presetAmountsText = ref("");
const config = reactive<SponsorConfig>({
  title: "赞助本站",
  description: "",
  presetAmounts: [5, 10, 20, 50],
  minAmount: "1.00",
  maxAmount: "9999.00",
  wallEnabled: true,
  allowMessage: true,
  assistantPointsPerYuan: 1,
  categories: [
    {
      id: "app-store-2026",
      title: "App Store 首年上架计划",
      description: "用于 2026 年 Apple Developer Program 与 App Store 首年上架相关费用。",
      goalAmount: "750.00",
      deadline: "2026-09-30",
      enabled: true,
      featured: true,
    },
    {
      id: "general",
      title: "支持拾间",
      description: "用于服务器、校园服务与长期维护。",
      goalAmount: null,
      deadline: null,
      enabled: true,
      featured: false,
    },
  ],
});
const filters = reactive({ q: "", status: "all", categoryId: "all", page: 1, size: 20 });
let sponsorOrdersSeq = 0;

onMounted(async () => {
  await Promise.all([reloadOverview(), reloadConfig(), reloadOrders(), reloadLogs()]);
});

async function reloadOverview() {
  overviewLoading.value = true;
  try { overview.value = await adminApi.sponsorOverview(); }
  finally { overviewLoading.value = false; }
}

async function reloadConfig() {
  configLoading.value = true;
  try {
    Object.assign(config, await adminApi.sponsorConfig());
    presetAmountsText.value = config.presetAmounts.join(",");
  } finally { configLoading.value = false; }
}

async function saveConfig() {
  if (savingConfig.value) return;
  savingConfig.value = true;
  try {
    const amounts = presetAmountsText.value.split(/[,，\s]+/).map((item) => Number(item)).filter((item) => Number.isFinite(item) && item > 0);
    const categories = config.categories.map((category) => ({
      ...category,
      id: category.id.trim().toLowerCase(),
      title: category.title.trim(),
      description: category.description.trim(),
      goalAmount: String(category.goalAmount ?? "").trim() || null,
      deadline: String(category.deadline ?? "").trim() || null,
    }));
    Object.assign(config, await adminApi.updateSponsorConfig({ ...config, presetAmounts: amounts, categories }));
    presetAmountsText.value = config.presetAmounts.join(",");
    ElMessage.success("赞助配置已保存");
  } finally { savingConfig.value = false; }
}

// 稳定标识本身可编辑。按对象分配渲染键，输入时不会重建整张卡片或丢失焦点。
const categoryList = ref<HTMLElement>();
const categoryKeys = new WeakMap<SponsorConfig["categories"][number], symbol>();
function categoryKey(category: SponsorConfig["categories"][number]) {
  let key = categoryKeys.get(category);
  if (!key) {
    key = Symbol();
    categoryKeys.set(category, key);
  }
  return key;
}

async function addCategory() {
  const existing = new Set(config.categories.map((category) => category.id));
  let suffix = config.categories.length + 1;
  while (existing.has(`category-${suffix}`)) suffix += 1;
  config.categories.push({
    id: `category-${suffix}`,
    title: "新的赞助类别",
    description: "",
    goalAmount: null,
    deadline: null,
    enabled: true,
    featured: false,
  });
  await nextTick();
  const card = categoryList.value?.lastElementChild;
  card?.scrollIntoView({ block: "start" });
  card?.querySelector<HTMLInputElement>("input[type=text]")?.focus({ preventScroll: true });
}

function removeCategory(index: number) {
  if (config.categories.length <= 1) return;
  const [removed] = config.categories.splice(index, 1);
  if (removed?.featured && config.categories.length) config.categories[0].featured = true;
}

function setFeaturedCategory(index: number, featured: boolean) {
  config.categories.forEach((category, categoryIndex) => {
    category.featured = featured && categoryIndex === index;
  });
}

function searchOrders() {
  filters.page = 1;
  return reloadOrders();
}

const paymentLabels: Record<string, string> = { alipay: "支付宝", wxpay: "微信支付", qqpay: "QQ 钱包" };
function paymentLabel(type: string) {
  return paymentLabels[type] || type || "—";
}

async function reloadOrders() {
  const seq = ++sponsorOrdersSeq;
  ordersLoading.value = true;
  try {
    const r = await adminApi.sponsorOrders(filters);
    if (seq === sponsorOrdersSeq) {
      orders.value = r.list;
      ordersTotal.value = r.total;
    }
  } finally {
    if (seq === sponsorOrdersSeq) ordersLoading.value = false;
  }
}

async function reloadLogs() {
  logsLoading.value = true;
  try { logs.value = (await adminApi.sponsorLogs({ page: 1, size: 20 })).list; }
  finally { logsLoading.value = false; }
}

function statusText(status: string) {
  if (status === "paid") return "已支付";
  if (status === "closed") return "已关闭";
  return "待支付";
}

function statusType(status: string) {
  if (status === "paid") return "success";
  if (status === "closed") return "info";
  return "warning";
}

async function saveOrder(row: any, patch: Record<string, unknown>) {
  await runOrderAction(row, async () => {
    try {
      const updated = await adminApi.updateSponsorOrder(row.id, patch as any);
      Object.assign(row, updated);
      await reloadOverview();
      ElMessage.success("订单已更新");
    } catch (error) {
      await reloadOrders().catch(() => undefined);
      throw error;
    }
  });
}

function isOrderBusy(row: any) {
  return orderBusyId.value === row.id;
}

async function runOrderAction(row: any, action: () => Promise<void>) {
  if (orderBusyId.value !== null) return;
  orderBusyId.value = row.id;
  try {
    await action();
  } finally {
    orderBusyId.value = null;
  }
}

async function markPaid(row: any) {
  await runOrderAction(row, async () => {
    const snapshot = { ...row };
    const confirmed = await ElMessageBox.confirm(
      `确认将订单 ${row.outTradeNo} 标记为已支付？这会累计用户赞助金额。`,
      "手动修复订单",
      { type: "warning" }
    ).then(() => true).catch(() => false);
    if (!confirmed) return;
    try {
      const updated = await adminApi.updateSponsorOrder(row.id, { status: "paid" });
      Object.assign(row, updated);
      await reloadOverview();
      ElMessage.success("订单已更新");
    } catch (error) {
      Object.assign(row, snapshot);
      throw error;
    }
  });
}

async function editMessage(row: any) {
  await runOrderAction(row, async () => {
    let value: string | null = null;
    try {
      ({ value } = await ElMessageBox.prompt("修改赞助留言", "赞助留言", {
        inputValue: row.message || "",
        inputType: "textarea",
        inputValidator: (v) => String(v || "").length <= 80 || "最多 80 字",
      }));
    } catch {
      return;
    }
    const snapshot = { ...row };
    try {
      const updated = await adminApi.updateSponsorOrder(row.id, { message: value || "" });
      Object.assign(row, updated);
      await reloadOverview();
      ElMessage.success("订单已更新");
    } catch (error) {
      Object.assign(row, snapshot);
      throw error;
    }
  });
}
</script>

<style scoped>
.sponsor-pane {
  container: sponsor / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  color: var(--cpu-text);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.stats-grid, .sponsor-panel {
  min-width: 0;
  background: var(--cpu-card);
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
}
.stats-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) repeat(4, minmax(0, 1fr));
  align-items: center;
  margin: 0;
  padding-block: 18px;
}
.stats-grid > div { padding-inline: clamp(12px, 2cqi, 28px); }
.stats-grid > div + div { border-inline-start: 1px solid var(--cpu-border-soft); }
.stats-grid dt, .record-meta dt, .muted { color: var(--cpu-text-muted); font-size: 13px; }
.stats-grid dd { margin: 4px 0 0; font-size: clamp(18px, 2cqi, 24px); font-weight: 600; line-height: 1.3; }
.stats-grid > div:first-child dd { color: var(--cpu-primary); }
.sponsor-panel {
  --panel-padding: clamp(14px, 2cqi, 24px);
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 0 var(--panel-padding) var(--panel-padding);
}
.panel-head, .category-config-head, .category-config-title, .record-head, .switch-row, .record-display {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.panel-head {
  padding-block: 14px 10px;
  margin-bottom: -10px;
  border-radius: var(--cpu-radius-l) var(--cpu-radius-l) 0 0;
  background: var(--cpu-card);
}
.panel-head h2, .category-config-head h3, .category-config-title h4 {
  margin: 0;
  min-width: 0;
  font-size: 16px;
  line-height: 1.45;
  font-weight: 600;
  color: var(--cpu-text);
}
.category-config-title h4 { font-size: 15px; }
.section-desc { margin: -8px 0 0; color: var(--cpu-text-secondary); font-size: 13px; line-height: 1.65; }
@media (min-height: 540px) {
  .config-panel .panel-head {
    position: sticky;
    top: 0;
    z-index: 3;
    padding-inline: var(--panel-padding);
    margin-inline: calc(-1 * var(--panel-padding));
  }
  .config-panel :deep(:is(input, textarea, button)), .category-config-card { scroll-margin-top: 80px; }
}
.config-grid, .category-config-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.config-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: end; gap: 14px 20px; }
.sponsor-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.sponsor-field > span, .switch-row, .record-display { color: var(--cpu-text-secondary); font-size: 13px; font-weight: 500; }
.field--wide { grid-column: 1 / -1; }
.switch-row { gap: 10px; }
.switch-row :deep(.el-switch) { flex: none; }
.category-config-head { padding-top: 16px; border-top: 1px solid var(--cpu-border-soft); }
.category-config-head :deep(.sj-icon) { margin-inline-end: 6px; }
.category-config-card, .record-card {
  min-width: 0;
  border-radius: var(--cpu-radius-m);
  padding: clamp(12px, 1.6cqi, 20px);
  border: 1px solid var(--cpu-border-soft);
  background: var(--cpu-bg);
  color: var(--cpu-text);
}
.category-config-title {
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--cpu-border-soft);
}
.category-actions { display: flex; align-items: center; flex: none; gap: 20px; }
.category-actions :deep(.el-button) { padding-inline: 8px; }
.sponsor-pane :deep(.el-input__wrapper), .sponsor-pane :deep(.el-select__wrapper),
.sponsor-pane :deep(.el-textarea__inner), .native-date-input {
  min-width: 0;
  min-height: 36px;
  border-radius: 8px;
  color: var(--cpu-text);
  background-color: var(--cpu-card);
}
.native-date-input {
  display: block;
  box-sizing: border-box;
  width: 100%;
  padding: 0 10px;
  border: 1px solid var(--cpu-border);
  font: inherit;
  line-height: 1.5;
}
.native-date-input:focus { outline: 1px solid var(--cpu-primary); outline-offset: -1px; }
.filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 140px minmax(160px, .6fr) 88px;
  align-items: center;
  gap: 10px;
}
.order-number, .order-detail { display: block; overflow-wrap: anywhere; }
.order-detail { margin-top: 3px; font-size: 12px; color: var(--cpu-text-muted); }
.sponsor-pane :deep(.el-table) { width: 100%; border-radius: 8px; font-size: 13px; }
.sponsor-pane :deep(.el-table .el-button + .el-button), .record-actions :deep(.el-button) { margin-left: 0; }
.sponsor-pane :deep(.el-table .el-button) { padding-inline: 6px; }
.record-list, .log-list {
  display: none;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 328px), 1fr));
  gap: 12px;
}
.record-card { display: flex; flex-direction: column; gap: 12px; }
.record-head { align-items: flex-start; }
.record-head strong { font-size: 14px; line-height: 1.5; }
.record-list .record-head strong { font-size: 18px; }
.record-head :deep(.el-tag) { flex: none; }
.record-meta {
  margin: 0;
  display: grid;
  gap: 8px 14px;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
}
.record-meta dd { margin: 0; font-size: 13px; }
.record-display { margin-top: auto; border-top: 1px solid var(--cpu-border-soft); padding-top: 12px; }
.record-display :deep(.el-select) { width: min(55%, 154px); }
.record-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.record-actions :deep(.el-button) { flex: 1 0 auto; min-height: 40px; padding-inline: 8px; }
.record-card details { margin-top: auto; border-top: 1px solid var(--cpu-border-soft); }
.record-card summary { cursor: pointer; padding-block: 12px; color: var(--cpu-primary); }
.record-card code { display: block; white-space: pre-wrap; font: 12px/1.7 var(--cpu-font-mono); }
.sponsor-pane :deep(.el-empty) { grid-column: 1 / -1; }
.sponsor-pane :deep(.el-pagination) { justify-content: flex-end; }

@container sponsor (max-width: 1099px) {
  .interactive-table { display: none; }
  .record-list { display: grid; }
}
@container sponsor (max-width: 939px) {
  .log-table { display: none; }
  .log-list { display: grid; }
}
@container sponsor (max-width: 699px) {
  .stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 0; padding: 14px 0; }
  .stats-grid > div:first-child {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 0 0 12px;
    margin-inline: 14px;
    border-bottom: 1px solid var(--cpu-border-soft);
  }
  .stats-grid > div:first-child dt { flex: none; font-size: 14px; color: var(--cpu-text-secondary); }
  .stats-grid > div:first-child dd { margin: 0; font-size: 22px; text-align: end; }
  .stats-grid > div:nth-child(even) { border-inline-start: 0; }
  .stats-grid dd { margin-top: 2px; }
  .category-config-title { align-items: stretch; flex-direction: column; gap: 4px; }
  .category-actions { justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .category-actions .switch-row { gap: 6px; }
  .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters > :first-child, .filters > :last-child { grid-column: 1 / -1; }
}
@container sponsor (max-width: 559px) {
  .config-grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .config-grid:not(.category-fields) .switch-row + .switch-row { margin-top: -8px; }
  .sponsor-panel { gap: 14px; }
  .category-config-title { margin-bottom: 12px; padding-bottom: 6px; }
  .sponsor-pane :deep(.el-pagination) { justify-content: center; }
  .record-actions :deep(.el-button) { font-size: 13px; padding-inline: 6px; }
}
@container sponsor (max-width: 479px) {
  .sponsor-pane :deep(.el-pagination) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    --el-pagination-item-gap: 0px;
  }
  .sponsor-pane :deep(.el-pagination__total) { grid-column: 2; grid-row: 1; justify-content: center; }
  .sponsor-pane :deep(.el-pagination .el-pager) {
    grid-column: 1 / -1;
    grid-row: 2;
    flex-wrap: wrap;
    justify-content: center;
  }
}
@container sponsor (max-width: 331px) {
  .category-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 12px; }
  .category-actions > .switch-row { gap: 4px; }
  .category-actions > .el-button { grid-area: 1 / 2 / 3; }
  .record-meta { column-gap: 8px; }
}
@media (pointer: coarse), (max-width: 1023px) {
  .sponsor-pane :deep(.el-switch), .sponsor-pane :deep(.el-input__wrapper),
  .sponsor-pane :deep(.el-select__wrapper), .sponsor-pane :deep(.el-button), .native-date-input { min-height: 44px; }
  .sponsor-pane :deep(.el-input__inner), .sponsor-pane :deep(.el-textarea__inner), .native-date-input { font-size: 16px; }
  .sponsor-pane :deep(.el-switch__core) { min-width: 44px; }
  .sponsor-pane :deep(.el-pagination) {
    --el-pagination-button-width: 44px;
    --el-pagination-button-height: 44px;
  }
  .sponsor-field > span { font-size: 14px; }
  .panel-head { padding-block: 10px; }
}
</style>
