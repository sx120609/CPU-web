import assert from "node:assert/strict";
import test from "node:test";
import { blockTextLines, fittingLineCount } from "../src/views/schedule/fitLines";

test("a block shows every whole line that fits, and never fewer than one", () => {
  assert.equal(fittingLineCount(132, 13.2), 10);
  assert.equal(fittingLineCount(131, 13.2), 9);
  assert.equal(fittingLineCount(131.6, 13.2), 10);
  assert.equal(fittingLineCount(4, 13.2), 1);
  assert.equal(fittingLineCount(-10, 13.2), 1);
  assert.equal(fittingLineCount(100, Number.NaN), 1);
});

test("the name takes the room the classroom leaves", () => {
  assert.deepEqual(
    blockTextLines({ height: 150, gap: 2, nameLine: 13, others: [22], detail: { index: 0, line: 11 } }),
    { name: 9, detailToOneLine: false },
  );
  assert.deepEqual(
    blockTextLines({ height: 150, gap: 2, nameLine: 13, others: [], detail: null }),
    { name: 11, detailToOneLine: false },
  );
});

test("on a short block the classroom gives up its second line for the name", () => {
  assert.deepEqual(
    blockTextLines({ height: 42, gap: 2, nameLine: 13, others: [22], detail: { index: 0, line: 11 } }),
    { name: 2, detailToOneLine: true },
  );
  assert.deepEqual(
    blockTextLines({ height: 30, gap: 2, nameLine: 13, others: [11], detail: { index: 0, line: 11 } }),
    { name: 1, detailToOneLine: false },
  );
});
