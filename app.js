const quotes = [
  "Every tangled grid hides one clean thread.",
  "Trust the corners—dead ends are just clues in disguise.",
  "One calm stroke solves what rushing cannot.",
  "Look ahead two turns before you commit to the edge.",
  "Small steps, full board, clear mind."
];

const PROFILE_STORAGE_KEY = "fluxpath-profiles";
const ACTIVE_PROFILE_KEY = "fluxpath-active-profile";
const THEME_STORAGE_KEY = "fluxpath-theme";
const VALID_THEMES = ["light", "dark", "auto"];

function readProfiles() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY));
    if (Array.isArray(saved) && saved.length) {
      const currentId = localStorage.getItem(ACTIVE_PROFILE_KEY);
      const legacyTheme = localStorage.getItem(THEME_STORAGE_KEY);
      return saved.map(profile => ({
        ...profile,
        theme: VALID_THEMES.includes(profile.theme)
          ? profile.theme
          : profile.id === currentId && VALID_THEMES.includes(legacyTheme) ? legacyTheme : "auto"
      }));
    }
  } catch (_) {}

  const legacyName = localStorage.getItem("fluxpath-name");
  const legacyTheme = localStorage.getItem(THEME_STORAGE_KEY);
  return [
    { id: "profile-1", name: legacyName || "Explorer", level: 1, theme: VALID_THEMES.includes(legacyTheme) ? legacyTheme : "auto" },
    { id: "profile-2", name: "Player 2", level: 1, theme: "auto" },
    { id: "profile-3", name: "Player 3", level: 1, theme: "auto" }
  ];
}

let profiles = readProfiles();
let activeProfileId = localStorage.getItem(ACTIVE_PROFILE_KEY) || profiles[0].id;
if (!profiles.some(profile => profile.id === activeProfileId)) activeProfileId = profiles[0].id;

function activeProfile() {
  return profiles.find(profile => profile.id === activeProfileId) || profiles[0];
}

const state = {
  level: activeProfile().level,
  size: 4,
  nodes: new Map(),
  solution: [],
  path: [],
  walls: new Set(),
  playerName: activeProfile().name,
  seconds: 0,
  timerId: null,
  dragging: false,
  quoteIndex: 0,
  moves: 0,
  completed: false
};

const board = document.getElementById("board");
const progressText = document.getElementById("progressText");
const progressDots = document.getElementById("progressDots");
const timer = document.getElementById("timer");
const greeting = document.getElementById("greeting");
const avatar = document.getElementById("avatar");
const levelLabel = document.getElementById("levelLabel");

function key(row, col) { return `${row}-${col}`; }

function generateSolution(size, walls, seed) {
  const openCount = size * size - walls.size;
  const start = [0, 0];
  if (walls.has(key(0, 0))) return [];

  const visited = new Set([key(0, 0)]);
  const path = [start];

  function neighbors(row, col) {
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const offset = (seed * 17 + row * 31 + col * 13) % directions.length;
    const rotated = directions.map((_, i) => directions[(i + offset) % directions.length]);
    return rotated
      .map(([dr, dc]) => [row + dr, col + dc])
      .filter(([r, c]) =>
        r >= 0 && c >= 0 && r < size && c < size &&
        !walls.has(key(r, c)) && !visited.has(key(r, c))
      )
      .sort((a, b) => {
        const degreeA = neighborsForDegree(a[0], a[1]).length;
        const degreeB = neighborsForDegree(b[0], b[1]).length;
        return degreeA - degreeB;
      });
  }

  function neighborsForDegree(row, col) {
    let count = 0;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const r = row + dr;
      const c = col + dc;
      if (r >= 0 && c >= 0 && r < size && c < size &&
          !walls.has(key(r, c)) && !visited.has(key(r, c))) count++;
    }
    return Array(count).fill(0);
  }

  function remainingConnected() {
    let startFound = null;
    for (let r = 0; r < size && !startFound; r++) {
      for (let c = 0; c < size; c++) {
        if (!walls.has(key(r, c)) && !visited.has(key(r, c))) {
          startFound = [r, c];
          break;
        }
      }
    }
    if (!startFound) return true;

    const seen = new Set([key(startFound[0], startFound[1])]);
    const queue = [startFound];
    while (queue.length) {
      const [r, c] = queue.shift();
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        const k = key(nr, nc);
        if (nr >= 0 && nc >= 0 && nr < size && nc < size &&
            !walls.has(k) && !visited.has(k) && !seen.has(k)) {
          seen.add(k);
          queue.push([nr, nc]);
        }
      }
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!walls.has(key(r, c)) && !visited.has(key(r, c)) && !seen.has(key(r, c))) return false;
      }
    }
    return true;
  }

  function search() {
    if (path.length === openCount) return true;
    if (!remainingConnected()) return false;

    const [row, col] = path.at(-1);
    for (const [r, c] of neighbors(row, col)) {
      const k = key(r, c);
      visited.add(k);
      path.push([r, c]);
      if (search()) return true;
      path.pop();
      visited.delete(k);
    }
    return false;
  }

  return search() ? path.map(cell => [...cell]) : [];
}

