"use strict";

const DB_NAME = "manabi-note-device-vault-v1";
const DB_VERSION = 1;
const STORE_NAME = "vault";
const VAULT_ID = "main";
const KDF_ITERATIONS = 310000;
const AAD_TEXT = "manabi-note-vault-v1";
const AUTO_LOCK_MS = 20 * 60 * 1000;

const EMPTY_DATA = () => ({
  version: 2,
  exportedAt: new Date().toISOString(),
  students: [],
  records: [],
  tasks: [],
  milestones: [],
  materials: []
});

const state = {
  data: EMPTY_DATA(),
  key: null,
  vault: null,
  setupMode: false,
  pendingImport: null,
  lastActivity: Date.now(),
  currentView: "dashboard"
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getVaultRecord() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(VAULT_ID);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
}

async function putVaultRecord(record) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
  });
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function deriveKey(password, salt, iterations = KDF_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptData(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(AAD_TEXT) },
    key,
    plain
  );
  return { iv: bytesToBase64(iv), cipher: bytesToBase64(new Uint8Array(cipher)) };
}

async function decryptData(record, key) {
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: base64ToBytes(record.iv),
      additionalData: new TextEncoder().encode(AAD_TEXT)
    },
    key,
    base64ToBytes(record.cipher)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

function normalizeArray(value) {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
}

function normalizeData(raw) {
  if (!raw || typeof raw !== "object") throw new Error("データ形式を確認できませんでした。");
  const normalized = {
    version: 2,
    exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date().toISOString(),
    students: normalizeArray(raw.students),
    records: normalizeArray(raw.records),
    tasks: normalizeArray(raw.tasks),
    milestones: normalizeArray(raw.milestones),
    materials: normalizeArray(raw.materials)
  };
  for (const collection of ["students", "records", "tasks", "milestones", "materials"]) {
    normalized[collection] = normalized[collection].map((item) => ({
      ...item,
      id: String(item.id || crypto.randomUUID())
    }));
  }
  return normalized;
}

async function createVault(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt);
  const data = EMPTY_DATA();
  const encrypted = await encryptData(data, key);
  const now = new Date().toISOString();
  const record = {
    id: VAULT_ID,
    format: "manabi-note-vault",
    formatVersion: 1,
    iterations: KDF_ITERATIONS,
    salt: bytesToBase64(salt),
    ...encrypted,
    createdAt: now,
    updatedAt: now
  };
  await putVaultRecord(record);
  state.key = key;
  state.vault = record;
  state.data = data;
  state.setupMode = false;
}

async function unlockVault(password) {
  const record = await getVaultRecord();
  if (!record) throw new Error("保存領域が見つかりません。");
  const key = await deriveKey(password, base64ToBytes(record.salt), record.iterations);
  const data = await decryptData(record, key);
  state.key = key;
  state.vault = record;
  state.data = normalizeData(data);
}

async function saveVault() {
  if (!state.key || !state.vault) throw new Error("保存領域がロックされています。");
  state.data.exportedAt = new Date().toISOString();
  const encrypted = await encryptData(state.data, state.key);
  state.vault = { ...state.vault, ...encrypted, updatedAt: new Date().toISOString() };
  await putVaultRecord(state.vault);
  state.lastActivity = Date.now();
  renderAll();
}

function lockVault() {
  state.key = null;
  state.vault = null;
  state.data = EMPTY_DATA();
  state.setupMode = false;
  configureVaultScreen(false);
  $("#app-shell").hidden = true;
  $("#unlock-screen").hidden = false;
  $("#vault-password").value = "";
  $("#vault-password-confirm").value = "";
  $("#vault-error").textContent = "";
  $("#vault-password").focus();
}

