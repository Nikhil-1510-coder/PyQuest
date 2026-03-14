/**
 * js/puzzles.js
 * ─────────────────────────────────────────────────
 * Puzzle store — loads puzzles from the API and
 * exposes helpers for maze rendering.
 */

const PuzzleStore = (() => {

  let _puzzles = [];   // Cached puzzle array from backend

  // ── Load ───────────────────────────────────────────────

  /** Fetch all puzzles and cache them. */
  async function load() {
    _puzzles = await API.getPuzzles();
    return _puzzles;
  }

  /** Get a puzzle by zero-based index. */
  function getByIndex(idx) {
    return _puzzles[idx] || null;
  }

  /** Get total number of puzzles. */
  function count() {
    return _puzzles.length;
  }

  // ── Maze Rendering ─────────────────────────────────────

  /**
   * Render a puzzle's grid into the #maze-grid element.
   * @param {Object} puzzle       - Puzzle definition object
   * @param {Object} playerPos    - { row, col }
   * @param {Array}  collectedCoins - [{row,col}] already collected
   */
  function renderGrid(puzzle, playerPos, collectedCoins = []) {
    const grid = document.getElementById("maze-grid");
    grid.innerHTML = "";

    const rows = puzzle.grid.length;
    const cols = puzzle.grid[0].length;

    grid.style.gridTemplateColumns = `repeat(${cols}, var(--cell-size))`;
    grid.style.gridTemplateRows    = `repeat(${rows}, var(--cell-size))`;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = document.createElement("div");
        cell.id        = `cell-${r}-${c}`;
        cell.className = "cell " + _cellClass(puzzle.grid[r][c]);

        // Player
        if (r === playerPos.row && c === playerPos.col) {
          cell.className = "cell cell-player";
          const span = document.createElement("span");
          span.className   = "player-emoji";
          span.textContent = CONFIG.EMOJI.PLAYER;
          cell.appendChild(span);
        }
        // Goal
        else if (puzzle.grid[r][c] === CONFIG.CELL.GOAL) {
          cell.textContent = CONFIG.EMOJI.GOAL;
        }
        // Coin (only if not yet collected)
        else if (puzzle.grid[r][c] === CONFIG.CELL.COIN) {
          const already = collectedCoins.some(cc => cc.row === r && cc.col === c);
          if (!already) cell.textContent = CONFIG.EMOJI.COIN;
        }
        // Hazard
        else if (puzzle.grid[r][c] === CONFIG.CELL.HAZARD) {
          cell.textContent = CONFIG.EMOJI.HAZARD;
        }

        grid.appendChild(cell);
      }
    }
  }

  /** Update only the player's position without full re-render. */
  function movePlayer(prevPos, nextPos, puzzle, collectedCoins) {
    // Clear old player cell
    const oldCell = document.getElementById(`cell-${prevPos.row}-${prevPos.col}`);
    if (oldCell) {
      oldCell.classList.remove("cell-player");
      oldCell.innerHTML = _originalContent(puzzle, prevPos.row, prevPos.col, collectedCoins);
      oldCell.className = "cell " + _cellClass(puzzle.grid[prevPos.row][prevPos.col]);
    }

    // Set new player cell
    const newCell = document.getElementById(`cell-${nextPos.row}-${nextPos.col}`);
    if (newCell) {
      newCell.className = "cell cell-player";
      newCell.innerHTML = "";
      const span = document.createElement("span");
      span.className   = "player-emoji player-move-anim";
      span.textContent = CONFIG.EMOJI.PLAYER;
      newCell.appendChild(span);
      setTimeout(() => span.classList.remove("player-move-anim"), 300);
    }
  }

  /** Remove the coin emoji from a cell after collecting. */
  function clearCoin(row, col) {
    const cell = document.getElementById(`cell-${row}-${col}`);
    if (cell && !cell.classList.contains("cell-player")) {
      cell.textContent = "";
    }
  }

  /** Flash a cell colour briefly for feedback. */
  function flashCell(row, col, colour) {
    const cell = document.getElementById(`cell-${row}-${col}`);
    if (!cell) return;
    const prev = cell.style.background;
    cell.style.transition  = "background 0.1s";
    cell.style.background  = colour;
    setTimeout(() => { cell.style.background = prev; }, 220);
  }

  // ── Private Helpers ────────────────────────────────────

  function _cellClass(type) {
    switch (type) {
      case CONFIG.CELL.WALL:   return "cell-wall";
      case CONFIG.CELL.GOAL:   return "cell-goal";
      case CONFIG.CELL.COIN:   return "cell-coin";
      case CONFIG.CELL.HAZARD: return "cell-hazard";
      default:                 return "cell-empty";
    }
  }

  function _originalContent(puzzle, r, c, collectedCoins) {
    const type = puzzle.grid[r][c];
    if (type === CONFIG.CELL.GOAL)   return CONFIG.EMOJI.GOAL;
    if (type === CONFIG.CELL.HAZARD) return CONFIG.EMOJI.HAZARD;
    if (type === CONFIG.CELL.COIN) {
      const collected = collectedCoins.some(cc => cc.row === r && cc.col === c);
      return collected ? "" : CONFIG.EMOJI.COIN;
    }
    return "";
  }

  return { load, getByIndex, count, renderGrid, movePlayer, clearCoin, flashCell };

})();
