const KEY = "studyPlannerXpState_v1";
const todayKey = () => new Date().toISOString().slice(0, 10);

const defaultState = {
  xp: 0,
  streak: 0,
  lastHabitCompletionDate: null,
  tasks: [],
  habits: [
    { id: crypto.randomUUID(), title: "Revise notes", doneDate: null },
    { id: crypto.randomUUID(), title: "Practice problems", doneDate: null },
    { id: crypto.randomUUID(), title: "Flashcards", doneDate: null }
  ],
  courses: [],
  personalIdeas: [],
  notes: [],
  history: {}
};

let state = structuredClone(defaultState);

(async () => {
  await initFirebase();
  await loadAndSyncFirebase();
})();
const taskFilters = { type: "All", priority: "All" };
const personalFilters = { status: "All" };
const BOARD_DB_NAME = "studyPlannerBoards";
const BOARD_STORE_NAME = "boards";

const wb = {
  overlay: null,
  stageWrap: null,
  stageContainer: null,
  titleEl: null,
  saveStatusEl: null,
  imageInput: null,
  currentIdeaId: null,
  currentIdeaTitle: "",
  stage: null,
  layer: null,
  transformer: null,
  tool: "select",
  isDrawing: false,
  currentLine: null,
  undoStack: [],
  redoStack: [],
  lastSnapshot: "",
  saveTimer: null,
  hasUnsavedChanges: false,
  dbReady: false,
  dbFallback: {},
  usingFallback: false
};

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY));
    const merged = parsed ? { ...defaultState, ...parsed } : structuredClone(defaultState);
    merged.courses = (merged.courses || []).map((course) => {
      if (typeof course.doneDate === "string" || course.doneDate === null) return course;
      if (typeof course.completedAt === "string") {
        return { ...course, doneDate: course.completedAt.slice(0, 10) };
      }
      return { ...course, doneDate: null };
    });
    merged.personalIdeas = (merged.personalIdeas || []).map((idea) => ({
      ...idea,
      hasBoard: Boolean(idea.hasBoard),
      boardUpdatedAt: idea.boardUpdatedAt || null
    }));
    return merged;
  } catch {
    return structuredClone(defaultState);
  }
}

async function loadAndSyncFirebase() {
  state = load();
  const fbState = await loadFromFirebase();
  if (fbState) {
    state = { ...state, ...fbState };
    localStorage.setItem(KEY, JSON.stringify(state));
  }
  render();
  subscribeToFirebaseChanges((remoteState) => {
    state = { ...state, ...remoteState };
    localStorage.setItem(KEY, JSON.stringify(state));
    render();
  });
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  if (isFirebaseReady) {
    saveToFirebase(state);
  }
}

function addXp(amount) {
  state.xp += amount;
}

function getLevelData() {
  const level = Math.floor(state.xp / 100);
  const inLevel = state.xp % 100;
  return { level, inLevel };
}

function addHistory(points) {
  const key = todayKey();
  state.history[key] = (state.history[key] || 0) + points;
}

const taskPhotoInput = document.getElementById("taskPhoto");

document.getElementById("taskForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("taskTitle").value.trim();
  const type = document.getElementById("taskType").value;
  const priority = document.getElementById("taskPriority").value;
  const due = document.getElementById("taskDue").value;
  const estimate = Number(document.getElementById("taskEstimate").value || 0);
  const photoDataUrl = await getTaskPhotoData();
  if (!title || !due) return;

  state.tasks.push({
    id: crypto.randomUUID(),
    title,
    type,
    priority,
    due,
    estimate,
    done: false,
    photoDataUrl
  });
  saveAndRender();
  e.target.reset();
});

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function getTaskPhotoData() {
  const file = taskPhotoInput?.files?.[0];
  if (!file) return null;
  if (!file.type.startsWith("image/")) return null;
  try {
    return await readFileAsDataUrl(file);
  } catch {
    return null;
  }
}

document.getElementById("habitForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = document.getElementById("habitTitle").value.trim();
  if (!title) return;
  state.habits.push({ id: crypto.randomUUID(), title, doneDate: null });
  saveAndRender();
  e.target.reset();
});

document.getElementById("courseForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = document.getElementById("courseTitle").value.trim();
  if (!title) return;
  state.courses.unshift({ id: crypto.randomUUID(), title, doneDate: null, createdAt: new Date().toISOString() });
  saveAndRender();
  e.target.reset();
});

document.getElementById("personalIdeaForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = document.getElementById("personalIdeaTitle").value.trim();
  const status = document.getElementById("personalIdeaStatus").value;
  if (!title) return;
  state.personalIdeas.unshift({
    id: crypto.randomUUID(),
    title,
    status,
    createdAt: new Date().toISOString()
  });
  saveAndRender();
  e.target.reset();
});