function showApp() {
  $("#unlock-screen").hidden = true;
  $("#app-shell").hidden = false;
  showView("dashboard");
  renderAll();
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function element(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = String(options.text);
  if (options.type) node.type = options.type;
  if (options.dateTime) node.dateTime = options.dateTime;
  for (const child of children) if (child) node.append(child);
  return node;
}

function clear(node) {
  node.replaceChildren();
  node.classList.remove("empty-state");
}

function studentName(studentId) {
  return state.data.students.find((student) => String(student.id) === String(studentId))?.name || "不明な生徒";
}

function subjectsOf(student) {
  if (Array.isArray(student.subjects)) return student.subjects.map(String).filter(Boolean);
  if (typeof student.subjects === "string") return student.subjects.split(/[,、]/).map((item) => item.trim()).filter(Boolean);
  return [];
}

function safeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value, includeTime = true) {
  const date = safeDate(value);
  if (!date) return "予定なし";
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric", day: "numeric", weekday: "short",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {})
  }).format(date);
}

function formatDateLong(value) {
  const date = safeDate(value);
  if (!date) return "日時不明";
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric", month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit"
  }).format(date);
}

function localDateTimeValue(date = new Date()) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 16);
}

function localDateStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function initials(name) {
  const cleanName = String(name || "生").trim();
  return cleanName.slice(0, 1) || "生";
}

const COLORS = ["#d76442", "#2d6f5d", "#82734b", "#5f6f89", "#8c5f71", "#4f7b83"];
function studentColor(student, index = 0) {
  return /^#[0-9a-f]{6}$/i.test(student?.color || "") ? student.color : COLORS[index % COLORS.length];
}

function matchesStudent(student, query) {
  const haystack = [student.name, student.schoolYear, ...subjectsOf(student)].join(" ").toLowerCase();
  return haystack.includes(query.trim().toLowerCase());
}

function renderStudentRow(student, index) {
  const avatar = element("span", { className: "avatar", text: initials(student.name) });
  avatar.style.background = studentColor(student, index);
  const meta = element("div", { className: "student-meta" }, [
    element("strong", { text: student.name || "氏名未設定" }),
    element("small", { text: [student.schoolYear, subjectsOf(student).join("・")].filter(Boolean).join(" ・ ") || "詳細未設定" })
  ]);
  const next = element("div", { className: "student-next" }, [
    element("span", { text: "次回" }),
    element("strong", { text: formatDate(student.nextLesson) })
  ]);
  return element("article", { className: "student-row" }, [avatar, meta, next]);
}

function renderStudentLists() {
  const dashboardQuery = $("#dashboard-search").value || "";
  const dashboardList = $("#dashboard-students");
  clear(dashboardList);
  const dashboardStudents = state.data.students.filter((student) => matchesStudent(student, dashboardQuery));
  if (!dashboardStudents.length) {
    dashboardList.classList.add("empty-state");
    dashboardList.textContent = state.data.students.length ? "検索に一致する生徒はいません" : "この端末にはまだ生徒が登録されていません";
  } else {
    dashboardStudents.slice(0, 6).forEach((student, index) => dashboardList.append(renderStudentRow(student, index)));
  }

  const allQuery = $("#students-search").value || "";
  const allStudents = $("#all-students");
  clear(allStudents);
  const filtered = state.data.students.filter((student) => matchesStudent(student, allQuery));
  if (!filtered.length) {
    allStudents.classList.add("empty-state");
    allStudents.textContent = state.data.students.length ? "検索に一致する生徒はいません" : "生徒を追加すると、ここに表示されます";
  } else {
    filtered.forEach((student, index) => {
      const avatar = element("span", { className: "avatar", text: initials(student.name) });
      avatar.style.background = studentColor(student, index);
      const tags = element("div", { className: "subject-tags" });
      subjectsOf(student).forEach((subject) => tags.append(element("span", { className: "subject-tag", text: subject })));
      const card = element("article", { className: "student-card" }, [
        element("div", { className: "student-card-head" }, [
          avatar,
          element("div", {}, [
            element("h3", { text: student.name || "氏名未設定" }),
            element("small", { text: student.schoolYear || "学年未設定" })
          ])
        ]),
        tags,
        element("p", { text: student.note || "メモはまだありません" }),
        element("p", { text: `次回：${formatDate(student.nextLesson)}` })
      ]);
      allStudents.append(card);
    });
  }
}

