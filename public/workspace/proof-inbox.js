import {readBoard, serialiseBoard} from "../model/board.js";

export const DESK_BOARD_KEY = "stencilgap.proof-board.v1";
export const INCOMING_KEY = "stencilgap.proof-incoming.v1";
const INCOMING_FORMAT = "stencilgap.proof-incoming/1";

// The proof desk keeps its own current board so a refresh never silently
// follows whatever the editor last saved.
export function saveDeskBoard(storage, board) {
  storage.setItem(DESK_BOARD_KEY, serialiseBoard(board));
}

export function readDeskBoard(storage) {
  const raw = storage.getItem(DESK_BOARD_KEY);
  return raw === null ? null : readBoard(JSON.parse(raw));
}

// A board handed off from the editor is recorded here first (待接收稿) and
// only replaces the desk's board once the user adopts it.
export function stashIncoming(storage, board, when = new Date()) {
  const record = {
    format: INCOMING_FORMAT,
    received: when.toISOString(),
    board: JSON.parse(serialiseBoard(board)),
  };
  storage.setItem(INCOMING_KEY, JSON.stringify(record));
  return record;
}

export function readIncoming(storage) {
  const raw = storage.getItem(INCOMING_KEY);
  if (raw === null) return null;
  const record = JSON.parse(raw);
  if (record?.format !== INCOMING_FORMAT || typeof record.received !== "string" ||
      Number.isNaN(new Date(record.received).valueOf())) {
    throw new Error("待接收稿的记录格式无效。");
  }
  return {received: record.received, board: readBoard(record.board)};
}

export function clearIncoming(storage) {
  storage.removeItem(INCOMING_KEY);
}
