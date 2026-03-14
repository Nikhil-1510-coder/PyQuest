/**
 * js/engine.js
 * ─────────────────────────────────────────────────
 * PyQuest Game Engine
 *
 * Responsibilities:
 *  - Page routing (Home → Lesson → Puzzle)
 *  - Puzzle state management
 *  - Sending code to backend API and animating results
 *  - Win detection and progress saving
 *  - UI helpers (console, stats, nav, confetti)
 */

// ── State ─────────────────────────────────────────────────────
const State = {
  currentLevelIdx:  0,
  player:           { row: 0, col: 0 },
  remainingCoins:   [],
  collectedCoins:   [],
  movesUsed:        0,
  isRunning:        false,
  completedLevels:  [],   // level IDs
  hintShown:        false,
};

// ── DOM Shorthand ─────────────────────────────────────────────
const $ = id => document.getElementById(id);

// ── Routing ───────────────────────────────────────────────────

function showPage(name) {
  ["home", "lesson", "puzzle"].forEach(p => {
    $(`page-${p}`).classList.toggle("active", p === name);
  });
  window.scrollTo(0, 0);
}

async function goToLesson(idx) {
  State.currentLevelIdx = idx;
  const puzzle = PuzzleStore.getByIndex(idx);
  if (!puzzle) return;

  $("lesson-level-label").textContent = puzzle.subtitle;
  $("lesson-title").textContent       = puzzle.title;
  $("lesson-content").innerHTML       = puzzle.lessonHTML;

  updateNavButtons();
  showPage("lesson");
}

function goToPuzzle() {
  loadPuzzle(PuzzleStore.getByIndex(State.currentLevelIdx));
  showPage("puzzle");
}

function goToNextLevel() {
  hideWinOverlay();
  const next = State.currentLevelIdx + 1;
  if (next < PuzzleStore.count()) {
    goToLesson(next);
  } else {
    showPage("home");
    updateHomePage();
  }
}

// ── Puzzle Loading ────────────────────────────────────────────

function loadPuzzle(puzzle) {
  if (!puzzle) return;

  // Reset runtime state
  State.player         = { ...puzzle.playerStart };
  State.remainingCoins = puzzle.coins.map(c => ({ ...c }));
  State.collectedCoins = [];
  State.movesUsed      = 0;
  State.isRunning      = false;
  State.hintShown      = false;

  // Populate UI
  $("puzzle-emoji").textContent    = puzzle.emoji;
  $("puzzle-title").textContent    = puzzle.title;
  $("puzzle-subtitle").textContent = puzzle.subtitle;
  $("code-editor").value           = puzzle.starterCode.trim();

  // Command chips
  const chips = $("command-chips");
  chips.innerHTML = "";
  const FUNC_CMDS = ["move_right","move_left","move_up","move_down","collect_coin",
                     "is_wall_ahead","is_coin_ahead","is_hazard_ahead"];
  puzzle.allowedCommands.forEach(cmd => {
    const chip = document.createElement("span");
    chip.className   = "command-chip";
    chip.textContent = FUNC_CMDS.includes(cmd) ? `${cmd}()` : cmd;
    chips.appendChild(chip);
  });

  // Objective text
  let obj = puzzle.winCondition === "collect_all_coins"
    ? "💰 Collect <strong>all coins</strong> then reach the 🏁 goal."
    : "🏁 Reach the <strong>green goal tile</strong>.";
  if (puzzle.hazards.length > 0)
    obj += " ⚠️ <strong>Avoid red hazard tiles!</strong>";
  $("puzzle-instructions").innerHTML = obj;

  // Reset hint
  $("hint-box").classList.remove("visible");
  State.hintShown = false;
  $("btn-hint").textContent = "💡 Hint";

  // Reset console & stats
  clearConsole();
  consoleLog("sys", `// Level ${puzzle.id}: ${puzzle.title} — Ready!`);
  updateStats(puzzle);

  // Progress bar
  $("progress-fill").style.width =
    ((State.currentLevelIdx / PuzzleStore.count()) * 100) + "%";

  // Render maze
  PuzzleStore.renderGrid(puzzle, State.player, State.collectedCoins);
}

// ── Run Code ──────────────────────────────────────────────────