document.getElementById("noteForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = document.getElementById("noteText").value.trim();
  if (!text) return;
  state.notes.unshift({
    id: crypto.randomUUID(),
    text,
    createdAt: new Date().toISOString()
  });
  saveAndRender();
  e.target.reset();
});

const taskFilterPanel = document.getElementById("taskFilterPanel");
const taskFilterToggle = document.getElementById("taskFilterToggle");
const taskFilterType = document.getElementById("taskFilterType");
const taskFilterPriority = document.getElementById("taskFilterPriority");
const clearTaskFilters = document.getElementById("clearTaskFilters");
const taskDueInput = document.getElementById("taskDue");
const taskDueIconField = document.querySelector(".icon-field");

taskFilterToggle.addEventListener("click", () => {
  taskFilterPanel.classList.toggle("hidden");
});

taskFilterType.addEventListener("change", () => {
  taskFilters.type = taskFilterType.value;
  saveAndRender();
});

taskFilterPriority.addEventListener("change", () => {
  taskFilters.priority = taskFilterPriority.value;
  saveAndRender();
});

clearTaskFilters.addEventListener("click", () => {
  taskFilters.type = "All";
  taskFilters.priority = "All";
  taskFilterType.value = "All";
  taskFilterPriority.value = "All";
  saveAndRender();
});

const personalFilterPanel = document.getElementById("personalFilterPanel");
const personalFilterToggle = document.getElementById("personalFilterToggle");
const personalFilterStatus = document.getElementById("personalFilterStatus");
const clearPersonalFilters = document.getElementById("clearPersonalFilters");

personalFilterToggle.addEventListener("click", () => {
  personalFilterPanel.classList.toggle("hidden");
});

personalFilterStatus.addEventListener("change", () => {
  personalFilters.status = personalFilterStatus.value;
  saveAndRender();
});

clearPersonalFilters.addEventListener("click", () => {
  personalFilters.status = "All";
  personalFilterStatus.value = "All";
  saveAndRender();
});

if (taskDueIconField && taskDueInput) {
  taskDueIconField.addEventListener("click", () => {
    if (typeof taskDueInput.showPicker === "function") {
      taskDueInput.showPicker();
    } else {
      taskDueInput.focus();
    }
  });
}

document.getElementById("newSemBtn").addEventListener("click", () => {
  state = {
    ...defaultState,
    tasks: [],
    habits: [],
    courses: [],
    personalIdeas: [],
    notes: [],
    history: {},
    xp: 0,
    streak: 0,
    lastHabitCompletionDate: null
  };
  taskFilters.type = "All";
  taskFilters.priority = "All";
  taskFilterType.value = "All";
  taskFilterPriority.value = "All";
  taskFilterPanel.classList.add("hidden");
  saveAndRender();
});

document.getElementById("syncBtn").addEventListener("click", async () => {
  if (!isFirebaseReady) {
    alert("Firebase not ready yet, wait a moment and try again");
    return;
  }
  const btn = document.getElementById("syncBtn");
  btn.textContent = "⏳";
  await saveToFirebase(state);
  setTimeout(() => { btn.textContent = "🔄"; }, 1000);
  alert("Data synced to cloud!");
});

initWhiteboardUi();

function toggleTask(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  if (!t.done) {
    addXp(20);
    addHistory(20);
  }
  t.done = !t.done;
  saveAndRender();
}

function deleteTask(id) {
  state.tasks = state.tasks.filter((x) => x.id !== id);
  saveAndRender();
}

function toggleHabit(id) {
  const habit = state.habits.find((x) => x.id === id);
  if (!habit) return;
  const today = todayKey();
  const willComplete = habit.doneDate !== today;
  habit.doneDate = willComplete ? today : null;

  if (willComplete) {
    addXp(8);
    addHistory(8);
  }

  const doneToday = state.habits.filter((h) => h.doneDate === today).length;
  if (doneToday === state.habits.length && state.habits.length > 0 && state.lastHabitCompletionDate !== today) {
    const last = state.lastHabitCompletionDate;
    if (!last) {
      state.streak = 1;
    } else {
      const diffDays = Math.round((new Date(today) - new Date(last)) / 86400000);
      state.streak = diffDays === 1 ? state.streak + 1 : 1;
    }
    state.lastHabitCompletionDate = today;
    addXp(25);
    addHistory(25);
  }

  saveAndRender();
}

function deleteHabit(id) {
  state.habits = state.habits.filter((x) => x.id !== id);
  saveAndRender();
}

function deleteCourse(id) {
  state.courses = state.courses.filter((x) => x.id !== id);
  saveAndRender();
}

function toggleCourse(id) {
  const course = state.courses.find((x) => x.id === id);
  if (!course) return;
  const today = todayKey();
  const willComplete = !course.doneDate;
  if (willComplete) {
    course.doneDate = today;
    addXp(35);
    addHistory(35);
  } else {
    course.doneDate = null;
  }
  saveAndRender();
}