function loadLevel(level) {
  state.level = level;
  const profile = activeProfile();
  profile.level = level;
  profile.name = state.playerName;
  saveProfiles();
  state.size = level <= 3 ? 4 : level <= 10 ? 5 : 6;
  state.seconds = 0;
  state.moves = 0;
  state.completed = false;
  state.path = [];
  state.nodes = new Map();
  state.walls = new Set();

  const n = state.size;
  if (level >= 4) {
    const count = level < 8 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const candidates = [];
      for (let row = 0; row < n; row++) {
        for (let col = 0; col < n; col++) {
          if ((row !== 0 || col !== 0) && !(row === n - 1 && col === n - 1)) {
            candidates.push([row, col]);
          }
        }
      }
      const cell = candidates[(level * 3 + i * 7) % candidates.length];
      state.walls.add(key(cell[0], cell[1]));
    }
  }

  state.solution = generateSolution(n, state.walls, level);
  if (!state.solution.length) {
    state.walls.clear();
    state.solution = generateSolution(n, state.walls, level);
  }

  if (level <= 3) {
    const nodeIndexes = [0, Math.floor(state.solution.length * 0.33), Math.floor(state.solution.length * 0.66), state.solution.length - 1];
    nodeIndexes.forEach((idx, i) => {
      const cell = state.solution[idx];
      state.nodes.set(key(cell[0], cell[1]), i + 1);
    });
  } else {
    const nodeCount = level <= 10 ? 5 : 6;
    for (let i = 0; i < nodeCount; i++) {
      const idx = i === nodeCount - 1
        ? state.solution.length - 1
        : Math.floor(i * (state.solution.length - 1) / (nodeCount - 1));
      const cell = state.solution[idx];
      state.nodes.set(key(cell[0], cell[1]), i + 1);
    }
  }

  state.path = [state.solution[0]];
  levelLabel.textContent = `LEVEL ${level}`;
  updateProfile();
  timer.textContent = "00:00";
  clearInterval(state.timerId);
  state.timerId = setInterval(() => {
    state.seconds++;
    timer.textContent = formatTime(state.seconds);
  }, 1000);
  renderBoard();
  updateProfile();
}

function renderBoard() {
  board.innerHTML = "";
  board.style.gridTemplateColumns = `repeat(${state.size}, 1fr)`;
  board.style.gridTemplateRows = `repeat(${state.size}, 1fr)`;

  for (let row = 0; row < state.size; row++) {
    for (let col = 0; col < state.size; col++) {
      const cell = document.createElement("div");
      const k = key(row, col);
      cell.className = "cell";
      cell.dataset.row = row;
      cell.dataset.col = col;
      if (state.walls.has(k)) cell.classList.add("blocked");
      if (state.nodes.has(k)) {
        const node = document.createElement("span");
        node.className = "node";
        node.textContent = state.nodes.get(k);
        cell.appendChild(node);
      }
      cell.addEventListener("pointerdown", pointerDown);
      cell.addEventListener("pointerenter", pointerEnter);
      board.appendChild(cell);
    }
  }

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "path-svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  arrow.setAttribute("class", "path-arrow");
  svg.appendChild(line);
  svg.appendChild(arrow);
  board.appendChild(svg);
  updatePath();
}