function renderTimeline(container, records) {
  clear(container);
  if (!records.length) {
    container.classList.add("empty-state");
    container.textContent = "指導記録はまだありません";
    return;
  }
  records.forEach((record) => {
    const dots = "●".repeat(Math.max(0, Math.min(5, Number(record.understanding) || 0))) + "○".repeat(Math.max(0, 5 - (Number(record.understanding) || 0)));
    container.append(element("article", { className: "timeline-item" }, [
      element("time", { text: formatDateLong(record.date), dateTime: record.date }),
      element("strong", { text: record.topic || record.subject || "指導記録" }),
      element("small", { text: `${studentName(record.studentId)} ・ ${Number(record.duration) || 0}分` }),
      element("div", { className: "understanding", text: dots })
    ]));
  });
}

function renderRecords() {
  const sorted = [...state.data.records].sort((a, b) => (safeDate(b.date)?.getTime() || 0) - (safeDate(a.date)?.getTime() || 0));
  renderTimeline($("#recent-records"), sorted.slice(0, 6));

  const today = new Date();
  const todaysRecords = sorted.filter((record) => {
    const date = safeDate(record.date);
    return date && date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate();
  });
  const todayContainer = $("#today-records");
  clear(todayContainer);
  if (!todaysRecords.length) {
    todayContainer.classList.add("empty-state");
    todayContainer.textContent = "今日の記録はまだありません";
  } else {
    todaysRecords.forEach((record) => todayContainer.append(renderCompactRecord(record)));
  }

  const studentFilter = $("#record-student-filter").value;
  const search = $("#record-search").value.trim().toLowerCase();
  const filtered = sorted.filter((record) => {
    if (studentFilter && String(record.studentId) !== studentFilter) return false;
    return [record.subject, record.topic, record.content, studentName(record.studentId)].join(" ").toLowerCase().includes(search);
  });
  const archive = $("#all-records");
  clear(archive);
  if (!filtered.length) {
    archive.classList.add("empty-state");
    archive.textContent = state.data.records.length ? "条件に一致する記録はありません" : "指導記録を追加すると、ここに表示されます";
  } else {
    filtered.forEach((record) => archive.append(renderArchiveRecord(record)));
  }
}

function renderCompactRecord(record) {
  return element("article", { className: "student-row" }, [
    element("span", { className: "record-marker" }),
    element("div", { className: "student-meta" }, [
      element("strong", { text: record.topic || record.subject || "指導記録" }),
      element("small", { text: `${studentName(record.studentId)} ・ ${record.subject || "科目未設定"}` })
    ]),
    element("div", { className: "student-next" }, [element("strong", { text: `${Number(record.duration) || 0}分` })])
  ]);
}

function renderArchiveRecord(record) {
  const pills = element("div", { className: "record-pills" }, [
    element("span", { className: "pill", text: record.subject || "科目未設定" }),
    element("span", { className: "pill", text: `${Number(record.duration) || 0}分` }),
    element("span", { className: "pill", text: `理解度 ${Number(record.understanding) || 0}/5` })
  ]);
  return element("article", { className: "record-card" }, [
    element("div", { className: "record-card-head" }, [
      element("div", {}, [
        element("h3", { text: record.topic || record.subject || "指導記録" }),
        element("small", { className: "record-meta", text: `${studentName(record.studentId)} ・ ${formatDateLong(record.date)}` })
      ])
    ]),
    element("p", { text: record.content || "指導内容は未入力です" }),
    pills
  ]);
}

