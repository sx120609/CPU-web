import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/prisma";
import { updateFileCollectSubmission } from "../src/services/filestore";

type Row = { id: number; taskId: number; identity: string; data: string; answers: string; status: string; createdAt: Date; files: any[] };

const task = {
  id: 7,
  fields: JSON.stringify([
    { id: "name", key: "name", label: "姓名", required: true, pattern: "", placeholder: "" },
    { id: "student_id", key: "student_id", label: "学号", required: true, pattern: "^\\d{10}$", placeholder: "" },
  ]),
  surveyFields: JSON.stringify([
    { id: "q_1", type: "single", label: "是否需要纸质版", required: true, options: ["需要", "不需要"] },
  ]),
  renameTemplate: "{name}-{student_id}",
};

function setup(rows: Row[]) {
  const store = new Map(rows.map((row) => [row.id, structuredClone(row)]));
  const files = new Map(rows.flatMap((row) => row.files.map((file) => [file.id, { ...file, submissionId: row.id }])));
  const submissionModel = {
    findFirst: async ({ where }: any) => [...store.values()].find((row) => row.taskId === where.taskId
      && row.identity === where.identity && row.status === where.status && row.id !== where.id.not) ?? null,
    findUnique: async ({ where }: any) => {
      const row = store.get(where.id);
      return row ? { ...row, files: [...files.values()].filter((file) => file.submissionId === row.id) } : null;
    },
    update: async ({ where, data }: any) => Object.assign(store.get(where.id)!, data),
  };
  const fileModel = { update: async ({ where, data }: any) => Object.assign(files.get(where.id)!, data) };
  const saved = { tx: prisma.$transaction, submission: prisma.fileCollectSubmission, file: prisma.fileCollectFile };
  prisma.$transaction = (async (fn: any) => fn({ fileCollectSubmission: submissionModel, fileCollectFile: fileModel })) as any;
  (prisma as any).fileCollectSubmission = submissionModel;
  (prisma as any).fileCollectFile = fileModel;
  return {
    store,
    files,
    restore() {
      prisma.$transaction = saved.tx;
      (prisma as any).fileCollectSubmission = saved.submission;
      (prisma as any).fileCollectFile = saved.file;
    },
  };
}

function row(id: number, name: string, studentId: string, fileId: number): Row {
  return {
    id,
    taskId: task.id,
    identity: studentId,
    data: JSON.stringify({ name, student_id: studentId }),
    answers: JSON.stringify({ q_1: "需要" }),
    status: "submitted",
    createdAt: new Date("2026-12-10T08:00:00Z"),
    files: [{ id: fileId, path: `file-collect/7/${id}-1-uuid-x.pdf`, originalName: "报告.pdf", storedName: `${name}-${studentId}.pdf`, mimeType: "application/pdf", size: 10, createdAt: new Date() }],
  };
}

async function load(id: number) {
  const current = await prisma.fileCollectSubmission.findUnique({ where: { id } } as any) as any;
  return { ...current, task };
}

test("管理员改错学号：身份、文件名一起更新，没动的字段不受新规则影响", async () => {
  const env = setup([row(1, "张三", "2020240001", 11)]);
  try {
    const result = await updateFileCollectSubmission(await load(1), { data: { name: "张三", student_id: "2020240444" } }, null);
    assert.equal(result.changed, true);
    assert.equal(result.renamed, 1);
    assert.equal(result.submission.data.student_id, "2020240444");
    assert.equal(result.submission.files[0].storedName, "张三-2020240444.pdf");
    assert.equal(env.store.get(1)!.identity, "2020240444");
    // 本地文件的物理路径不变，只改展示和下载用的文件名。
    assert.equal(env.files.get(11)!.path, "file-collect/7/1-1-uuid-x.pdf");
  } finally {
    env.restore();
  }
});

test("新学号格式不对或已有别人的提交时拒绝修改", async () => {
  const env = setup([row(1, "张三", "2020240001", 11), row(2, "李四", "2020240002", 12)]);
  try {
    await assert.rejects(updateFileCollectSubmission(await load(1), { data: { student_id: "123" } }, null), /学号格式不正确/);
    await assert.rejects(
      updateFileCollectSubmission(await load(1), { data: { student_id: "2020240002" } }, null),
      (error: any) => error.status === 409 && /#2/.test(error.message) && error.payload.code === "DUPLICATE_SUBMISSION",
    );
    assert.equal(env.store.get(1)!.identity, "2020240001");
  } finally {
    env.restore();
  }
});

test("可以只改问卷答案、可以选择不重命名文件，没有改动时什么都不写", async () => {
  const env = setup([row(1, "张三", "2020240001", 11)]);
  try {
    const same = await updateFileCollectSubmission(await load(1), { data: { name: "张三" }, answers: { q_1: "需要" } }, null);
    assert.equal(same.changed, false);

    await assert.rejects(updateFileCollectSubmission(await load(1), { answers: { q_1: "随便" } }, null), /无效选项/);
    const answered = await updateFileCollectSubmission(await load(1), { answers: { q_1: "不需要" } }, null);
    assert.deepEqual(answered.submission.answers, { q_1: "不需要" });
    assert.equal(answered.renamed, 0);

    const kept = await updateFileCollectSubmission(await load(1), { data: { name: "张叁" }, renameFiles: false }, null);
    assert.equal(kept.submission.data.name, "张叁");
    assert.equal(kept.submission.files[0].storedName, "张三-2020240001.pdf");
  } finally {
    env.restore();
  }
});
