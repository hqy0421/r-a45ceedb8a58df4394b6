import {readBoard} from "../model/board.js";
import {recipes} from "../materials/recipes.js";
import {compareCSV} from "../output/run-sheet.js";
import {FALLBACK_SAMPLE, nameFor, takeBoard} from "../workspace/proof-preferences.js";
import {
  INCOMING_KEY, clearIncoming, readDeskBoard, readIncoming, saveDeskBoard, stashIncoming,
} from "../workspace/proof-inbox.js";
import {restoreBoard} from "../workspace/session.js";
import {RunDesk} from "../workspace/run-desk.js";
import {ArchiveView} from "./archive.js";
import {dateTime, download, id} from "./components.js";
import {comparison, Mixer} from "./mixer.js";
import {Presets} from "./presets.js";
import {VariationView} from "./variation.js";

const known = new Set(["loose", "bridged", "corner"]);
const sourceSelect = id("choose-board");
const openFile = id("read-board");
const overlay = id("overlay");
const panels = [...document.querySelectorAll("[data-pane]")];
const buttons = [...id("tabs").querySelectorAll("[data-view]")];
let board;
let ahead = 0;
let pendingMemory = null;

function notify(value, fail = false) {
  const output = id("status");
  output.textContent = value;
  output.classList.toggle("error", fail);
}