function getCellCoordinates(cell) {
  const row = Number(cell[0]);
  const col = Number(cell[1]);
  return [((col + 0.5) / state.size) * 100, ((row + 0.5) / state.size) * 100];
}

function getCellPoint(cell) {
  return getCellCoordinates(cell).join(",");
}

function updatePath() {
  const visited = new Set(state.path.map(cell => key(cell[0], cell[1])));
  document.querySelectorAll(".cell").forEach(cell => {
    const k = key(Number(cell.dataset.row), Number(cell.dataset.col));
    cell.classList.toggle("visited", visited.has(k));
    cell.classList.toggle("current", state.path.length && k === key(state.path.at(-1)[0], state.path.at(-1)[1]));
  });

  const line = board.querySelector("polyline");
  if (line) line.setAttribute("points", state.path.map(getCellPoint).join(" "));

  const arrow = board.querySelector(".path-arrow");
  if (arrow) {
    const [x, y] = getCellCoordinates(state.path.at(-1));
    const previous = state.path.at(-2);
    const current = state.path.at(-1);
    const direction = previous
      ? [current[1] - previous[1], current[0] - previous[0]]
      : [1, 0];
    const length = Math.hypot(direction[0], direction[1]) || 1;
    const dx = direction[0] / length;
    const dy = direction[1] / length;
    const tipX = x + dx * 11;
    const tipY = y + dy * 11;
    const baseX = x + dx * 5;
    const baseY = y + dy * 5;
    const sideX = -dy * 4.5;
    const sideY = dx * 4.5;
    arrow.setAttribute("points", [
      `${tipX},${tipY}`,
      `${baseX + sideX},${baseY + sideY}`,
      `${baseX - sideX},${baseY - sideY}`
    ].join(" "));
  }

  const openCount = state.size * state.size - state.walls.size;
  progressText.textContent = `${state.path.length} / ${openCount} cells filled`;
  const progress = Math.round((state.path.length / openCount) * 100);
  document.getElementById("progressPercent").textContent = `${progress}%`;
  document.getElementById("progressBar").style.width = `${progress}%`;
  progressDots.innerHTML = Array.from({ length: Math.min(openCount, 16) }, (_, i) =>
    `<i class="${i < (state.path.length / openCount) * Math.min(openCount, 16) ? "on" : ""}"></i>`
  ).join("");
}

function pointerDown(event) {
  if (event.pointerType) board.setPointerCapture?.(event.pointerId);
  state.dragging = true;
  tryStep(event.currentTarget);
}

function pointerEnter(event) {
  if (state.dragging) tryStep(event.currentTarget);
}

window.addEventListener("pointerup", () => { state.dragging = false; });
board.addEventListener("pointermove", event => {
  if (!state.dragging) return;
  const element = document.elementFromPoint(event.clientX, event.clientY)?.closest(".cell");
  if (element && board.contains(element)) tryStep(element);
});

function tryStep(cellEl) {
  if (cellEl.classList.contains("blocked")) {
    shake(cellEl);
    return;
  }

  const row = Number(cellEl.dataset.row);
  const col = Number(cellEl.dataset.col);
  const k = key(row, col);
  const last = state.path.at(-1);
  if (!last) return;
  const distance = Math.abs(last[0] - row) + Math.abs(last[1] - col);
  if (distance !== 1) return;

  const existingIndex = state.path.findIndex(item => key(item[0], item[1]) === k);
  if (existingIndex !== -1) {
    state.path = state.path.slice(0, existingIndex + 1);
    state.moves++;
    updatePath();
    return;
  }

  if (state.nodes.has(k)) {
    const nodeNumber = state.nodes.get(k);
    const highestVisited = Math.max(
      0,
      ...state.path
        .map(item => state.nodes.get(key(item[0], item[1])))
        .filter(Boolean)
    );
    if (nodeNumber !== highestVisited + 1) {
      shake(cellEl);
      return;
    }
  }

  state.path.push([row, col]);
  state.moves++;
  updatePath();
  if (navigator.vibrate) navigator.vibrate(state.nodes.has(k) ? [10, 20, 18] : 8);
  checkWin();
}