function populateStudentSelects() {
  const select = $("#record-student-filter");
  const selected = select.value;
  select.replaceChildren(element("option", { text: "すべて" }));
  select.firstElementChild.value = "";

  const formSelect = $('#record-form select[name="studentId"]');
  formSelect.replaceChildren();
  state.data.students.forEach((student) => {
    const option = element("option", { text: student.name || "氏名未設定" });
    option.value = String(student.id);
    select.append(option.cloneNode(true));
    formSelect.append(option);
  });
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
}

function renderStats() {
  const now = new Date();
  const todaysLessons = state.data.students.filter((student) => {
    const date = safeDate(student.nextLesson);
    return date && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  });
  $("#hero-student-count").textContent = todaysLessons.length;
  $("#student-count").textContent = state.data.students.length;
  $("#settings-students").textContent = `${state.data.students.length}人`;
  $("#settings-records").textContent = `${state.data.records.length}件`;
  $("#settings-updated").textContent = state.vault?.updatedAt ? formatDateLong(state.vault.updatedAt) : "—";

  const minutes = state.data.records.reduce((sum, record) => {
    const date = safeDate(record.date);
    if (date && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()) return sum + (Number(record.duration) || 0);
    return sum;
  }, 0);
  $("#month-hours").textContent = (minutes / 60).toFixed(1);

  const future = state.data.students
    .map((student) => ({ student, date: safeDate(student.nextLesson) }))
    .filter((item) => item.date && item.date >= now)
    .sort((a, b) => a.date - b.date)[0];
  $("#hero-next-lesson").textContent = future ? `次回は ${formatDate(future.date)}・${future.student.name}` : "次回予定はまだありません";

  const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const weekdayNames = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  $("#date-month").textContent = monthNames[now.getMonth()];
  $("#date-day").textContent = now.getDate();
  $("#date-weekday").textContent = weekdayNames[now.getDay()];
}

function renderAll() {
  renderStats();
  populateStudentSelects();
  renderStudentLists();
  renderRecords();
  $("#quick-add-record").disabled = state.data.students.length === 0;
  $$(".add-record-button").forEach((button) => { button.disabled = state.data.students.length === 0; });
}

