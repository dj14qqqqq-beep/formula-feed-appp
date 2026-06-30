const STORAGE_KEY = "formula-feeds-v1";
const GOAL_KEY = "formula-feeds-goal-v1";
const API_BASE = location.protocol === "file:" ? "http://localhost:3000" : "";

const form = document.querySelector("#feedForm");
const feedDate = document.querySelector("#feedDate");
const feedTime = document.querySelector("#feedTime");
const feedAmount = document.querySelector("#feedAmount");
const feedNote = document.querySelector("#feedNote");
const filterDate = document.querySelector("#filterDate");
const dailyGoal = document.querySelector("#dailyGoal");
const fillNowButton = document.querySelector("#fillNow");
const installAppButton = document.querySelector("#installApp");
const formTitle = document.querySelector("#formTitle");
const saveRecordButton = document.querySelector("#saveRecord");
const cancelEditButton = document.querySelector("#cancelEdit");
const recordsList = document.querySelector("#recordsList");
const emptyState = document.querySelector("#emptyState");
const template = document.querySelector("#recordTemplate");

const todayTotal = document.querySelector("#todayTotal");
const todayCount = document.querySelector("#todayCount");
const todayAverage = document.querySelector("#todayAverage");
const lastFeed = document.querySelector("#lastFeed");
const goalBar = document.querySelector("#goalBar");
const goalText = document.querySelector("#goalText");
const selectedDateSummary = document.querySelector("#selectedDateSummary");
const weekBars = document.querySelector("#weekBars");
const weekSummary = document.querySelector("#weekSummary");

let records = [];
let serverOnline = false;
let isUsingLiveTime = true;
let renderedTodayKey = toDateKey(new Date());
let installPromptEvent = null;
let editingRecordId = null;

function pad(value) {
  return String(value).padStart(2, "0");
}

function toDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toTimeKey(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function nowParts() {
  const now = new Date();
  return { date: toDateKey(now), time: toTimeKey(now) };
}

function loadLocalRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  return response.status === 204 ? null : response.json();
}

async function loadRecords() {
  try {
    const data = await apiRequest("/api/state");
    serverOnline = true;
    const serverRecords = Array.isArray(data.records) ? data.records : [];
    const localRecords = loadLocalRecords();
    const serverIds = new Set(serverRecords.map((record) => record.id));
    const unsyncedRecords = localRecords.filter((record) => !serverIds.has(record.id));
    records = [...serverRecords, ...unsyncedRecords];
    dailyGoal.value = data.goal || localStorage.getItem(GOAL_KEY) || "800";
    saveLocalRecords();
    localStorage.setItem(GOAL_KEY, dailyGoal.value);

    for (const record of unsyncedRecords) {
      await apiRequest("/api/records", {
        method: "POST",
        body: JSON.stringify(record),
      });
    }
  } catch {
    serverOnline = false;
    records = loadLocalRecords();
    dailyGoal.value = localStorage.getItem(GOAL_KEY) || "800";
  }
}

async function saveGoal(goal) {
  localStorage.setItem(GOAL_KEY, String(goal));
  if (!serverOnline) return;

  try {
    await apiRequest("/api/goal", {
      method: "PUT",
      body: JSON.stringify({ goal }),
    });
  } catch {
    serverOnline = false;
  }
}

function setCurrentTime() {
  const current = nowParts();
  feedDate.value = current.date;
  feedTime.value = current.time;
  filterDate.value ||= current.date;
}

function pauseLiveTime() {
  isUsingLiveTime = false;
}

function keepCurrentTimeUpdated() {
  if (!isUsingLiveTime) return;

  const current = nowParts();
  const todayChanged = current.date !== renderedTodayKey;
  feedDate.value = current.date;
  feedTime.value = current.time;

  if (todayChanged) {
    renderedTodayKey = current.date;
    render();
  }
}

function formatTimeLabel(dateKey, timeKey) {
  const date = new Date(`${dateKey}T${timeKey}`);
  return date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
}

function sortedRecords() {
  return [...records].sort((a, b) => {
    return `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`);
  });
}

