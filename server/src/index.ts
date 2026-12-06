import { createServer } from "node:http";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { createApp, startAppWorkers } from "./app";
import { getAndroidUpdateRequirement } from "./services/androidUpdateRequirement";
import { waitForBackgroundOwnership } from "./utils/deploymentWorkers";
import { startAgentTaskRunner } from "./services/agentTask/service";
import { config } from "./config";
import { ensureBuiltinBoards } from "./services/defaultBoards";
import { ensureCollegeFeedSources } from "./services/collegeFeedSources";
import { repairPortalDepartmentBoards } from "./services/portalNoticeCrawler";
import { startScheduler } from "./services/schoolCrawler";
import { loadFeatures } from "./services/siteSettings";
import { loadSchoolModuleOverrides } from "./schools/modules";
import { ensureBuiltinSchools, loadSchools } from "./schools/store";
import { ensureNjmuFeeds } from "./schools/njmu/feeds";
import { ensureNjucmFeeds } from "./schools/njucm/feeds";
import { loadStorageConfig } from "./services/storageConfig";
import { attachJwxtAgentGateway } from "./services/jwxtAgentGateway";
import { remoteGateway } from "./services/jwxtGatewayTransport";
import { loadJwxtAgentRuntimeConfig } from "./services/jwxtAgentConfig";
import { attachVoiceHubGateway, voiceHubProxyConfig } from "./services/voiceHubProxy";
import { attachQqBotWebSocketGateway } from "./services/qqbot/connection";
import { startAccountDeletionWorker } from "./services/accountDeletion";
import { drainTopicViews } from "./services/topicViewCounter";
import { backfillTreeholeNotifyCategories } from "./services/treeholeNotifyChannels";

// Node 默认每个地址族只等 250ms：生产机到海外（如 PubChem）的 IPv4 握手常常超过这个时间，
// 随后改试 IPv6，而本机没有 IPv6 路由，整次连接就失败了（curl 不受影响）。放宽到 2.5 秒。
setDefaultAutoSelectFamilyAttemptTimeout(2_500);

async function start() {
  const managedRelease = Boolean(process.env.CPU_WEB_RELEASE_SHA);
  await loadJwxtAgentRuntimeConfig().catch((error) => {
    if (managedRelease) throw error;
    console.warn("[jwxt-agent] 加载后台配置失败，暂时使用环境变量配置", error);
  });
  const createdBoards = await ensureBuiltinBoards().catch((e) => {
    if (managedRelease) throw e;
    console.warn("ensureBuiltinBoards failed:", e?.message);
    return [];
  });
  if (createdBoards.length) {
    console.log(`🏛️  已同步默认板块: ${createdBoards.map((board) => board.name).join("、")}`);
  }
  // 学院通知源缺了只是少一路公告，不影响启动。
  const createdColleges = await ensureCollegeFeedSources().catch((e) => {
    console.warn("ensureCollegeFeedSources failed:", e?.message);
    return [];
  });
  if (createdColleges.length) {
    console.log(`🕷️  已补充学院通知源: ${createdColleges.map((college) => college.name).join("、")}`);
  }
  const repairedPortalBoards = await repairPortalDepartmentBoards().catch((e) => {
    console.warn("repairPortalDepartmentBoards failed:", e?.message);
    return 0;
  });
  if (repairedPortalBoards > 0) {
    console.log(`🧹  已清理门户部门名称异常板块: ${repairedPortalBoards} 个`);
  }
  // 补不上只是树洞提醒暂时不转发到 QQ／微信，不影响启动，下次启动再试。
  await backfillTreeholeNotifyCategories().catch((e) => {
    console.warn("backfillTreeholeNotifyCategories failed:", e?.message);
  });
  // 首页摘要依赖功能开关和全局置顶的内存快照。必须在开始接收请求前完成加载，
  // 否则重启后的首个请求会把空置顶列表写进共享首页缓存。
  await loadFeatures().catch((e) => {
    if (managedRelease) throw e;
    console.warn("loadFeatures failed:", e?.message);
  });
  // 学校表要先于各校功能开关载入：开关只认已登记的学校。
  await ensureBuiltinSchools().then(loadSchools).catch((e) => {
    console.warn("loadSchools failed:", e?.message);
  });
  // 南医、南中医的公告机器人、爬虫源和公告板块；蓝绿两个实例同时启动时其中一个建表冲突无妨。
  await ensureNjmuFeeds().catch((e) => {
    console.warn("ensureNjmuFeeds failed:", e?.message);
  });
  await ensureNjucmFeeds().catch((e) => {
    console.warn("ensureNjucmFeeds failed:", e?.message);
  });
  await loadSchoolModuleOverrides().catch((e) => {
    console.warn("loadSchoolModuleOverrides failed:", e?.message);
  });
  await loadStorageConfig().catch((e) => {
    if (managedRelease) throw e;
    console.warn("loadStorageConfig failed:", e?.message);
  });

  // Persist the rollout once before accepting requests, never per device.
  await getAndroidUpdateRequirement();
  const app = createApp({ workers: false });
  if (remoteGateway) await remoteGateway.start();
  const server = createServer(app);
  attachJwxtAgentGateway(server);
  attachQqBotWebSocketGateway(server);
  attachVoiceHubGateway(server);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[lifecycle] 收到 ${signal}，等待现有请求完成后退出`);
    const forceExit = setTimeout(() => {
      console.error("[lifecycle] 优雅退出超时，强制结束进程");
      process.exit(1);
    }, 120_000);
    forceExit.unref();
    server.close((error) => {
      if (error) {
        console.error("[lifecycle] 服务关闭失败", error);
        process.exit(1);
        return;
      }
      // 合并中的帖子浏览数在退出前写回数据库。
      void drainTopicViews().then(() => {
        clearTimeout(forceExit);
        process.exit(0);
      }, (error) => {
        console.error("[lifecycle] Failed to drain topic views", error);
        process.exit(1);
      });
    });
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  server.listen(config.port, process.env.CPU_WEB_LISTEN_HOST || "0.0.0.0", () => {
    console.log(`🚀 CPU-web 后端已启动:  http://localhost:${config.port}`);
    console.log(`   健康检查:           http://localhost:${config.port}/api/health`);
    console.log(`   药苑之声:           http://localhost:${config.port}${voiceHubProxyConfig.path}`);
    console.log("   宿舍电费查询:       远程校园 Agent");
    waitForBackgroundOwnership(() => {
      startAgentTaskRunner();
      startAppWorkers();
      startScheduler();
      startAccountDeletionWorker();
    });
  });
}

start().catch((error) => {
  console.error("CPU-web 后端启动失败", error);
  process.exit(1);
});