function cycleIdeaStatus(id) {
  const list = ["Idea", "Building", "Launched"];
  const idea = state.personalIdeas.find((x) => x.id === id);
  if (!idea) return;
  const currentIndex = list.indexOf(idea.status);
  idea.status = list[(currentIndex + 1) % list.length];
  saveAndRender();
}

function deletePersonalIdea(id) {
  state.personalIdeas = state.personalIdeas.filter((x) => x.id !== id);
  deleteBoardForIdea(id);
  saveAndRender();
}

function deleteNote(id) {
  state.notes = state.notes.filter((x) => x.id !== id);
  saveAndRender();
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function weeklyTotals() {
  const weekKeys = Array.from({ length: 7 }, (_, i) => daysAgo(6 - i));
  const points = weekKeys.map((k) => state.history[k] || 0);
  const completedTasks = state.tasks.filter((t) => t.done).length;
  const completedHabits = state.habits.filter((h) => h.doneDate === todayKey()).length;
  return { points, completedTasks, completedHabits };
}

function getFocusScore() {
  const totalTasks = state.tasks.length || 1;
  const taskRate = state.tasks.filter((t) => t.done).length / totalTasks;
  const habitRate = state.habits.length ? state.habits.filter((h) => h.doneDate === todayKey()).length / state.habits.length : 0;
  const streakBoost = Math.min(1, state.streak / 14);
  return Math.round((taskRate * 45 + habitRate * 40 + streakBoost * 15) * 100) / 100;
}

function pieDistribution(completedTasks, completedHabits, completedCourses) {
  const total = completedTasks + completedHabits + completedCourses;
  if (!total) return { tasksPct: 34, habitsPct: 33, coursesPct: 33 };
  const tasksPct = Math.round((completedTasks / total) * 100);
  const habitsPct = Math.round((completedHabits / total) * 100);
  const coursesPct = 100 - tasksPct - habitsPct;
  return { tasksPct, habitsPct, coursesPct };
}

function setWbSaveStatus(text, cls = "") {
  if (!wb.saveStatusEl) return;
  wb.saveStatusEl.textContent = text;
  wb.saveStatusEl.classList.remove("saving", "error");
  if (cls) wb.saveStatusEl.classList.add(cls);
}

function createMainLayerIfMissing() {
  wb.layer = wb.stage.findOne(".main-layer");
  if (!wb.layer) {
    wb.layer = new Konva.Layer({ name: "main-layer" });
    wb.stage.add(wb.layer);
  }
}

function createTransformerIfMissing() {
  wb.transformer = wb.stage.findOne(".wb-transformer");
  if (!wb.transformer) {
    wb.transformer = new Konva.Transformer({
      name: "wb-transformer",
      rotateEnabled: false,
      enabledAnchors: ["top-left", "top-right", "bottom-left", "bottom-right"],
      ignoreStroke: true
    });
    wb.layer.add(wb.transformer);
  }
  wb.transformer.nodes([]);
}

function setActiveToolButton(tool) {
  document.querySelectorAll(".wb-tool-btn[data-tool]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tool === tool);
  });
}

function applyToolMode(tool) {
  wb.tool = tool;
  setActiveToolButton(tool);
  if (!wb.stage) return;
  wb.stage.draggable(tool === "pan");
  if (tool !== "select") wb.transformer?.nodes([]);
}

function resizeWbStage() {
  if (!wb.stage || !wb.stageWrap) return;
  const rect = wb.stageWrap.getBoundingClientRect();
  wb.stage.width(Math.max(320, Math.floor(rect.width)));
  wb.stage.height(Math.max(240, Math.floor(rect.height)));
  wb.stage.batchDraw();
}

function captureBoardSnapshot() {
  if (!wb.stage) return;
  const snap = wb.stage.toJSON();
  if (snap === wb.lastSnapshot) return;
  wb.undoStack.push(snap);
  wb.lastSnapshot = snap;
  if (wb.undoStack.length > 60) wb.undoStack.shift();
  wb.redoStack.length = 0;
}

function restoreBoardSnapshot(snapshot) {
  if (!snapshot) return;
  wb.stage.destroy();
  wb.stage = Konva.Node.create(snapshot, "whiteboardStage");
  createMainLayerIfMissing();
  createTransformerIfMissing();
  bindWhiteboardStageEvents();
  resizeWbStage();
  wb.lastSnapshot = wb.stage.toJSON();
}

function undoWhiteboard() {
  if (wb.undoStack.length <= 1) return;
  const current = wb.undoStack.pop();
  wb.redoStack.push(current);
  const prev = wb.undoStack[wb.undoStack.length - 1];
  restoreBoardSnapshot(prev);
}