function recordsForDate(dateKey) {
  return sortedRecords().filter((record) => record.date === dateKey);
}

function dateKeyOffset(daysAgo) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return toDateKey(date);
}

function weekdayLabel(dateKey) {
  const date = new Date(`${dateKey}T12:00`);
  return date.toLocaleDateString("ko-KR", { weekday: "short" });
}

function render() {
  const selectedDate = filterDate.value || nowParts().date;
  const shownRecords = recordsForDate(selectedDate);
  const todayKey = nowParts().date;
  const todayRecords = records.filter((record) => record.date === todayKey);
  const todayMl = todayRecords.reduce((sum, record) => sum + record.amount, 0);
  const average = todayRecords.length ? Math.round(todayMl / todayRecords.length) : 0;
  const newest = sortedRecords()[0];

  todayTotal.textContent = `${todayMl.toLocaleString("ko-KR")} ml`;
  todayCount.textContent = `${todayRecords.length}회`;
  todayAverage.textContent = `${average.toLocaleString("ko-KR")} ml`;
  lastFeed.textContent = newest ? `${newest.amount} ml` : "없음";

  selectedDateSummary.textContent = `${selectedDate} 기록 ${shownRecords.length}개`;
  recordsList.replaceChildren();
  emptyState.classList.toggle("is-visible", shownRecords.length === 0);

  shownRecords.forEach((record) => {
    const node = template.content.firstElementChild.cloneNode(true);
    node.querySelector(".record-time").textContent = formatTimeLabel(record.date, record.time);
    node.querySelector("strong").textContent = `${record.amount.toLocaleString("ko-KR")} ml`;
    node.querySelector("p").textContent = record.note || "메모 없음";
    node.querySelector(".edit-button").addEventListener("click", () => startEdit(record.id));
    node.querySelector(".delete-button").addEventListener("click", () => deleteRecord(record.id));
    recordsList.append(node);
  });

  renderGoal(todayMl);
  renderWeek();
}

function renderGoal(todayMl) {
  const goal = Number(dailyGoal.value || 0);
  saveGoal(goal);

  if (!goal) {
    goalBar.style.width = "0%";
    goalText.textContent = "목표량을 설정해 주세요.";
    return;
  }

  const percent = Math.min(Math.round((todayMl / goal) * 100), 100);
  const left = Math.max(goal - todayMl, 0);
  goalBar.style.width = `${percent}%`;
  goalText.textContent =
    left > 0
      ? `오늘 목표의 ${percent}% 달성, ${left.toLocaleString("ko-KR")} ml 남았습니다.`
      : "오늘 목표량을 채웠습니다.";
}

function renderWeek() {
  const days = Array.from({ length: 7 }, (_, index) => dateKeyOffset(6 - index));
  const totals = days.map((date) => {
    const total = records
      .filter((record) => record.date === date)
      .reduce((sum, record) => sum + record.amount, 0);
    return { date, total };
  });
  const maxTotal = Math.max(...totals.map((day) => day.total), 1);
  const weekTotal = totals.reduce((sum, day) => sum + day.total, 0);
  const activeDays = totals.filter((day) => day.total > 0).length;

  weekSummary.textContent =
    activeDays > 0
      ? `7일 합계 ${weekTotal.toLocaleString("ko-KR")} ml, 기록 있는 날 ${activeDays}일`
      : "최근 7일 기록이 아직 없습니다.";

  weekBars.replaceChildren();
  totals.forEach((day) => {
    const item = document.createElement("div");
    item.className = "week-day";

    const track = document.createElement("div");
    track.className = "week-bar-track";

    const fill = document.createElement("div");
    fill.className = "week-bar-fill";
    fill.style.height = `${Math.max((day.total / maxTotal) * 100, day.total > 0 ? 8 : 0)}%`;
    track.append(fill);

    const label = document.createElement("span");
    label.className = "week-label";
    label.textContent = weekdayLabel(day.date);

    const amount = document.createElement("span");
    amount.className = "week-amount";
    amount.textContent = `${day.total}ml`;

    item.append(track, label, amount);
    weekBars.append(item);
  });
}