async function runCode() {
  if (State.isRunning) return;

  const puzzle = PuzzleStore.getByIndex(State.currentLevelIdx);
  const code   = $("code-editor").value.trim();

  if (!code) {
    consoleLog("err", "⚠️ No code to run! Write some Python above.");
    return;
  }
  if (code.length > CONFIG.MAX_CODE_LENGTH) {
    consoleLog("err", `⚠️ Code too long (max ${CONFIG.MAX_CODE_LENGTH} characters).`);
    return;
  }

  State.isRunning = true;
  const btnRun    = $("btn-run");
  btnRun.disabled = true;
  btnRun.textContent = "Running…";
  clearConsole();
  consoleLog("sys", "// Running your code…\n");

  // Build sensor state for the backend
  const sensorState = buildSensorState(puzzle, State.player);

  let result;
  try {
    result = await API.runCode(code, sensorState);
  } catch (err) {
    consoleLog("err", "❌ Network error: " + err.message);
    finishRun(btnRun);
    return;
  }

  // Show print() output from backend
  if (result.output) {
    result.output.trim().split("\n").forEach(line => consoleLog("out", line));
  }

  // Handle syntax / runtime errors reported by backend
  if (result.status === "syntax_error" || result.status === "runtime_error") {
    consoleLog("err", "❌ " + result.message);
    finishRun(btnRun);
    return;
  }

  // Animate the returned move sequence
  const moves = result.moves || [];
  if (moves.length === 0) {
    consoleLog("info", "ℹ️  No movement commands found in your code.");
    finishRun(btnRun);
    return;
  }

  let won = false;
  for (const moveCmd of moves) {
    const outcome = applyMove(moveCmd, puzzle);
    await delay(CONFIG.MOVE_DELAY_MS);

    if (outcome === "hazard") {
      $("code-editor").closest(".editor-panel").classList.add("shake");
      setTimeout(() =>
        $("code-editor").closest(".editor-panel").classList.remove("shake"), 450);
      break;
    }
    if (outcome === "win") { won = true; break; }
  }

  if (won) {
    await delay(300);
    triggerWin(puzzle);
  }

  finishRun(btnRun);
}

function finishRun(btnRun) {
  State.isRunning    = false;
  btnRun.disabled    = false;
  btnRun.textContent = "▶  Run Code";
}

// ── Move Execution (client-side physics) ─────────────────────

/**
 * Apply a single move command against current state.
 * @returns {"ok"|"wall"|"hazard"|"coin"|"win"}
 */
function applyMove(cmd, puzzle) {
  const { row, col } = State.player;

  if (cmd === "collect_coin") {
    const idx = State.remainingCoins.findIndex(c => c.row === row && c.col === col);
    if (idx >= 0) {
      State.remainingCoins.splice(idx, 1);
      State.collectedCoins.push({ row, col });
      PuzzleStore.clearCoin(row, col);
      State.movesUsed++;
      updateStats(puzzle);
      consoleLog("info", `🪙 Coin collected! ${State.remainingCoins.length} remaining.`);
    } else {
      consoleLog("err", "⚠️ collect_coin(): No coin here!");
    }
    return "ok";
  }

  const deltas = {
    move_right: [0, 1], move_left: [0, -1],
    move_up:    [-1, 0], move_down: [1, 0],
  };
  if (!deltas[cmd]) return "ok";

  const [dr, dc] = deltas[cmd];
  const nr = row + dr;
  const nc = col + dc;
  const grid = puzzle.grid;

  // Out of bounds
  if (nr < 0 || nc < 0 || nr >= grid.length || nc >= grid[0].length) {
    consoleLog("err", `⛔ ${cmd}(): Hit the maze boundary!`);
    PuzzleStore.flashCell(row, col, "rgba(255,71,87,0.4)");
    return "wall";
  }

  const cellType = grid[nr][nc];

  // Wall
  if (cellType === CONFIG.CELL.WALL) {
    consoleLog("err", `⛔ ${cmd}(): That's a wall!`);
    PuzzleStore.flashCell(nr, nc, "rgba(255,71,87,0.35)");
    return "wall";
  }

  // Hazard
  if (cellType === CONFIG.CELL.HAZARD) {
    PuzzleStore.movePlayer(State.player, { row: nr, col: nc }, puzzle, State.collectedCoins);
    State.player = { row: nr, col: nc };
    consoleLog("err", "💀 Stepped on a hazard! Run stopped — hit Reset and try again.");
    return "hazard";
  }

  // Valid move
  const prev = { ...State.player };
  State.player = { row: nr, col: nc };
  State.movesUsed++;
  PuzzleStore.movePlayer(prev, State.player, puzzle, State.collectedCoins);
  PuzzleStore.flashCell(nr, nc, "rgba(79,195,247,0.25)");
  updateStats(puzzle);

  // Goal reached?
  if (cellType === CONFIG.CELL.GOAL) {
    if (puzzle.winCondition === "collect_all_coins" && State.remainingCoins.length > 0) {
      consoleLog("info",
        `⚠️ Reached the goal, but ${State.remainingCoins.length} coin(s) remain!`);
      return "ok";
    }
    return "win";
  }

  return "ok";
}