function redoWhiteboard() {
  if (!wb.redoStack.length) return;
  const next = wb.redoStack.pop();
  wb.undoStack.push(next);
  restoreBoardSnapshot(next);
}

function wbCommitChange() {
  captureBoardSnapshot();
  wb.hasUnsavedChanges = true;
  scheduleWhiteboardSave();
}

function wbSetSelection(node) {
  if (!wb.transformer) return;
  if (node) wb.transformer.nodes([node]);
  else wb.transformer.nodes([]);
  wb.layer.draw();
}

function bindWhiteboardStageEvents() {
  if (!wb.stage || !wb.layer) return;
  wb.stage.off("mousedown touchstart mousemove touchmove mouseup touchend click wheel");
  wb.layer.off("dragend transformend");

  wb.stage.on("mousedown touchstart", () => {
    if (wb.tool !== "draw" && wb.tool !== "erase") return;
    const pos = wb.stage.getPointerPosition();
    if (!pos) return;
    wb.isDrawing = true;
    wb.currentLine = new Konva.Line({
      points: [pos.x, pos.y],
      stroke: wb.tool === "erase" ? "#000000" : "#8de8ff",
      strokeWidth: wb.tool === "erase" ? 50 : 2,
      lineCap: "round",
      lineJoin: "round",
      draggable: false,
      globalCompositeOperation: wb.tool === "erase" ? "destination-out" : "source-over",
      name: "wb-shape"
    });
    wb.layer.add(wb.currentLine);
  });

  wb.stage.on("mousemove touchmove", () => {
    if (!wb.isDrawing || (wb.tool !== "draw" && wb.tool !== "erase") || !wb.currentLine) return;
    const pos = wb.stage.getPointerPosition();
    if (!pos) return;
    const pts = wb.currentLine.points().concat([pos.x, pos.y]);
    wb.currentLine.points(pts);
    wb.layer.batchDraw();
  });

  wb.stage.on("mouseup touchend", () => {
    if (!wb.isDrawing) return;
    wb.isDrawing = false;
    wb.currentLine = null;
    wbCommitChange();
  });

  wb.stage.on("click", (evt) => {
    const target = evt.target;
    if (wb.tool === "text") {
      const pos = wb.stage.getPointerPosition();
      if (!pos) return;
      const textNode = new Konva.Text({
        x: pos.x,
        y: pos.y,
        text: "Text",
        fontSize: 20,
        fill: "#eaf2ff",
        draggable: true,
        name: "wb-shape"
      });
      textNode.on("dblclick dbltap", () => {
        const next = window.prompt("Edit text", textNode.text());
        if (next !== null) {
          textNode.text(next || "Text");
          wb.layer.batchDraw();
          wbCommitChange();
        }
      });
      wb.layer.add(textNode);
      wbSetSelection(textNode);
      wbCommitChange();
      return;
    }

    if (wb.tool === "link") {
      const pos = wb.stage.getPointerPosition();
      if (!pos) return;
      const url = window.prompt("Enter URL:");
      if (!url || !url.trim()) return;
      let href = url.trim();
      if (!/^https?:\/\//i.test(href)) {
        href = "https://" + href;
      }
      const linkNode = new Konva.Text({
        x: pos.x,
        y: pos.y,
        text: href,
        fontSize: 16,
        fill: "#8de8ff",
        textDecoration: "underline",
        draggable: true,
        name: "wb-shape"
      });
      linkNode.setAttr("wbHref", href);
      linkNode.on("dblclick dbltap", () => {
        const next = window.prompt("Edit link", linkNode.getAttr("wbHref"));
        if (next !== null && next.trim()) {
          let newUrl = next.trim();
          if (!/^https?:\/\//i.test(newUrl)) {
            newUrl = "https://" + newUrl;
          }
          linkNode.setAttr("wbHref", newUrl);
          linkNode.text(newUrl);
          wb.layer.batchDraw();
          wbCommitChange();
        }
      });
      linkNode.on("click tap", () => {
        const href = linkNode.getAttr("wbHref");
        if (href) window.open(href, "_blank");
      });
      wb.layer.add(linkNode);
      wbSetSelection(linkNode);
      wbCommitChange();
      return;
    }

    if (wb.tool === "select") {
      if (target === wb.stage || target === wb.layer || target === wb.transformer) {
        wbSetSelection(null);
      } else {
        wbSetSelection(target);
      }
    }
  });

  wb.layer.on("dragend transformend", () => {
    wbCommitChange();
  });

  wb.stage.on("wheel", (evt) => {
    evt.evt.preventDefault();
    const oldScale = wb.stage.scaleX();
    const pointer = wb.stage.getPointerPosition();
    if (!pointer) return;
    const scaleBy = 1.06;
    const direction = evt.evt.deltaY > 0 ? -1 : 1;
    const newScale = direction > 0 ? oldScale * scaleBy : oldScale / scaleBy;
    const clamped = Math.min(4, Math.max(0.2, newScale));
    const mousePointTo = {
      x: (pointer.x - wb.stage.x()) / oldScale,
      y: (pointer.y - wb.stage.y()) / oldScale
    };
    wb.stage.scale({ x: clamped, y: clamped });
    const newPos = {
      x: pointer.x - mousePointTo.x * clamped,
      y: pointer.y - mousePointTo.y * clamped
    };
    wb.stage.position(newPos);
    wb.stage.batchDraw();
  });
}

