/**
 * js/config.js
 * ─────────────────────────────────────────────────
 * Central configuration for PyQuest.
 * Change API_BASE to point at your Flask server.
 */

const CONFIG = {
  // Backend URL — change port if you run Flask elsewhere
  API_BASE: "http://localhost:5000/api",

  // Animation delay between move commands (ms)
  MOVE_DELAY_MS: 380,

  // Max code length sent to backend (characters)
  MAX_CODE_LENGTH: 4000,

  // Cell type constants (must match puzzles.json grid values)
  CELL: {
    EMPTY:  0,
    WALL:   1,
    GOAL:   2,
    COIN:   3,
    HAZARD: 4,
  },

  // Emoji used for each element
  EMOJI: {
    PLAYER: "🐍",
    GOAL:   "🏁",
    COIN:   "🪙",
    HAZARD: "💀",
  },
};
