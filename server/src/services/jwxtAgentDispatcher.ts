import { z } from "zod";
import { Errors } from "../utils/response";
import * as jwxt from "./jwxtFacade";
import { crawlSchoolFeedSource, fetchSchoolFeedDetails, SCHOOL_FEED_DETAIL_BATCH } from "./schoolCrawlerCore";
import { PORTAL_NOTICE_MAX_PAGE_SIZE } from "./portalNotices";
import { queryDormElectricFromCampus } from "./dormElectricCampus";
import { scheduleAgentSelfUpdate } from "./agentSelfUpdate";
import { readAgentUpdateReport } from "./agentUpdateStatus";
import type { JwxtAgentAction } from "./jwxtAgentProtocol";
import { I_SERVICE_ICON_PATH_PATTERN } from "./jwxtClient";
import { jwxtRecordsArgsSchema } from "./jwxtRecords";

const emptySchema = z.object({}).strict();
const loginSchema = z.object({
  pendingId: z.string().min(8).max(2048),
  username: z.string().min(1).max(128),
  password: z.string().min(1).max(1024),
  captcha: z.string().max(64).optional(),
}).strict();
const tokenSchema = z.object({ token: z.string().min(1).max(512) }).strict();
const sessionSnapshotSchema = z.object({
  version: z.literal(1),
  jar: z.record(z.record(z.string().max(8192))),
  username: z.string().max(128),
  createdAt: z.number().finite(),
  lastSeenAt: z.number().finite(),
}).strict();
const handoffSchema = z.object({
  handoff: z.object({
    id: z.string().min(32).max(128),
    callbackUrl: z.string().url().max(4096),
    cookies: z.record(z.record(z.string())),
    username: z.string().min(1).max(128),
    issuedAt: z.number().int(),
  }).strict(),
}).strict();

export async function dispatchJwxtAgentAction(action: JwxtAgentAction, payload: unknown): Promise<unknown> {
  switch (action) {
    case "login.begin":
      emptySchema.parse(payload);
      return jwxt.beginLogin();
    case "login.submit-handoff":
      return jwxt.submitLoginForHandoff(loginSchema.parse(payload));
    case "login.submit-legacy":
      return jwxt.submitLogin(loginSchema.parse(payload));
    case "session.consume-handoff": {
      const input = handoffSchema.parse(payload);
      return jwxt.consumeLoginHandoff(input.handoff);
    }
    case "session.logout":
      return jwxt.logout(tokenSchema.parse(payload).token);
    case "session.status": {
      const input = z.object({ token: z.string().min(1).max(512).nullish() }).strict().parse(payload);
      return jwxt.getStatus(input.token);
    }
    case "session.stats":
      emptySchema.parse(payload);
      return jwxt.sessionStats();
    case "session.export-snapshot":
      return jwxt.exportSessionSnapshot(tokenSchema.parse(payload).token);
    case "session.import-snapshot": {
      const input = tokenSchema.extend({ snapshot: sessionSnapshotSchema }).strict().parse(payload);
      return jwxt.importSessionSnapshot(input.token, input.snapshot);
    }
    case "jwxt.schedule": {
      const input = tokenSchema.extend({ semester: z.string().max(64).optional(), week: z.string().max(16).optional() }).parse(payload);
      return jwxt.getSchedule(input.token, input);
    }
    case "jwxt.grades": {
      const input = tokenSchema.extend({ semester: z.string().max(64).optional(), refresh: z.boolean().optional() }).parse(payload);
      return jwxt.getGrades(input.token, input);
    }
    case "jwxt.midterm-grades": {
      const input = tokenSchema.extend({ semester: z.string().max(64).optional() }).parse(payload);
      return jwxt.getMidtermGrades(input.token, input);
    }
    case "jwxt.exams": {
      const input = tokenSchema.extend({ semester: z.string().max(64).optional(), type: z.string().max(32).optional() }).parse(payload);
      return jwxt.getExams(input.token, input);
    }
    case "jwxt.calendar": {
      const input = tokenSchema.extend({ semester: z.string().max(64).optional() }).strict().parse(payload);
      return jwxt.getCalendar(input.token, { semester: input.semester });
    }
    case "jwxt.progress":
      return jwxt.getProgress(tokenSchema.parse(payload).token);
    case "jwxt.pyfa":
      return jwxt.getPyfa(tokenSchema.parse(payload).token);
    case "jwxt.records": {
      const { token, ...args } = tokenSchema.merge(jwxtRecordsArgsSchema).strict().parse(payload);
      return jwxt.getRecords(token, args);
    }
    case "jwxt.iapps":
      return jwxt.getIApps(tokenSchema.parse(payload).token);
    case "jwxt.portal-notices": {
      const input = tokenSchema.extend({
        pageSize: z.number().int().min(1).max(PORTAL_NOTICE_MAX_PAGE_SIZE).optional(),
        beginIndex: z.number().int().min(0).max(100_000).optional(),
      }).strict().parse(payload);
      return jwxt.getPortalNotices(input.token, { pageSize: input.pageSize, beginIndex: input.beginIndex });
    }
    case "jwxt.iapp-icon": {
      const input = z.object({ path: z.string().regex(I_SERVICE_ICON_PATH_PATTERN) }).strict().parse(payload);
      return jwxt.getIAppIcon(input.path);
    }
    case "jwxt.graduate-schedule": {
      const input = tokenSchema.extend({ semester: z.string().max(64).optional(), termcode: z.string().max(64).optional() }).parse(payload);
      return jwxt.getGraduateSchedule(input.token, input);
    }
    case "jwxt.debug-snapshot":
      return jwxt.debugSnapshot(tokenSchema.parse(payload).token);
    case "school-feed.crawl": {
      const input = z.object({
        source: z.object({
          slug: z.string().min(1).max(128),
          listUrl: z.string().url().max(4096),
          maxPages: z.number().int().min(1).max(10),
        }).strict(),
        skipExternalIds: z.array(z.string().max(512)).max(10_000).optional(),
        dryRun: z.boolean().optional(),
      }).strict().parse(payload);
      return crawlSchoolFeedSource(input.source, {
        skipExternalIds: input.skipExternalIds,
        dryRun: input.dryRun,
      });
    }
    case "school-feed.details": {
      const input = z.object({ urls: z.array(z.string().url().max(2048)).min(1).max(SCHOOL_FEED_DETAIL_BATCH) }).strict().parse(payload);
      return fetchSchoolFeedDetails(input.urls);
    }
    case "dorm-electric.query": {
      const input = z.object({
        studentNo: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9]+$/),
      }).strict().parse(payload);
      return queryDormElectricFromCampus(input.studentNo);
    }
    case "agent.update-status":
      emptySchema.parse(payload);
      return readAgentUpdateReport();
    case "agent.update":
      emptySchema.parse(payload);
      return scheduleAgentSelfUpdate();
    default:
      throw Errors.badRequest("Agent 不支持该教务操作");
  }
}