// ── Sensor State ─────────────────────────────────────────────

/**
 * Build the sensor object sent to the backend so it can
 * evaluate is_wall_ahead() / is_coin_ahead() etc.
 * (Checks the cell to the right by default — simple heuristic.)
 */
function buildSensorState(puzzle, pos) {
  function peekCell(dr, dc) {
    const nr = pos.row + dr;
    const nc = pos.col + dc;
    if (nr < 0 || nc < 0 ||
        nr >= puzzle.grid.length || nc >= puzzle.grid[0].length) return CONFIG.CELL.WALL;
    return puzzle.grid[nr][nc];
  }
  const ahead = peekCell(0, 1); // look right
  return {
    wall_ahead:   ahead === CONFIG.CELL.WALL,
    coin_ahead:   ahead === CONFIG.CELL.COIN,
    hazard_ahead: ahead === CONFIG.CELL.HAZARD,
  };
}

// ── Win ───────────────────────────────────────────────────────

function triggerWin(puzzle) {
  if (!State.completedLevels.includes(puzzle.id)) {
    State.completedLevels.push(puzzle.id);
  }

  // Save to backend (non-blocking)
  API.completeLevel(puzzle.id, State.movesUsed).catch(() => {});

  spawnConfetti();

  $("win-emoji").textContent   = "🎉";
  $("win-stars").textContent   = "⭐⭐⭐";
  $("win-title").textContent   = "Level Complete!";
  $("win-message").textContent = puzzle.successMessage;
  $("win-moves").textContent   = `Moves used: ${State.movesUsed}`;

  const nextIdx = State.currentLevelIdx + 1;
  $("btn-next-level").textContent =
    nextIdx < PuzzleStore.count() ? "Next Level →" : "🏆 All Done!";

  $("win-overlay").classList.add("active");
  updateNavButtons();
  updateHomePage();
}

function hideWinOverlay() {
  $("win-overlay").classList.remove("active");
}

// ── Reset ─────────────────────────────────────────────────────

function resetPuzzle() {
  loadPuzzle(PuzzleStore.getByIndex(State.currentLevelIdx));
}

// ── Hint ──────────────────────────────────────────────────────

function toggleHint() {
  const puzzle  = PuzzleStore.getByIndex(State.currentLevelIdx);
  const hintBox = $("hint-box");
  if (!State.hintShown) {
    hintBox.textContent = "💡 " + puzzle.hint;
    hintBox.classList.add("visible");
    $("btn-hint").textContent = "🙈 Hide Hint";
    State.hintShown = true;
  } else {
    hintBox.classList.remove("visible");
    $("btn-hint").textContent = "💡 Hint";
    State.hintShown = false;
  }
}

// ── Console ───────────────────────────────────────────────────

function clearConsole() { $("console-output").innerHTML = ""; }

function consoleLog(type, text) {
  const out  = $("console-output");
  const line = document.createElement("div");
  if (type === "err")  line.classList.add("console-line-err");
  if (type === "info") line.classList.add("console-line-info");
  if (type === "sys")  line.classList.add("console-line-sys");
  line.textContent = text;
  out.appendChild(line);
  out.scrollTop = out.scrollHeight;
}

// ── Stats ─────────────────────────────────────────────────────

function updateStats(puzzle) {
  const total     = puzzle ? puzzle.coins.length : 0;
  const collected = State.collectedCoins.length;
  $("stat-coins").textContent = `🪙 ${collected}/${total}`;
  $("stat-moves").textContent = `👣 ${State.movesUsed}`;
}

// ── Nav Buttons ───────────────────────────────────────────────