function current(view) {
  for (const panel of panels) panel.hidden = panel.id !== view;
  for (const button of buttons) {
    if (button.dataset.view === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}

function render() {
  if (!board) return;
  left.setBoard(board, overlay.checked);
  right.setBoard(board, overlay.checked);
  id("comparison").replaceChildren(comparison(left, right));
  variations.install();
}

function rework(record) {
  const incoming = readBoard(record.board);
  left.setRecipe(record.recipe);
  install(incoming);
  current("mix");
  notify("已按档案里的纸样及配方重新打开左侧。");
}

const archive = new ArchiveView(new RunDesk(localStorage), rework, notify);
const save = async (input, setup) => {
  await archive.keep(input, setup);
};
const left = new Mixer(id("side-a"), "左侧配方", recipes[0], notify, render, save);
const right = new Mixer(id("side-b"), "右侧配方", recipes[1], notify, render, save);
const variations = new VariationView(side => ({
  board,
  setup: side === "right" ? right.applied : left.applied,
}), notify);
new Presets(side => side === "right" ? right : left, notify);

function install(next) {
  board = next;
  id("work").hidden = false;
  const width = Number((board.width * board.pitchMm).toFixed(2));
  const height = Number((board.height * board.pitchMm).toFixed(2));
  id("current-board").textContent = `${board.title} · ${width} × ${height} mm`;
  try {
    saveDeskBoard(localStorage, next);
  } catch {
    notify("本机无法保存试刷台当前稿件，刷新后可能恢复不了。", true);
  }
  render();
}

function sweepIncoming() {
  try {
    clearIncoming(localStorage);
  } catch {
    // A blocked store keeps the record; adopting the same draft again is harmless.
  }
  pendingMemory = null;
}

function drawIncoming() {
  let pending = pendingMemory;
  try {
    pending = readIncoming(localStorage) ?? pendingMemory;
  } catch {
    sweepIncoming();
    notify("待接收稿的记录无法读取，已移除；当前纸样不受影响。", true);
  }
  id("incoming").hidden = !pending;
  if (pending) {
    id("incoming-note").textContent =
      `《${pending.board.title}》 · ${pending.board.width} × ${pending.board.height} 格 · ${dateTime(pending.received)}收到`;
  }
  return pending;
}

function receiveIncoming() {
  let delivered;
  try {
    delivered = takeBoard(sessionStorage);
  } catch (error) {
    notify("画版转来的稿件无法打开，已保留当前工作。" + error.message, true);
    return;
  }
  if (!delivered) return;
  let previous = null;
  try {
    previous = readIncoming(localStorage);
  } catch {
    sweepIncoming();
  }
  try {
    stashIncoming(localStorage, delivered);
    pendingMemory = null;
  } catch {
    pendingMemory = {received: new Date().toISOString(), board: delivered};
    notify(`画版转来新稿《${delivered.title}》，但本机无法记下待接收稿；刷新前可在此页采用或拒收。`, true);
    return;
  }
  notify(previous
    ? `画版转来新稿《${delivered.title}》，已替换待接收的《${previous.board.title}》；确认前继续当前纸样。`
    : `画版转来新稿《${delivered.title}》，已记为待接收稿；确认前继续当前纸样。`);
}

async function sample(key) {
  if (!known.has(key)) throw new Error("该样板不在工作台中。");
  const response = await fetch("/samples/" + key + ".json");
  if (!response.ok) throw new Error("未能读取示例稿。");
  return readBoard(await response.json());
}

async function chooseSample(event) {
  event.preventDefault();
  const token = ++ahead;
  const choice = sourceSelect.elements.board.value;
  try {
    const next = await sample(choice);
    if (token === ahead) {
      install(next);
      notify("已打开示例纸样。");
    }
  } catch (error) {
    if (token === ahead) notify(error.message, true);
  }
}

async function loadDraft(event) {
  event.preventDefault();
  const token = ++ahead;
  const draft = openFile.elements.file.files[0];
  if (!draft) return;
  event.submitter.disabled = true;
  try {
    if (draft.size > 64 * 1024) throw new Error("稿件不得超过 64 KiB。");
    const opened = readBoard(JSON.parse(await draft.text()));
    if (token === ahead) {
      install(opened);
      openFile.reset();
      notify("正在给这份稿件试色，原文件保持可编辑。");
    }
  } catch (error) {
    if (token === ahead) notify(error instanceof SyntaxError ? "文件不是正确的 JSON。" : error.message, true);
  } finally {
    event.submitter.disabled = false;
  }
}

async function start() {
  current("mix");
  archive.draw();
  receiveIncoming();
  drawIncoming();
  const token = ++ahead;
  try {
    let initial = null;
    try {
      initial = readDeskBoard(localStorage);
    } catch {
      notify("试刷台存档无法读取，已改用其他来源的稿件。", true);
    }
    if (!initial) {
      const example = await sample(FALLBACK_SAMPLE);
      initial = restoreBoard(localStorage, example).board;
    }
    if (token === ahead) {
      install(initial);
      if (archive.state.warning) notify(archive.state.warning, true);
    }
  } catch (error) {
    if (token === ahead) notify("无法读取原稿。" + error.message, true);
  }
}

id("adopt-incoming").addEventListener("click", () => {
  const pending = drawIncoming();
  if (!pending) {
    notify("这份来稿已处理过，不会重复建立存档。");
    return;
  }
  sweepIncoming();
  install(pending.board);
  drawIncoming();
  notify(`已采用来稿《${pending.board.title}》，试刷台存档已更新；编辑器里的原稿保持不变。`);
});

id("reject-incoming").addEventListener("click", () => {
  const pending = drawIncoming();
  sweepIncoming();
  drawIncoming();
  notify(pending
    ? `已拒收来稿《${pending.board.title}》，继续当前纸样。`
    : "没有待接收的来稿。");
});

addEventListener("storage", event => {
  if (event.key === INCOMING_KEY) drawIncoming();
});

sourceSelect.addEventListener("submit", chooseSample);
openFile.addEventListener("submit", loadDraft);
overlay.addEventListener("change", render);
for (const button of buttons) button.addEventListener("click", () => current(button.dataset.view));
id("proof-mode").addEventListener("change", event => {
  for (const item of [left, right]) {
    item.root.hidden = event.target.value !== "both" && item.root.id !== event.target.value;
  }
});
id("compare-download").addEventListener("click", () => {
  if (!board) return;
  const report = compareCSV(board, [left.applied, right.applied]);
  download(report, nameFor(board.title, "-comparison.csv"), "text/csv;charset=utf-8");
  notify("已下载两种配方在这份格稿上的对照。");
});
start();

