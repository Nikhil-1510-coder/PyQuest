# 🐍 PyQuest — Learn Python Through Maze Puzzles

> A browser-based Python learning platform where you write real Python code
> to control a snake navigating through mazes.

---

## 📁 Project Structure

```
PyQuest/
│
├── code.ps1                    ← Windows launch script (run this!)
├── README.md
│
├── frontend/                   ← Static web files served by Flask
│   ├── index.html              ← Single-page app shell
│   ├── css/
│   │   └── style.css           ← All styling (dark theme, animations)
│   └── js/
│       ├── config.js           ← Centralised settings & constants
│       ├── api.js              ← All backend API calls
│       ├── puzzles.js          ← Puzzle store + maze renderer
│       └── engine.js           ← Game engine (routing, run loop, UI)
│
└── backend/
    ├── server.py               ← Flask REST API + safe code runner
    ├── requirements.txt        ← Python dependencies
    └── data/
        ├── puzzles.json        ← All 5 level definitions (edit to add levels!)
        └── progress.json       ← Player progress (auto-created on first run)
```

---

## 🚀 Quick Start

### Option A — PowerShell (Recommended)

```powershell
# Navigate to the project folder, then:
.\code.ps1
```

The script will:
1. Check Python is installed
2. Install Flask automatically if needed
3. Start the backend on `http://localhost:5000`
4. Open the site in your browser

### Option B — Manual

```bash
# Install dependencies
pip install flask flask-cors

# Start the backend
cd backend
python server.py

# Open in browser
# http://localhost:5000
```

---

## 🔌 API Endpoints

| Method | Endpoint             | Description                     |
|--------|---------------------|---------------------------------|
| GET    | `/api/puzzles`       | List all puzzles                |
| GET    | `/api/puzzles/<id>`  | Get a single puzzle             |
| POST   | `/api/run`           | Execute player's Python code    |
| GET    | `/api/progress`      | Load saved progress             |
| POST   | `/api/progress`      | Save completed level            |
| POST   | `/api/progress/reset`| Reset all progress              |

### POST `/api/run` — Body
```json
{
  "code": "move_right()\nprint('hello')",
  "player_state": {
    "wall_ahead":   false,
    "coin_ahead":   true,
    "hazard_ahead": false
  }
}
```

### Response
```json
{
  "status": "ok",
  "moves":  ["move_right"],
  "output": "hello\n"
}
```

---

## 🧩 Adding New Puzzles

Edit `backend/data/puzzles.json` and add a new object to the array:

```json
{
  "id": 6,
  "title": "My New Puzzle",
  "subtitle": "Level 6 · Strings",
  "emoji": "🔤",
  "lessonConcept": "Strings",
  "lessonHTML": "<h3>Lesson</h3><p>Explanation here.</p>",
  "starterCode": "# Starter code\nmove_right()\n",
  "hint": "Try moving right 3 times.",
  "grid": [
    [1,1,1,1,1],
    [1,0,0,2,1],
    [1,1,1,1,1]
  ],
  "playerStart": { "row": 1, "col": 1 },
  "goalPos":     { "row": 1, "col": 3 },
  "coins":        [],
  "hazards":      [],
  "allowedCommands": ["move_right","move_left","print"],
  "winCondition": "reach_goal",
  "successMessage": "Level 6 done! 🎉"
}
```

**Grid cell values:**
- `0` = Empty floor
- `1` = Wall
- `2` = Goal (🏁)
- `3` = Coin (🪙)
- `4` = Hazard (💀)

---

## ⚙️ Configuration

### Change server port
In `backend/server.py`, change the last line:
```python
app.run(debug=True, port=5000)  # ← change 5000
```
Then update `frontend/js/config.js`:
```javascript
API_BASE: "http://localhost:5000/api",  // ← match the port
```

### Change animation speed
In `frontend/js/config.js`:
```javascript
MOVE_DELAY_MS: 380,  // milliseconds between move commands
```

### Change cell size (maze scale)
In `frontend/css/style.css`:
```css
:root {
  --cell-size: 52px;  /* try 40px for smaller screens */
}
```

---

## 🛠 Tech Stack

| Layer     | Technology                          |
|-----------|-------------------------------------|
| Backend   | Python 3 + Flask                    |
| Frontend  | HTML5 + CSS3 + Vanilla JavaScript   |
| Data      | JSON files (no database needed)     |
| Fonts     | Press Start 2P, Fira Code, Nunito   |
| Execution | Python `exec()` in a safe sandbox   |

---

## 🔒 Code Safety

Player code runs server-side in a restricted `exec()` sandbox:
- Only `print`, `range`, `len`, `str`, `int` builtins are available
- File system access is blocked
- Network access is blocked
- Code is capped at 4,000 characters

---

## 🐛 Troubleshooting

| Problem | Fix |
|---------|-----|
| "Could not connect to backend" | Start Flask: `python backend/server.py` |
| Port 5000 in use | Change port in `server.py` and `config.js` |
| Flask not found | Run `pip install flask flask-cors` |
| Maze doesn't load | Check browser console (F12) for errors |
| Progress not saving | Check `backend/data/` folder has write permissions |

---

## 📜 License

MIT — free to use, modify, and distribute for educational purposes.