function updateNavButtons() {
  const container = $("nav-levels");
  container.innerHTML = "";
  for (let i = 0; i < PuzzleStore.count(); i++) {
    const puzzle    = PuzzleStore.getByIndex(i);
    const done      = State.completedLevels.includes(puzzle.id);
    const isCurrent = i === State.currentLevelIdx;
    const locked    = i > 0 && !State.completedLevels.includes(PuzzleStore.getByIndex(i - 1).id);

    const btn = document.createElement("button");
    btn.className   = "nav-level-btn";
    btn.textContent = `L${i + 1}`;
    btn.title       = puzzle.title;
    if (done)      btn.classList.add("completed");
    if (isCurrent) btn.classList.add("active");
    if (locked)    btn.classList.add("locked");

    btn.addEventListener("click", () => {
      if (!locked || done || i === 0) goToLesson(i);
    });
    container.appendChild(btn);
  }
}

// ── Home Page ─────────────────────────────────────────────────

function updateHomePage() {
  const container = $("level-badges");
  if (!container) return;
  container.innerHTML = "";
  for (let i = 0; i < PuzzleStore.count(); i++) {
    const puzzle = PuzzleStore.getByIndex(i);
    const done   = State.completedLevels.includes(puzzle.id);
    const badge  = document.createElement("div");
    badge.className = "level-badge" + (done ? " completed" : "");
    badge.innerHTML = `${done ? "✅" : puzzle.emoji} <span>Level ${i + 1}: ${puzzle.title}</span>`;
    badge.addEventListener("click", () => goToLesson(i));
    container.appendChild(badge);
  }
}

// ── Confetti ──────────────────────────────────────────────────

function spawnConfetti() {
  const colours = ["#39ff14","#ffd700","#ff4757","#4fc3f7","#b39ddb","#ff9f43"];
  for (let i = 0; i < 60; i++) {
    setTimeout(() => {
      const p    = document.createElement("div");
      p.className = "confetti-particle";
      p.style.cssText = `
        left: ${Math.random() * 100}vw;
        top: -20px;
        background: ${colours[Math.floor(Math.random() * colours.length)]};
        width:  ${6 + Math.random() * 8}px;
        height: ${6 + Math.random() * 8}px;
        animation-duration: ${1 + Math.random()}s;
        animation-delay: ${Math.random() * 0.4}s;
      `;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 2500);
    }, i * 18);
  }
}

// ── Utilities ─────────────────────────────────────────────────

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// ── Init ──────────────────────────────────────────────────────

async function init() {
  // Load puzzles from backend API
  try {
    await PuzzleStore.load();
  } catch (err) {
    // Fallback: show error on home page
    const status = $("home-status");
    if (status) {
      status.textContent = "⚠️ Could not connect to backend. Is the Flask server running?";
      status.style.display = "block";
      status.style.color   = "var(--red)";
    }
    console.error("Failed to load puzzles:", err);
    showPage("home");
    return;
  }

  // Load saved progress
  try {
    const progress = await API.getProgress();
    State.completedLevels = progress.completed_levels || [];
  } catch (_) {
    // Progress unavailable — start fresh
    State.completedLevels = [];
  }

  // Wire events
  $("btn-start").addEventListener("click",      () => goToLesson(0));
  $("topbar-logo").addEventListener("click",    () => showPage("home"));
  $("btn-go-puzzle").addEventListener("click",  goToPuzzle);
  $("btn-back-home").addEventListener("click",  () => showPage("home"));
  $("btn-run").addEventListener("click",        runCode);
  $("btn-reset").addEventListener("click",      resetPuzzle);
  $("btn-hint").addEventListener("click",       toggleHint);
  $("btn-go-lesson").addEventListener("click",  () => goToLesson(State.currentLevelIdx));
  $("btn-next-level").addEventListener("click", goToNextLevel);
  $("btn-replay").addEventListener("click",     () => { hideWinOverlay(); resetPuzzle(); });

  // Tab → 4 spaces in editor; Ctrl+Enter → run
  $("code-editor").addEventListener("keydown", e => {
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.target, s = ta.selectionStart, en = ta.selectionEnd;
      ta.value = ta.value.substring(0, s) + "    " + ta.value.substring(en);
      ta.selectionStart = ta.selectionEnd = s + 4;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runCode();
    }
  });

  updateHomePage();
  updateNavButtons();
  showPage("home");
}

document.addEventListener("DOMContentLoaded", init);
