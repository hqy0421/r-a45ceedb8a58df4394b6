import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

import {readBoard} from "../public/model/board.js";
import {
  DESK_BOARD_KEY, INCOMING_KEY,
  clearIncoming, readDeskBoard, readIncoming, saveDeskBoard, stashIncoming,
} from "../public/workspace/proof-inbox.js";
import {STORAGE_KEY} from "../public/workspace/session.js";

const demo = key => readBoard(JSON.parse(readFileSync(new URL("../public/samples/" + key + ".json", import.meta.url), "utf8")));

function memory() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
}

test("incoming draft is kept verbatim, survives reread, and adoption stays single", () => {
  const storage = memory();
  const sent = demo("corner");
  stashIncoming(storage, sent, new Date("2026-12-08T09:30:00Z"));
  const pending = readIncoming(storage);
  assert.equal(pending.received, "2026-12-08T09:30:00.000Z");
  assert.deepEqual(pending.board, sent);
  saveDeskBoard(storage, pending.board);
  clearIncoming(storage);
  assert.equal(readIncoming(storage), null);
  assert.deepEqual(readDeskBoard(storage), sent);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test("a newer handoff replaces the still undecided incoming draft", () => {
  const storage = memory();
  stashIncoming(storage, demo("loose"));
  stashIncoming(storage, demo("bridged"));
  assert.deepEqual(readIncoming(storage).board, demo("bridged"));
  clearIncoming(storage);
  assert.equal(readIncoming(storage), null);
});

test("unopenable records throw so the desk can keep the current work", () => {
  const storage = memory();
  assert.equal(readIncoming(storage), null);
  assert.equal(readDeskBoard(storage), null);
  storage.setItem(INCOMING_KEY, "{broken json");
  assert.throws(() => readIncoming(storage));
  storage.setItem(INCOMING_KEY, JSON.stringify({
    format: "stencilgap.proof-incoming/1",
    received: "2026-12-08T09:30:00.000Z",
    board: {format: "stencilgap/1", title: "坏稿", pitchMm: 2, rows: ["....."]},
  }));
  assert.throws(() => readIncoming(storage), /网格高度|5 至 96/);
  storage.setItem(INCOMING_KEY, JSON.stringify({format: "other", received: "2026-12-08T09:30:00.000Z"}));
  assert.throws(() => readIncoming(storage), /待接收稿/);
  storage.setItem(DESK_BOARD_KEY, JSON.stringify({
    format: "stencilgap/1", title: "x", pitchMm: 2, rows: Array(5).fill("ooooo"),
  }));
  assert.throws(() => readDeskBoard(storage), /外圈/);
});

test("the desk board slot round-trips without touching other keys", () => {
  const storage = memory();
  const board = demo("bridged");
  saveDeskBoard(storage, board);
  assert.deepEqual(readDeskBoard(storage), board);
  assert.equal(storage.getItem(INCOMING_KEY), null);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});