function wbZoom(multiplier) {
  if (!wb.stage) return;
  const next = Math.min(4, Math.max(0.2, wb.stage.scaleX() * multiplier));
  wb.stage.scale({ x: next, y: next });
  wb.stage.batchDraw();
}

function wbZoomReset() {
  if (!wb.stage) return;
  wb.stage.scale({ x: 1, y: 1 });
  wb.stage.position({ x: 0, y: 0 });
  wb.stage.batchDraw();
}

function createFreshBoardStage() {
  if (wb.stage) wb.stage.destroy();
  wb.stage = new Konva.Stage({
    container: "whiteboardStage",
    width: 800,
    height: 600,
    draggable: false
  });
  wb.layer = new Konva.Layer({ name: "main-layer" });
  wb.stage.add(wb.layer);
  createTransformerIfMissing();
  bindWhiteboardStageEvents();
  resizeWbStage();
  wb.undoStack = [];
  wb.redoStack = [];
  wb.lastSnapshot = "";
  captureBoardSnapshot();
}

function preprocessImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1800;
        let { width, height } = img;
        const ratio = Math.min(1, maxSide / Math.max(width, height));
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
        const cvs = document.createElement("canvas");
        cvs.width = width;
        cvs.height = height;
        const ctx = cvs.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(cvs.toDataURL("image/jpeg", 0.9));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function addImageToBoard(dataUrl) {
  if (!wb.stage || !wb.layer) return;
  const img = new Image();
  img.onload = () => {
    const node = new Konva.Image({
      image: img,
      x: wb.stage.width() / 2 - img.width / 6,
      y: wb.stage.height() / 2 - img.height / 6,
      width: img.width / 3,
      height: img.height / 3,
      draggable: true,
      name: "wb-shape"
    });
    wb.layer.add(node);
    wbSetSelection(node);
    wbCommitChange();
  };
  img.src = dataUrl;
}

function addFileCardToBoard(fileName, mimeType, dataUrl) {
  if (!wb.stage || !wb.layer) return;
  const group = new Konva.Group({
    x: wb.stage.width() / 2 - 110,
    y: wb.stage.height() / 2 - 40,
    draggable: true,
    name: "wb-shape"
  });

  const bg = new Konva.Rect({
    width: 220,
    height: 80,
    cornerRadius: 12,
    fill: "#0f1f3c",
    stroke: "#3d5a8a",
    strokeWidth: 1
  });
  const icon = new Konva.Text({
    x: 10,
    y: 10,
    text: "FILE",
    fontSize: 12,
    fill: "#8de8ff",
    fontStyle: "bold"
  });
  const title = new Konva.Text({
    x: 10,
    y: 30,
    width: 198,
    text: fileName,
    fontSize: 13,
    fill: "#eaf2ff",
    ellipsis: true
  });
  const subtype = new Konva.Text({
    x: 10,
    y: 55,
    width: 198,
    text: mimeType || "application/octet-stream",
    fontSize: 10,
    fill: "#95a7c5",
    ellipsis: true
  });

  group.add(bg, icon, title, subtype);
  group.setAttrs({
    fileName,
    fileMimeType: mimeType,
    fileDataUrl: dataUrl
  });

  group.on("dblclick dbltap", () => {
    const url = group.getAttr("fileDataUrl");
    const name = group.getAttr("fileName") || "attachment";
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
  });

  wb.layer.add(group);
  wbSetSelection(group);
  wbCommitChange();
}

function openBoardsDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(BOARD_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BOARD_STORE_NAME)) {
        db.createObjectStore(BOARD_STORE_NAME, { keyPath: "ideaId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBoardRecord(ideaId) {
  if (wb.usingFallback) return wb.dbFallback[ideaId] || null;
  const db = await openBoardsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BOARD_STORE_NAME, "readonly");
    const store = tx.objectStore(BOARD_STORE_NAME);
    const req = store.get(ideaId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function saveBoardRecord(ideaId, sceneJson) {
  const payload = {
    ideaId,
    sceneJson,
    version: 1,
    updatedAt: new Date().toISOString()
  };
  if (wb.usingFallback) {
    wb.dbFallback[ideaId] = payload;
    return payload;
  }
  const db = await openBoardsDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(BOARD_STORE_NAME, "readwrite");
    tx.objectStore(BOARD_STORE_NAME).put(payload);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return payload;
}

async function deleteBoardForIdea(ideaId) {
  if (!ideaId) return;
  if (wb.usingFallback) {
    delete wb.dbFallback[ideaId];
    return;
  }
  try {
    const db = await openBoardsDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BOARD_STORE_NAME, "readwrite");
      tx.objectStore(BOARD_STORE_NAME).delete(ideaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

function updateIdeaBoardMeta(ideaId, updatedAt) {
  const idea = state.personalIdeas.find((x) => x.id === ideaId);
  if (!idea) return;
  idea.hasBoard = true;
  idea.boardUpdatedAt = updatedAt;
  save();
}

function scheduleWhiteboardSave() {
  if (!wb.currentIdeaId || !wb.stage) return;
  if (wb.saveTimer) clearTimeout(wb.saveTimer);
  setWbSaveStatus("Saving...", "saving");
  wb.saveTimer = setTimeout(async () => {
    try {
      const payload = await saveBoardRecord(wb.currentIdeaId, wb.stage.toJSON());
      updateIdeaBoardMeta(wb.currentIdeaId, payload.updatedAt);
      wb.hasUnsavedChanges = false;
      setWbSaveStatus("Saved");
    } catch {
      wb.hasUnsavedChanges = false;
      setWbSaveStatus("Save failed (session only)", "error");
    }
  }, 300);
}

async function openIdeaBoard(ideaId, title) {
  if (!window.Konva) {
    window.alert("Whiteboard library failed to load.");
    return;
  }
  wb.currentIdeaId = ideaId;
  wb.currentIdeaTitle = title;
  wb.titleEl.textContent = `${title} - Board`;
  wb.overlay.classList.remove("hidden");
  wb.overlay.setAttribute("aria-hidden", "false");

  let record = null;
  try {
    record = await loadBoardRecord(ideaId);
  } catch {
    wb.usingFallback = true;
    setWbSaveStatus("IndexedDB unavailable, session mode", "error");
    record = await loadBoardRecord(ideaId);
  }

  if (record?.sceneJson) {
    try {
      wb.stage = Konva.Node.create(record.sceneJson, "whiteboardStage");
      wb.stage.position({ x: 0, y: 0 });
      wb.stage.scale({ x: 1, y: 1 });
      createMainLayerIfMissing();
      createTransformerIfMissing();
      bindWhiteboardStageEvents();
      resizeWbStage();
      wb.undoStack = [wb.stage.toJSON()];
      wb.redoStack = [];
      wb.lastSnapshot = wb.stage.toJSON();
      setWbSaveStatus("Saved");
    } catch {
      createFreshBoardStage();
      setWbSaveStatus("Corrupt board recovered", "error");
    }
  } else {
    createFreshBoardStage();
    setWbSaveStatus("Saved");
  }
  applyToolMode("select");
}

function closeIdeaBoard() {
  if (!wb.overlay.classList.contains("hidden") && wb.hasUnsavedChanges) {
    const ok = window.confirm("You have unsaved changes. Close anyway?");
    if (!ok) return;
  }
  if (wb.saveTimer) {
    clearTimeout(wb.saveTimer);
    wb.saveTimer = null;
  }
  wb.overlay.classList.add("hidden");
  wb.overlay.setAttribute("aria-hidden", "true");
  if (wb.stage) {
    wb.stage.destroy();
    wb.stage = null;
  }
  wb.currentIdeaId = null;
  wb.currentIdeaTitle = "";
  wb.undoStack = [];
  wb.redoStack = [];
  wb.lastSnapshot = "";
  wb.hasUnsavedChanges = false;
}

function initWhiteboardUi() {
  wb.overlay = document.getElementById("whiteboardOverlay");
  wb.stageWrap = document.querySelector(".whiteboard-stage-wrap");
  wb.stageContainer = document.getElementById("whiteboardStage");
  wb.titleEl = document.getElementById("wbTitle");
  wb.saveStatusEl = document.getElementById("wbSaveStatus");
  wb.imageInput = document.getElementById("wbImageInput");

  document.getElementById("wbCloseBtn").addEventListener("click", closeIdeaBoard);
  document.querySelectorAll(".wb-tool-btn[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => applyToolMode(btn.dataset.tool));
  });

  document.getElementById("wbPanBtn").addEventListener("click", () => applyToolMode("pan"));
  document.getElementById("wbImageBtn").addEventListener("click", () => wb.imageInput.click());
  document.getElementById("wbDeleteBtn").addEventListener("click", () => {
    const nodes = wb.transformer?.nodes() || [];
    if (!nodes.length) return;
    nodes.forEach((node) => node.destroy());
    wb.transformer.nodes([]);
    wb.layer.batchDraw();
    wbCommitChange();
  });
  document.getElementById("wbUndoBtn").addEventListener("click", undoWhiteboard);
  document.getElementById("wbRedoBtn").addEventListener("click", redoWhiteboard);
  document.getElementById("wbZoomIn").addEventListener("click", () => wbZoom(1.15));
  document.getElementById("wbZoomOut").addEventListener("click", () => wbZoom(0.87));
  document.getElementById("wbZoomReset").addEventListener("click", wbZoomReset);

  wb.imageInput.addEventListener("change", async () => {
    const file = wb.imageInput.files?.[0];
    wb.imageInput.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setWbSaveStatus("File too large (max 8MB)", "error");
      return;
    }
    try {
      if (file.type.startsWith("image/")) {
        const dataUrl = await preprocessImage(file);
        addImageToBoard(dataUrl);
      } else {
        const dataUrl = await readFileAsDataUrl(file);
        addFileCardToBoard(file.name, file.type, dataUrl);
      }
    } catch {
      setWbSaveStatus("File load failed", "error");
    }
  });

  window.addEventListener("resize", () => {
    resizeWbStage();
  });
}

function saveAndRender() {
  save();
  render();
}

function render() {
  const { level, inLevel } = getLevelData();
  document.getElementById("levelLabel").textContent = `Level ${level}`;
  document.getElementById("xpLabel").textContent = `${inLevel} / 100 XP`;
  document.getElementById("xpFill").style.width = `${inLevel}%`;
  document.getElementById("streakLabel").textContent = `Daily Streak: ${state.streak}`;

  const todayDoneHabits = state.habits.filter((h) => h.doneDate === todayKey()).length;
  const taskCompletionRate = state.tasks.length ? Math.round((state.tasks.filter((t) => t.done).length / state.tasks.length) * 100) : 0;
  const habitCompletionRate = state.habits.length ? Math.round((todayDoneHabits / state.habits.length) * 100) : 0;
  document.getElementById("completionLabel").textContent = `Today: ${Math.round((taskCompletionRate + habitCompletionRate) / 2)}%`;

  const totalTasksEl = document.getElementById("totalTasks");
  const overdueEl = document.getElementById("overdueCount");
  const focusEl = document.getElementById("focusScore");
  const overdue = state.tasks.filter((t) => !t.done && t.due < todayKey()).length;
  totalTasksEl.textContent = String(state.tasks.length);
  overdueEl.textContent = String(overdue);
  focusEl.textContent = String(getFocusScore());

  const taskList = document.getElementById("taskList");
  taskList.innerHTML = "";
  const isFiltered = taskFilters.type !== "All" || taskFilters.priority !== "All";
  taskFilterToggle.classList.toggle("active", isFiltered);
  [...state.tasks]
    .filter((task) => {
      const typeMatch = taskFilters.type === "All" || task.type === taskFilters.type;
      const priorityMatch = taskFilters.priority === "All" || task.priority === taskFilters.priority;
      return typeMatch && priorityMatch;
    })
    .sort((a, b) => a.due.localeCompare(b.due))
    .forEach((task) => {
      const li = document.createElement("li");
      li.className = "item";
      li.innerHTML = `
        <div>
          <strong>${task.done ? "✅ " : ""}${escapeHtml(task.title)}</strong>
          <small>${task.type} • Due ${task.due} • Est ${task.estimate || 0}h</small>
          ${task.photoDataUrl ? `<img class="task-photo" src="${task.photoDataUrl}" alt="Task photo" />` : ""}
          <span class="badge ${task.priority.toLowerCase()}">${task.priority}</span>
        </div>
        <div class="actions">
          <button data-action="toggle" class="symbol-btn" title="${task.done ? "Uncheck task" : "Check task"}" aria-label="${task.done ? "Uncheck task" : "Check task"}">✓</button>
          <button data-action="delete" class="danger symbol-btn" title="Delete task" aria-label="Delete task">✕</button>
        </div>
      `;
      li.querySelector('[data-action="toggle"]').addEventListener("click", () => toggleTask(task.id));
      li.querySelector('[data-action="delete"]').addEventListener("click", () => deleteTask(task.id));
      taskList.appendChild(li);
    });

  const habitList = document.getElementById("habitList");
  habitList.innerHTML = "";
  state.habits.forEach((habit) => {
    const doneToday = habit.doneDate === todayKey();
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${doneToday ? "🔥 " : ""}${escapeHtml(habit.title)}</strong>
        <small>${doneToday ? "Completed today" : "Not completed today"}</small>
      </div>
      <div class="actions">
        <button data-action="toggle" class="symbol-btn" title="${doneToday ? "Uncheck habit" : "Check habit"}" aria-label="${doneToday ? "Uncheck habit" : "Check habit"}">✓</button>
        <button data-action="delete" class="danger symbol-btn" title="Delete habit" aria-label="Delete habit">✕</button>
      </div>
    `;
    li.querySelector('[data-action="toggle"]').addEventListener("click", () => toggleHabit(habit.id));
    li.querySelector('[data-action="delete"]').addEventListener("click", () => deleteHabit(habit.id));
    habitList.appendChild(li);
  });

  const courseList = document.getElementById("courseList");
  courseList.innerHTML = "";
  state.courses.forEach((course) => {
    const isDone = Boolean(course.doneDate);
    const completedText = course.doneDate ? `Completed ${new Date(course.doneDate).toLocaleDateString()}` : "Not completed yet";
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${isDone ? "🏅 " : ""}${escapeHtml(course.title)}</strong>
        <small>${completedText}</small>
      </div>
      <div class="actions">
        <button data-action="toggle" class="symbol-btn" title="${isDone ? "Uncheck course" : "Check course"}" aria-label="${isDone ? "Uncheck course" : "Check course"}">✓</button>
        <button data-action="delete" class="danger symbol-btn" title="Delete course" aria-label="Delete course">✕</button>
      </div>
    `;
    li.querySelector('[data-action="toggle"]').addEventListener("click", () => toggleCourse(course.id));
    li.querySelector('[data-action="delete"]').addEventListener("click", () => deleteCourse(course.id));
    courseList.appendChild(li);
  });

  const personalIdeaList = document.getElementById("personalIdeaList");
  personalIdeaList.innerHTML = "";
  const personalIsFiltered = personalFilters.status !== "All";
  personalFilterToggle.classList.toggle("active", personalIsFiltered);
  const personalFiltered = state.personalIdeas.filter((idea) => {
    return personalFilters.status === "All" || idea.status === personalFilters.status;
  });
  personalFiltered.forEach((idea) => {
    const date = new Date(idea.createdAt).toLocaleDateString();
    const statusClass = idea.status.toLowerCase();
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(idea.title)}</strong>
        <small>Added ${date}</small>
        <span class="badge ${statusClass}">${idea.status}</span>
      </div>
      <div class="actions">
        <button data-action="board" class="symbol-btn" title="Open board" aria-label="Open board">🧩</button>
        <button data-action="cycle">Status</button>
        <button data-action="delete" class="danger">Delete</button>
      </div>
    `;
    li.querySelector('[data-action="board"]').addEventListener("click", () => openIdeaBoard(idea.id, idea.title));
    li.querySelector('[data-action="cycle"]').addEventListener("click", () => cycleIdeaStatus(idea.id));
    li.querySelector('[data-action="delete"]').addEventListener("click", () => deletePersonalIdea(idea.id));
    personalIdeaList.appendChild(li);
  });

  const noteList = document.getElementById("noteList");
  noteList.innerHTML = "";
  state.notes.forEach((note) => {
    const noteDate = new Date(note.createdAt).toLocaleDateString();
    const li = document.createElement("li");
    li.className = "item";
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(note.text)}</strong>
        <small>${noteDate}</small>
      </div>
      <div class="actions">
        <button data-action="delete-note" class="danger symbol-btn icon-bin-btn" title="Delete note" aria-label="Delete note">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 3h6l1 2h5v2H3V5h5l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM6 9h2v9H6V9z"></path>
          </svg>
        </button>
      </div>
    `;
    li.querySelector('[data-action="delete-note"]').addEventListener("click", () => deleteNote(note.id));
    noteList.appendChild(li);
  });

  const { points, completedTasks, completedHabits } = weeklyTotals();
  const completedCourses = state.courses.filter((course) => Boolean(course.doneDate)).length;
  document.getElementById("weeklyTasks").textContent = String(completedTasks);
  document.getElementById("weeklyHabits").textContent = String(completedHabits);
  document.getElementById("weeklyCourses").textContent = String(completedCourses);

  const { tasksPct, habitsPct, coursesPct } = pieDistribution(completedTasks, completedHabits, completedCourses);
  const pie = document.getElementById("pieChart");
  pie.style.background = `conic-gradient(var(--accent) 0 ${tasksPct}%, var(--accent-3) ${tasksPct}% ${tasksPct + habitsPct}%, #ffbe5b ${tasksPct + habitsPct}% 100%)`;
  document.getElementById("pieTasks").textContent = `${tasksPct}%`;
  document.getElementById("pieHabits").textContent = `${habitsPct}%`;
  document.getElementById("pieCourses").textContent = `${coursesPct}%`;

  const mini = document.getElementById("miniChart");
  mini.innerHTML = "";
  const max = Math.max(10, ...points);
  points.forEach((p) => {
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.height = `${Math.max(8, Math.round((p / max) * 96))}px`;
    bar.title = `${p} XP`;
    mini.appendChild(bar);
  });
}

function escapeHtml(v) {
  return v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