function shake(cell) {
  cell.animate([
    { transform: "translateX(0)" },
    { transform: "translateX(-4px)" },
    { transform: "translateX(4px)" },
    { transform: "translateX(0)" }
  ], { duration: 220 });
  if (navigator.vibrate) navigator.vibrate(18);
}

function undo() {
  if (state.path.length > 1) {
    state.path.pop();
    state.moves++;
    updatePath();
  }
}

function reset() {
  state.path = [state.solution[0]];
  state.moves++;
  updatePath();
}

function hint() {
  let matchingPrefixLength = 0;
  for (let i = 0; i < state.path.length; i++) {
    if (i >= state.solution.length ||
        key(state.path[i][0], state.path[i][1]) !== key(state.solution[i][0], state.solution[i][1])) {
      break;
    }
    matchingPrefixLength = i + 1;
  }

  state.path = state.solution.slice(0, matchingPrefixLength);
  if (!state.path.length) state.path = [state.solution[0]];

  for (let i = matchingPrefixLength; i < Math.min(matchingPrefixLength + 2, state.solution.length); i++) {
    state.path.push(state.solution[i]);
  }
  state.moves++;
  updatePath();
  checkWin();
}

function checkWin() {
  if (state.completed) return;

  const openCount = state.size * state.size - state.walls.size;
  const lastPath = state.path.at(-1);
  const nodeCount = state.nodes.size;
  const visitedNodes = new Set();

  state.path.forEach(cell => {
    const nodeNumber = state.nodes.get(key(cell[0], cell[1]));
    if (nodeNumber) visitedNodes.add(nodeNumber);
  });

  const lastNodeNumber = state.nodes.get(key(lastPath[0], lastPath[1]));
  const allNodesVisited = visitedNodes.size === nodeCount &&
    [...visitedNodes].every(number => number >= 1 && number <= nodeCount);

  if (state.path.length === openCount && allNodesVisited && lastNodeNumber === nodeCount) {
    state.completed = true;
    clearInterval(state.timerId);
    setTimeout(() => showSuccess(), 220);
  }
}

function showSuccess() {
  const modal = document.getElementById("successModal");
  document.getElementById("successTitle").textContent = `Great job, ${state.playerName}!`;
  document.getElementById("successTime").textContent = `Solved in ${formatTime(state.seconds)} · ${state.moves} moves`;
  state.quoteIndex = (state.quoteIndex + 1) % quotes.length;
  document.getElementById("nextQuote").textContent = quotes[state.quoteIndex];
  document.getElementById("quoteBanner").textContent = quotes[state.quoteIndex];
  modal.classList.remove("hidden");
  if (navigator.vibrate) navigator.vibrate([30, 60, 30, 60, 50]);
}

function formatTime(seconds) {
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function updateProfile() {
  greeting.textContent = `Hi, ${state.playerName}`;
  avatar.textContent = state.playerName.charAt(0).toUpperCase();
  document.getElementById("profileLevel").textContent = `Level ${state.level}`;
  document.getElementById("settingsNameInput").value = state.playerName;
  renderProfileList();
}

function saveProfiles() {
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profiles));
  localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfileId);
  localStorage.setItem("fluxpath-name", state.playerName);
}