function showView(name) {
  state.currentView = name;
  $$('[data-view-panel]').forEach((panel) => { panel.hidden = panel.dataset.viewPanel !== name; });
  $$(".nav-button[data-view]").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
  const titles = { dashboard: "個別指導記録", students: "生徒一覧", records: "指導アーカイブ", settings: "端末データ管理", help: "使い方" };
  $("#page-title").textContent = titles[name] || "個別指導記録";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openStudentDialog() {
  $("#student-form").reset();
  $('#student-form [data-form-error]').textContent = "";
  $("#student-dialog").showModal();
  $('#student-form input[name="name"]').focus();
}

function openRecordDialog() {
  if (!state.data.students.length) {
    showToast("先に生徒を追加してください");
    return;
  }
  $("#record-form").reset();
  $('#record-form input[name="date"]').value = localDateTimeValue();
  $('#record-form input[name="duration"]').value = "60";
  $('#record-form [data-form-error]').textContent = "";
  populateStudentSelects();
  $("#record-dialog").showModal();
}

async function handleStudentSubmit(event) {
  event.preventDefault();
  if (event.submitter?.value === "cancel") {
    $("#student-dialog").close();
    return;
  }
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  const subjects = String(formData.get("subjects") || "").split(/[,、]/).map((value) => value.trim()).filter(Boolean);
  state.data.students.push({
    id: crypto.randomUUID(),
    name: String(formData.get("name") || "").trim(),
    schoolYear: String(formData.get("schoolYear") || "").trim(),
    subjects,
    nextLesson: String(formData.get("nextLesson") || ""),
    note: String(formData.get("note") || "").trim(),
    color: COLORS[state.data.students.length % COLORS.length]
  });
  try {
    await saveVault();
    $("#student-dialog").close();
    showToast("この端末に生徒を保存しました");
  } catch (error) {
    $('[data-form-error]', form).textContent = `保存できませんでした：${error.message}`;
  }
}

async function handleRecordSubmit(event) {
  event.preventDefault();
  if (event.submitter?.value === "cancel") {
    $("#record-dialog").close();
    return;
  }
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  const formData = new FormData(form);
  state.data.records.push({
    id: crypto.randomUUID(),
    studentId: String(formData.get("studentId")),
    date: new Date(String(formData.get("date"))).toISOString(),
    subject: String(formData.get("subject") || "").trim(),
    topic: String(formData.get("topic") || "").trim(),
    duration: Number(formData.get("duration")) || 0,
    content: String(formData.get("content") || "").trim(),
    homework: String(formData.get("homework") || "").trim(),
    nextGoal: String(formData.get("nextGoal") || "").trim(),
    understanding: Number(formData.get("understanding")) || 3
  });
  try {
    await saveVault();
    $("#record-dialog").close();
    showToast("この端末に指導記録を保存しました");
  } catch (error) {
    $('[data-form-error]', form).textContent = `保存できませんでした：${error.message}`;
  }
}

function mergeById(current, incoming) {
  const map = new Map(current.map((item) => [String(item.id), item]));
  incoming.forEach((item) => map.set(String(item.id), { ...map.get(String(item.id)), ...item }));
  return [...map.values()];
}

function mergeData(current, incoming) {
  const merged = { ...current, version: 2 };
  for (const key of ["students", "records", "tasks", "milestones", "materials"]) {
    merged[key] = mergeById(current[key] || [], incoming[key] || []);
  }
  return merged;
}

function summarizeImport(data) {
  return `生徒 ${data.students.length}人、指導記録 ${data.records.length}件、課題 ${data.tasks.length}件を読み込みます。`;
}

async function selectImportFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const encrypted = parsed?.format === "manabi-note-vault" && parsed?.cipher && parsed?.salt && parsed?.iv;
  state.pendingImport = { encrypted, parsed, fileName: file.name };
  $("#import-password-wrap").hidden = !encrypted;
  $("#import-password").required = Boolean(encrypted);
  $("#import-password").value = "";
  $("#import-summary").textContent = encrypted
    ? `「${file.name}」は暗号化バックアップです。作成時のパスフレーズを入力してください。`
    : summarizeImport(normalizeData(parsed));
  $('#import-form [data-form-error]').textContent = "";
  $("#import-dialog").showModal();
}

async function handleImportSubmit(event) {
  event.preventDefault();
  if (event.submitter?.value === "cancel") {
    $("#import-dialog").close();
    state.pendingImport = null;
    return;
  }
  const form = event.currentTarget;
  const errorNode = $('[data-form-error]', form);
  errorNode.textContent = "";
  try {
    let imported;
    if (state.pendingImport.encrypted) {
      const bundle = state.pendingImport.parsed;
      const password = $("#import-password").value;
      const key = await deriveKey(password, base64ToBytes(bundle.salt), bundle.iterations || KDF_ITERATIONS);
      imported = normalizeData(await decryptData(bundle, key));
    } else {
      imported = normalizeData(state.pendingImport.parsed);
    }
    const mode = new FormData(form).get("mode");
    state.data = mode === "replace" ? imported : mergeData(state.data, imported);
    await saveVault();
    $("#import-dialog").close();
    state.pendingImport = null;
    $("#backup-message").textContent = "バックアップをこの端末へ読み込みました。";
    showToast("バックアップを読み込みました");
  } catch (error) {
    errorNode.textContent = state.pendingImport?.encrypted
      ? "読み込めませんでした。パスフレーズまたはファイルを確認してください。"
      : `読み込めませんでした：${error.message}`;
  }
}

function exportEncryptedBackup() {
  if (!state.vault) return;
  const bundle = {
    format: "manabi-note-vault",
    formatVersion: 1,
    iterations: state.vault.iterations,
    salt: state.vault.salt,
    iv: state.vault.iv,
    cipher: state.vault.cipher,
    createdAt: state.vault.createdAt,
    exportedAt: new Date().toISOString()
  };
  const date = localDateStamp();
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `manabi-note-local-${date}.mnvault`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $("#backup-message").textContent = "暗号化バックアップを書き出しました。";
  showToast("暗号化バックアップを書き出しました");
}

