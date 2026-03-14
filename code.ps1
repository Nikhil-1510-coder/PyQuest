# ============================================================
# code.ps1 — PyQuest Full-Stack Launch Script
# ============================================================
# Starts the Flask backend and opens the site in the browser.
#
# Usage:
#   Right-click → Run with PowerShell
#   OR in PowerShell:  .\code.ps1
# ============================================================

$ProjectName = "PyQuest"
$BackendDir  = Join-Path $PSScriptRoot "backend"
$Port        = 5000
$URL         = "http://localhost:$Port"

# ── Colour helpers ────────────────────────────────────────────
function Info($m)    { Write-Host "  [*] $m" -ForegroundColor Cyan    }
function Ok($m)      { Write-Host "  [✓] $m" -ForegroundColor Green   }
function Warn($m)    { Write-Host "  [!] $m" -ForegroundColor Yellow  }
function Fail($m)    { Write-Host "  [✗] $m" -ForegroundColor Red     }

# ── Banner ────────────────────────────────────────────────────
Write-Host ""
Write-Host "  ██████╗ ██╗   ██╗ ██████╗ ██╗   ██╗███████╗███████╗████████╗" -ForegroundColor Green
Write-Host "  ██╔══██╗╚██╗ ██╔╝██╔═══██╗██║   ██║██╔════╝██╔════╝╚══██╔══╝" -ForegroundColor Green
Write-Host "  ██████╔╝ ╚████╔╝ ██║   ██║██║   ██║█████╗  ███████╗   ██║   " -ForegroundColor Green
Write-Host "  ██╔═══╝   ╚██╔╝  ██║▄▄ ██║██║   ██║██╔══╝  ╚════██║   ██║   " -ForegroundColor Green
Write-Host "  ██║        ██║   ╚██████╔╝╚██████╔╝███████╗███████║   ██║   " -ForegroundColor Green
Write-Host "  ╚═╝        ╚═╝    ╚══▀▀═╝  ╚═════╝ ╚══════╝╚══════╝   ╚═╝   " -ForegroundColor Green
Write-Host ""
Write-Host "  Learn Python Through Maze Puzzles 🐍" -ForegroundColor Yellow
Write-Host "  ─────────────────────────────────────────────────────────────" -ForegroundColor DarkGray
Write-Host ""

# ── 1. Check Python ───────────────────────────────────────────
Info "Checking for Python..."

$PythonCmd = $null
foreach ($cmd in @("python", "python3")) {
    try {
        $v = & $cmd --version 2>&1
        if ($v -match "Python (\d+\.\d+)") { $PythonCmd = $cmd; Ok "Found: $v"; break }
    } catch {}
}

if (-not $PythonCmd) {
    Fail "Python not found. Install from https://www.python.org/downloads/"
    Warn "Make sure 'Add Python to PATH' is checked during installation."
    Write-Host ""
    Read-Host "Press Enter to open the download page"
    Start-Process "https://www.python.org/downloads/"
    exit 1
}

# ── 2. Check pip & install Flask ─────────────────────────────
Info "Checking Flask installation..."

$flaskCheck = & $PythonCmd -c "import flask; print(flask.__version__)" 2>&1
if ($LASTEXITCODE -ne 0 -or $flaskCheck -notmatch "\d+\.\d+") {
    Warn "Flask not found. Installing dependencies..."
    & $PythonCmd -m pip install -r (Join-Path $BackendDir "requirements.txt") --quiet
    if ($LASTEXITCODE -ne 0) {
        Fail "Failed to install Flask. Run manually:"
        Write-Host "    pip install flask flask-cors" -ForegroundColor DarkGray
        exit 1
    }
    Ok "Flask installed successfully."
} else {
    Ok "Flask $flaskCheck is ready."
}

# ── 3. Check backend files ───────────────────────────────────
Info "Checking project files..."
$required = @(
    (Join-Path $BackendDir "server.py"),
    (Join-Path $BackendDir "data\puzzles.json"),
    (Join-Path $PSScriptRoot "frontend\index.html")
)
$missing = $required | Where-Object { -not (Test-Path $_) }
if ($missing) {
    Fail "Missing files:"
    $missing | ForEach-Object { Write-Host "    ✗ $_" -ForegroundColor Red }
    exit 1
}
Ok "All project files found."

# ── 4. Start Flask server ────────────────────────────────────
Info "Starting Flask backend on port $Port..."

$serverJob = Start-Job -ScriptBlock {
    param($python, $dir)
    Set-Location $dir
    & $python "server.py" 2>&1
} -ArgumentList $PythonCmd, $BackendDir

Start-Sleep -Milliseconds 2000

if ($serverJob.State -eq "Failed") {
    Fail "Backend failed to start."
    Receive-Job $serverJob
    exit 1
}
Ok "Backend running at $URL"

# ── 5. Open browser ──────────────────────────────────────────
Info "Opening PyQuest in your browser..."
Start-Sleep -Milliseconds 800
Start-Process $URL
Ok "Browser opened!"

# ── 6. Status ────────────────────────────────────────────────
Write-Host ""
Write-Host "  ══════════════════════════════════════════" -ForegroundColor DarkGray
Write-Host "  🐍  PyQuest is running!" -ForegroundColor Green
Write-Host "  🌐  $URL" -ForegroundColor Cyan
Write-Host "  ══════════════════════════════════════════" -ForegroundColor DarkGray
Write-Host "  Press Ctrl+C to stop the server." -ForegroundColor Yellow
Write-Host ""

# ── 7. Keep alive + stream logs ──────────────────────────────
try {
    while ($true) {
        $out = Receive-Job $serverJob -ErrorAction SilentlyContinue
        if ($out) { Write-Host $out -ForegroundColor DarkGray }
        Start-Sleep -Seconds 1
    }
} finally {
    Write-Host ""
    Info "Stopping server..."
    Stop-Job   $serverJob -ErrorAction SilentlyContinue
    Remove-Job $serverJob -ErrorAction SilentlyContinue
    Ok "Server stopped. Goodbye! 👋"
}