function renderProfileList() {
  const list = document.getElementById("profileList");
  if (!list) return;
  list.innerHTML = profiles.map(profile => `
    <div class="profile-option ${profile.id === activeProfileId ? "active" : ""}">
      <button type="button" class="profile-select" data-profile-id="${profile.id}" aria-current="${profile.id === activeProfileId ? "true" : "false"}">
        <strong>${escapeHtml(profile.name)}</strong>
        <span>Level ${profile.level}</span>
      </button>
      <button type="button" class="delete-profile" data-delete-profile="${profile.id}" aria-label="Delete ${escapeHtml(profile.name)}" ${profiles.length === 1 ? "disabled" : ""}>×</button>
    </div>
  `).join("");

  list.querySelectorAll("[data-profile-id]").forEach(button => {
    button.addEventListener("click", () => switchProfile(button.dataset.profileId));
  });
  list.querySelectorAll("[data-delete-profile]").forEach(button => {
    button.addEventListener("click", () => deleteProfile(button.dataset.deleteProfile));
  });
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

function switchProfile(profileId) {
  const profile = profiles.find(item => item.id === profileId);
  if (!profile) return;
  activeProfileId = profile.id;
  state.playerName = profile.name;
  saveProfiles();
  applyTheme(profile.theme);
  document.getElementById("welcomeModal").classList.add("hidden");
  updateProfile();
  loadLevel(profile.level || 1);
}

function deleteProfile(profileId) {
  if (profiles.length <= 1) return;
  const deletedActiveProfile = profileId === activeProfileId;
  profiles = profiles.filter(profile => profile.id !== profileId);

  if (deletedActiveProfile) {
    activeProfileId = profiles[0].id;
    state.playerName = activeProfile().name;
    state.level = activeProfile().level || 1;
    saveProfiles();
    applyTheme(activeProfile().theme);
    loadLevel(state.level);
  } else {
    saveProfiles();
  }
  renderProfileList();
}

function applyTheme(theme) {
  if (!VALID_THEMES.includes(theme)) theme = "auto";
  const resolved = theme === "auto"
    ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : theme;
  document.documentElement.dataset.theme = resolved;
  window.ReactNativeWebView?.postMessage(resolved);
  document.querySelectorAll("[data-theme-option]").forEach(button => {
    const selected = button.dataset.themeOption === theme;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-checked", String(selected));
  });
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = resolved === "dark" ? "#181922" : "#f7f6f2";
}

function initializeTheme() {
  const theme = activeProfile().theme;
  applyTheme(theme);
  document.querySelectorAll("[data-theme-option]").forEach(button => {
    button.addEventListener("click", () => {
      activeProfile().theme = button.dataset.themeOption;
      saveProfiles();
      applyTheme(activeProfile().theme);
    });
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (activeProfile().theme === "auto") applyTheme("auto");
  });
}

document.getElementById("undoButton").addEventListener("click", undo);
document.getElementById("resetButton").addEventListener("click", reset);
document.getElementById("hintButton").addEventListener("click", hint);

document.getElementById("nameInput").addEventListener("input", event => {
  document.getElementById("nameCount").textContent = `${event.target.value.length} / 20`;
});

document.getElementById("startButton").addEventListener("click", () => {
  const input = document.getElementById("nameInput");
  state.playerName = input.value.trim() || "Explorer";
  activeProfile().name = state.playerName;
  saveProfiles();
  document.getElementById("welcomeModal").classList.add("hidden");
  updateProfile();
});

function openSettings() {
  document.getElementById("settingsNameInput").value = state.playerName;
  document.getElementById("settingsModal").classList.remove("hidden");
}
document.getElementById("settingsButton").addEventListener("click", openSettings);
document.getElementById("profileButton").addEventListener("click", openSettings);
document.getElementById("closeSettings").addEventListener("click", () => document.getElementById("settingsModal").classList.add("hidden"));
document.getElementById("saveNameButton").addEventListener("click", () => {
  state.playerName = document.getElementById("settingsNameInput").value.trim() || "Explorer";
  activeProfile().name = state.playerName;
  saveProfiles();
  updateProfile();
  document.getElementById("settingsModal").classList.add("hidden");
});

document.getElementById("addProfileButton").addEventListener("click", () => {
  const number = profiles.length + 1;
  const profile = {
    id: `profile-${Date.now()}`,
    name: `Player ${number}`,
    level: 1,
    theme: "auto"
  };
  profiles.push(profile);
  activeProfileId = profile.id;
  state.playerName = profile.name;
  saveProfiles();
  updateProfile();
  loadLevel(1);
  document.getElementById("settingsModal").classList.add("hidden");
});

document.getElementById("nextPuzzleButton").addEventListener("click", () => {
  document.getElementById("successModal").classList.add("hidden");
  loadLevel(state.level + 1);
});

const firstLaunch = !localStorage.getItem(PROFILE_STORAGE_KEY) && !localStorage.getItem("fluxpath-name");
if (!firstLaunch) {
  document.getElementById("welcomeModal").classList.add("hidden");
}

initializeTheme();
loadLevel(state.level);
