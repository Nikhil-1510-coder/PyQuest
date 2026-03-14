/**
 * js/api.js
 * ─────────────────────────────────────────────────
 * All communication with the Flask backend.
 * Every function returns a Promise.
 */

const API = (() => {

  /**
   * Generic fetch wrapper.
   * @param {string} path  - e.g. "/puzzles"
   * @param {Object} [opts] - fetch options override
   */
  async function request(path, opts = {}) {
    const url = CONFIG.API_BASE + path;
    const defaults = {
      headers: { "Content-Type": "application/json" },
    };
    const response = await fetch(url, { ...defaults, ...opts });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.message || `HTTP ${response.status}`);
    }
    return response.json();
  }

  // ── Puzzles ─────────────────────────────────────────────

  /** Fetch all puzzles from the backend. */
  async function getPuzzles() {
    const data = await request("/puzzles");
    return data.puzzles;
  }

  /** Fetch a single puzzle by numeric ID. */
  async function getPuzzle(id) {
    const data = await request(`/puzzles/${id}`);
    return data.puzzle;
  }

  // ── Code Execution ───────────────────────────────────────

  /**
   * Send player code to the backend for safe execution.
   * @param {string} code         - The player's Python code
   * @param {Object} playerState  - Current sensor state {wall_ahead, coin_ahead, hazard_ahead}
   * @returns {Promise<{status, moves, output, message}>}
   */
  async function runCode(code, playerState = {}) {
    return request("/run", {
      method: "POST",
      body: JSON.stringify({ code, player_state: playerState }),
    });
  }

  // ── Progress ─────────────────────────────────────────────

  /** Load saved player progress. */
  async function getProgress() {
    const data = await request("/progress");
    return data.progress;
  }

  /**
   * Mark a level as completed.
   * @param {number} levelId
   * @param {number} movesUsed
   */
  async function completeLevel(levelId, movesUsed) {
    return request("/progress", {
      method: "POST",
      body: JSON.stringify({ level_id: levelId, moves_used: movesUsed }),
    });
  }

  /** Reset all progress. */
  async function resetProgress() {
    return request("/progress/reset", { method: "POST" });
  }

  return { getPuzzles, getPuzzle, runCode, getProgress, completeLevel, resetProgress };

})();
