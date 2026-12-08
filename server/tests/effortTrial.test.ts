import assert from "node:assert/strict";
import test from "node:test";
import { judgeTrialAnswer, readTrialReply } from "../src/services/agentTask/effortTrial";

test("试一下：两问都对才算对，写成“周一”也认", () => {
  assert.equal(judgeTrialAnswer('{"weekday":"星期一","number":233}'), true);
  assert.equal(judgeTrialAnswer('答案：```json\n{"weekday":"周一","number":"233"}\n```'), true);
  assert.equal(judgeTrialAnswer('{"weekday":"星期二","number":233}'), false);
  assert.equal(judgeTrialAnswer('{"weekday":"星期一","number":128}'), false);
  assert.equal(judgeTrialAnswer("不知道"), false);
  assert.equal(judgeTrialAnswer(""), null);
});

test("试一下：三种接口的用量、思考和回答都读得出", () => {
  const claude = readTrialReply("anthropic_messages", JSON.stringify({
    content: [{ type: "thinking", thinking: "先算天数" }, { type: "text", text: '{"weekday":"星期一","number":233}' }],
    usage: { input_tokens: 100, output_tokens: 900 },
  }));
  assert.deepEqual([claude.inputTokens, claude.outputTokens, claude.thinkingChars, claude.answer.includes("233")], [100, 900, 4, true]);
  const chat = readTrialReply("chat_completions", JSON.stringify({
    choices: [{ message: { content: "{}", reasoning_content: "abc" } }],
    usage: { prompt_tokens: 50, completion_tokens: 300, completion_tokens_details: { reasoning_tokens: 250 } },
  }));
  assert.deepEqual([chat.outputTokens, chat.reasoningTokens, chat.thinkingChars], [300, 250, 3]);
  const responses = readTrialReply("responses", JSON.stringify({
    output: [{ type: "reasoning", summary: [] }, { type: "message", content: [{ type: "output_text", text: "ok" }] }],
    usage: { input_tokens: 10, output_tokens: 20, output_tokens_details: { reasoning_tokens: 12 } },
  }));
  assert.deepEqual([responses.answer, responses.reasoningTokens], ["ok", 12]);
  assert.equal(readTrialReply("chat_completions", "not json").answer, "");
});