function resetFormAfterSave() {
  editingRecordId = null;
  formTitle.textContent = "수유 추가";
  saveRecordButton.textContent = "기록 저장";
  cancelEditButton.hidden = true;
  feedAmount.value = "";
  feedNote.value = "";
  isUsingLiveTime = true;
  setCurrentTime();
}

function startEdit(id) {
  const record = records.find((item) => item.id === id);
  if (!record) return;

  editingRecordId = id;
  formTitle.textContent = "기록 수정";
  saveRecordButton.textContent = "수정 저장";
  cancelEditButton.hidden = false;
  isUsingLiveTime = false;

  feedDate.value = record.date;
  feedTime.value = record.time;
  feedAmount.value = record.amount;
  feedNote.value = record.note || "";
  feedAmount.focus();
}

async function syncRecord(record) {
  if (!serverOnline) return;

  try {
    await apiRequest(`/api/records/${encodeURIComponent(record.id)}`, {
      method: "PUT",
      body: JSON.stringify(record),
    });
  } catch {
    serverOnline = false;
  }
}

async function deleteRecord(id) {
  const beforeDelete = records;
  records = records.filter((record) => record.id !== id);
  if (editingRecordId === id) {
    resetFormAfterSave();
  }
  saveLocalRecords();
  render();

  if (!serverOnline) return;

  try {
    await apiRequest(`/api/records/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch {
    records = beforeDelete;
    saveLocalRecords();
    serverOnline = false;
    render();
  }
}

function downloadCsv() {
  const header = ["날짜", "시간", "분유량(ml)", "메모"];
  const rows = sortedRecords().map((record) => [
    record.date,
    record.time,
    String(record.amount),
    record.note || "",
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `formula-feeds-${nowParts().date}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

fillNowButton.addEventListener("click", () => {
  editingRecordId = null;
  formTitle.textContent = "수유 추가";
  saveRecordButton.textContent = "기록 저장";
  cancelEditButton.hidden = true;
  isUsingLiveTime = true;
  setCurrentTime();
});

cancelEditButton.addEventListener("click", resetFormAfterSave);

feedDate.addEventListener("change", pauseLiveTime);
feedDate.addEventListener("focus", pauseLiveTime);
feedDate.addEventListener("input", pauseLiveTime);
feedDate.addEventListener("pointerdown", pauseLiveTime);

feedTime.addEventListener("change", pauseLiveTime);
feedTime.addEventListener("focus", pauseLiveTime);
feedTime.addEventListener("input", pauseLiveTime);
feedTime.addEventListener("pointerdown", pauseLiveTime);

feedTime.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    pauseLiveTime();
  }
});

document.querySelectorAll("[data-amount]").forEach((button) => {
  button.addEventListener("click", () => {
    feedAmount.value = button.dataset.amount;
    feedAmount.focus();
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const amount = Number(feedAmount.value);

  if (!feedDate.value || !feedTime.value || amount <= 0) return;

  const record = {
    id: editingRecordId || crypto.randomUUID(),
    date: feedDate.value,
    time: feedTime.value,
    amount,
    note: feedNote.value.trim(),
  };

  if (editingRecordId) {
    records = records.map((item) => (item.id === editingRecordId ? record : item));
  } else {
    records.push(record);
  }

  saveLocalRecords();
  filterDate.value = feedDate.value;
  resetFormAfterSave();
  render();

  if (!serverOnline) return;

  await syncRecord(record);
});

filterDate.addEventListener("change", render);
dailyGoal.addEventListener("input", render);
document.querySelector("#exportCsv").addEventListener("click", downloadCsv);

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPromptEvent = event;
  installAppButton.hidden = false;
});

installAppButton.addEventListener("click", async () => {
  if (!installPromptEvent) return;

  installPromptEvent.prompt();
  await installPromptEvent.userChoice;
  installPromptEvent = null;
  installAppButton.hidden = true;
});

window.addEventListener("appinstalled", () => {
  installPromptEvent = null;
  installAppButton.hidden = true;
});

async function init() {
  setCurrentTime();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  }
  await loadRecords();
  render();
  setInterval(keepCurrentTimeUpdated, 1000);
}

init();