function configureVaultScreen(setupMode) {
  state.setupMode = setupMode;
  $("#confirm-password-field").hidden = !setupMode;
  $("#setup-hint").hidden = !setupMode;
  $("#vault-password-confirm").required = setupMode;
  $("#unlock-title").textContent = setupMode ? "この端末の保存領域を作る" : "この端末の記録を開く";
  $("#unlock-description").textContent = setupMode
    ? "生徒情報を暗号化し、このブラウザの中だけに保存します。"
    : "設定したパスフレーズで、この端末内の記録を復号します。";
  $("#vault-submit").textContent = setupMode ? "保存領域を作成" : "開く";
  $("#vault-password").setAttribute("autocomplete", setupMode ? "new-password" : "current-password");
}

async function initialize() {
  const record = await getVaultRecord();
  configureVaultScreen(!record);
  $("#unlock-screen").hidden = false;
  $("#vault-password").focus();
}

async function handleVaultSubmit(event) {
  event.preventDefault();
  const password = $("#vault-password").value;
  const errorNode = $("#vault-error");
  errorNode.textContent = "";
  if (password.length < 10) {
    errorNode.textContent = "10文字以上のパスフレーズを入力してください。";
    return;
  }
  if (state.setupMode && password !== $("#vault-password-confirm").value) {
    errorNode.textContent = "確認用のパスフレーズが一致しません。";
    return;
  }
  $("#vault-submit").disabled = true;
  try {
    if (state.setupMode) await createVault(password);
    else await unlockVault(password);
    state.lastActivity = Date.now();
    showApp();
  } catch (error) {
    errorNode.textContent = state.setupMode ? `保存領域を作れませんでした：${error.message}` : "パスフレーズが違うか、保存データが壊れています。";
  } finally {
    $("#vault-submit").disabled = false;
  }
}

function bindEvents() {
  $("#vault-form").addEventListener("submit", handleVaultSubmit);
  $("#student-form").addEventListener("submit", handleStudentSubmit);
  $("#record-form").addEventListener("submit", handleRecordSubmit);
  $("#import-form").addEventListener("submit", handleImportSubmit);

  $$(".nav-button[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
  $$(".add-student-button").forEach((button) => button.addEventListener("click", openStudentDialog));
  $$(".add-record-button").forEach((button) => button.addEventListener("click", openRecordDialog));
  $("#quick-add-student").addEventListener("click", openStudentDialog);
  $("#quick-add-record").addEventListener("click", openRecordDialog);
  $("#settings-lock").addEventListener("click", lockVault);
  $("#dashboard-search").addEventListener("input", renderStudentLists);
  $("#students-search").addEventListener("input", renderStudentLists);
  $("#record-student-filter").addEventListener("change", renderRecords);
  $("#record-search").addEventListener("input", renderRecords);
  $("#export-encrypted").addEventListener("click", exportEncryptedBackup);
  $("#import-file-button").addEventListener("click", () => $("#import-file").click());
  $("#import-file").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try { await selectImportFile(file); }
    catch (error) {
      $("#backup-message").textContent = `ファイルを読み込めませんでした：${error.message}`;
    }
  });

  for (const eventName of ["pointerdown", "keydown", "touchstart"]) {
    document.addEventListener(eventName, () => { state.lastActivity = Date.now(); }, { passive: true });
  }
  setInterval(() => {
    if (state.key && Date.now() - state.lastActivity > AUTO_LOCK_MS) {
      lockVault();
      showToast("操作がなかったためロックしました");
    }
  }, 60 * 1000);
}

bindEvents();
initialize().catch((error) => {
  $("#unlock-screen").hidden = false;
  $("#vault-error").textContent = `起動できませんでした：${error.message}`;
});

if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
}
