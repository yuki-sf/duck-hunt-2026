// ─── State ────────────────────────────────────────────────────────────────────
let ws = null;
let roomCode = '';
let currentAngles = { alpha: 0, beta: 0, gamma: 0 };
let baseAlpha = null;
let baseBeta = null;
let lastSendTime = 0;
let reconnectAttempts = 0;
let reconnectTimeout = null;
let gyroActive = false;
let gyroEventCount = 0;

// ─── Screen Management ───────────────────────────────────────────────────────
function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => {
        s.classList.remove('active');
    });
    // Small delay so the CSS opacity transition fires
    requestAnimationFrame(() => {
        document.getElementById(id).classList.add('active');
    });
}

// ─── Connect (from login screen) ─────────────────────────────────────────────
function connect() {
    roomCode = document.getElementById('room-code-input').value;
    if (roomCode.length !== 4) {
        // Shake / red-flash the input
        const input = document.getElementById('room-code-input');
        input.style.borderColor = '#ff2244';
        input.style.boxShadow = '0 0 20px rgba(255,34,68,0.25)';
        setTimeout(() => {
            input.style.borderColor = '';
            input.style.boxShadow = '';
        }, 1000);
        return;
    }
    showScreen('setup-screen');
}

// ─── Sync Gyro & Open WebSocket ──────────────────────────────────────────────
function syncGyro() {
    // Connect via same origin — Vite proxies /room/* to the WS relay server.
    // This keeps everything over HTTPS (required for mobile gyroscope API).
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/room/${roomCode}`;

    // Disable the activate button while connecting
    const activateBtn = document.getElementById('activate-btn');
    if (activateBtn) {
        activateBtn.textContent = 'CONNECTING…';
        activateBtn.style.opacity = '0.6';
        activateBtn.style.pointerEvents = 'none';
    }

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('[Controller] WebSocket connected');
        reconnectAttempts = 0;
        updateConnectionStatus(true);
        ws.send(JSON.stringify({ action: 'PAIR_REQUEST' }));
        requestGyroPermission();
    };

    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            handleGameMessage(data);
        } catch (err) {
            console.error('[Controller] Bad message:', err);
        }
    };

    ws.onerror = (e) => {
        console.error('[Controller] WS error:', e);
    };

    ws.onclose = () => {
        console.log('[Controller] WS disconnected');
        updateConnectionStatus(false);
        attemptReconnect();
    };
}

// ─── Reconnection with Exponential Back-off ──────────────────────────────────
function attemptReconnect() {
    if (reconnectTimeout) clearTimeout(reconnectTimeout);
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 10000);
    reconnectAttempts++;
    console.log(`[Controller] Reconnecting in ${delay}ms (attempt ${reconnectAttempts})`);
    reconnectTimeout = setTimeout(() => {
        if (!ws || ws.readyState === WebSocket.CLOSED) {
            syncGyro();
        }
    }, delay);
}

// ─── Gyroscope Permission (iOS 13+) ──────────────────────────────────────────
function requestGyroPermission() {
    if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
        DeviceOrientationEvent.requestPermission()
            .then(state => {
                if (state === 'granted') {
                    activateGyro();
                } else {
                    console.error('[Controller] Gyro permission denied');
                }
            })
            .catch(err => {
                console.error('[Controller] Gyro permission error:', err);
            });
    } else {
        // Android and non-Safari browsers — permission not required
        activateGyro();
    }
}

// ─── Activate Gyroscope Listener ─────────────────────────────────────────────
function activateGyro() {
    if (gyroActive) return;
    gyroActive = true;

    window.addEventListener('deviceorientation', (event) => {
        if (event.alpha === null) return;

        gyroEventCount++;
        currentAngles.alpha = event.alpha;
        currentAngles.beta = event.beta;
        currentAngles.gamma = event.gamma;

        // Log first few events for debugging
        if (gyroEventCount <= 3) {
            console.log(`[Gyro] Event #${gyroEventCount}: alpha=${event.alpha.toFixed(1)} beta=${event.beta.toFixed(1)} gamma=${event.gamma.toFixed(1)}`);
        }

        // Update the gyro status indicator
        updateGyroStatus(true);

        // Update the mini gyro-radar visualisation
        updateGyroRadar();

        // Throttle outgoing MOVE messages to ~30 fps (33 ms)
        // Lower rate reduces WebSocket congestion and GC pressure
        const now = Date.now();
        if (now - lastSendTime > 33) {
            // Skip if WebSocket is backed up (prevents message queue buildup)
            if (ws && ws.bufferedAmount < 1024) {
                sendToGame({
                    action: 'MOVE',
                    alpha: event.alpha,
                    beta: event.beta,
                    gamma: event.gamma,
                    ts: now,
                });
            }
            lastSendTime = now;
        }
    });

    // After 3 seconds, check if gyro events actually fired
    setTimeout(() => {
        if (gyroEventCount === 0) {
            console.warn('[Controller] No gyro events received after 3s. Possible causes: HTTP (need HTTPS), or device has no gyroscope.');
            updateGyroStatus(false);
        }
    }, 3000);
}

// ─── Gyro Status Indicator ──────────────────────────────────────────────────
function updateGyroStatus(active) {
    const radar = document.getElementById('gyro-radar');
    if (!radar) return;
    if (active) {
        radar.style.borderColor = 'rgba(0,255,136,0.4)';
        radar.style.boxShadow = '0 0 8px rgba(0,255,136,0.2)';
    } else {
        radar.style.borderColor = 'rgba(255,34,68,0.4)';
        radar.style.boxShadow = '0 0 8px rgba(255,34,68,0.2)';
        // Show warning text
        const warning = document.createElement('div');
        warning.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:rgba(255,34,68,0.15);border:1px solid rgba(255,34,68,0.3);color:#ff6688;padding:10px 18px;border-radius:12px;font-size:0.7rem;text-align:center;z-index:200;max-width:90%;';
        warning.textContent = 'Gyroscope not detected. Make sure you access this page over HTTPS and your device has a gyroscope.';
        document.body.appendChild(warning);
    }
}

// ─── Handle Messages from the Game Screen ────────────────────────────────────
function handleGameMessage(data) {
    switch (data.action) {
        case 'PAIR_ACK':
            showScreen('game-screen');
            updateConnectionStatus(true);
            // Send initial calibration so the game knows "center"
            calibrate();
            break;

        case 'GAME_STATE':
            updateStats(data);
            break;

        case 'HIT':
            // Double-pulse haptic for a satisfying hit feel
            if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
            // Flash the fire button green
            triggerHitFlash();
            break;

        case 'GAME_OVER':
            // Long rumble pattern for game over
            if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
            showGameOver(data);
            break;

        case 'STATE_CHANGE':
            handleStateChange(data);
            break;

        case 'INITIALS_UPDATE':
            updateMobileInitials(data);
            break;
    }
}

// ─── Hit Flash Effect ────────────────────────────────────────────────────────
function triggerHitFlash() {
    const btn = document.getElementById('fire-btn');
    btn.classList.remove('hit-flash');
    // Force reflow so the animation restarts
    void btn.offsetWidth;
    btn.classList.add('hit-flash');
    setTimeout(() => btn.classList.remove('hit-flash'), 300);
}

// ─── Update Stats Display ────────────────────────────────────────────────────
function updateStats(data) {
    // Score
    const scoreEl = document.getElementById('stat-score');
    if (scoreEl) scoreEl.textContent = data.score ?? 0;

    // Ammo shells
    const ammoBar = document.getElementById('ammo-bar');
    const maxAmmo = data.maxAmmo || 3;
    const currentAmmo = data.ammo !== undefined ? data.ammo : maxAmmo;
    const shells = ammoBar.querySelectorAll('.ammo-shell');

    if (shells.length !== maxAmmo) {
        // Rebuild if shell count changed
        ammoBar.innerHTML = '';
        for (let i = 0; i < maxAmmo; i++) {
            const shell = document.createElement('div');
            shell.className = `ammo-shell ${i < currentAmmo ? 'loaded' : 'spent'}`;
            ammoBar.appendChild(shell);
        }
    } else {
        shells.forEach((shell, i) => {
            shell.className = `ammo-shell ${i < currentAmmo ? 'loaded' : 'spent'}`;
        });
    }

    // Combo
    const comboEl = document.getElementById('combo-display');
    if (data.combo > 1) {
        comboEl.textContent = `x${data.combo}`;
        comboEl.classList.add('active');
    } else {
        comboEl.classList.remove('active');
    }

    // Wave / Timer / Lives display
    const waveEl = document.getElementById('stat-wave');
    if (waveEl) {
        if (data.mode === 'TIME') {
            waveEl.textContent = data.timeRemaining !== undefined ? `${data.timeRemaining}s` : '--';
            waveEl.style.color = data.timeRemaining <= 10 ? '#ff2244' : '';
        } else if (data.mode === 'SURVIVAL') {
            const hearts = String.fromCharCode(9829).repeat(Math.max(0, 3 - (data.misses || 0))) + String.fromCharCode(9825).repeat(data.misses || 0);
            waveEl.textContent = hearts;
            waveEl.style.color = '#ff2244';
        } else {
            waveEl.textContent = data.wave ? `${data.wave}/10` : '--';
            waveEl.style.color = '';
        }
    }
}

// ─── Gyro Radar Dot ──────────────────────────────────────────────────────────
function updateGyroRadar() {
    if (baseAlpha === null) return;
    const dot = document.getElementById('gyro-dot');
    if (!dot) return;

    let dAlpha = currentAngles.alpha - baseAlpha;
    if (dAlpha > 180) dAlpha -= 360;
    if (dAlpha < -180) dAlpha += 360;
    let dBeta = currentAngles.beta - baseBeta;

    // Map deltas to radar bounds (±24 px from center)
    const rx = Math.max(-24, Math.min(24, -dAlpha * 1.5));
    const ry = Math.max(-24, Math.min(24, -dBeta * 1.5));

    dot.style.left = `calc(50% + ${rx}px)`;
    dot.style.top = `calc(50% + ${ry}px)`;
}

// ─── Connection Status UI ────────────────────────────────────────────────────
function updateConnectionStatus(connected) {
    const pills = document.querySelectorAll('.status-pill');
    pills.forEach(pill => {
        if (connected) {
            pill.classList.remove('disconnected');
            pill.classList.add('connected');
            const label = pill.querySelector('span:last-child');
            if (label) {
                // Keep original label text per screen
                if (pill.id === 'status-pill-login') label.textContent = 'CONNECTED';
                else if (pill.id === 'status-pill-setup') label.innerHTML = 'CONNECTED';
                else if (pill.id === 'status-pill-game') label.textContent = 'LIVE';
            }
        } else {
            pill.classList.remove('connected');
            pill.classList.add('disconnected');
            const label = pill.querySelector('span:last-child');
            if (label) {
                if (pill.id === 'status-pill-game') label.textContent = 'RECONNECTING';
                else label.textContent = 'DISCONNECTED';
            }
        }
    });
}

// ─── Calibrate ───────────────────────────────────────────────────────────────
function calibrate() {
    baseAlpha = currentAngles.alpha;
    baseBeta = currentAngles.beta;
    sendToGame({
        action: 'CALIBRATE',
        alpha: currentAngles.alpha,
        beta: currentAngles.beta,
    });

    // Visual feedback on recenter
    const radarDot = document.getElementById('gyro-dot');
    if (radarDot) {
        radarDot.style.left = '50%';
        radarDot.style.top = '50%';
    }
}

// ─── Send Message to Game ────────────────────────────────────────────────────
function sendToGame(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}

// ─── Game Over Overlay ───────────────────────────────────────────────────────
function showGameOver(data) {
    // Delegate to handleStateChange for consistency
    handleStateChange({
        gameState: 'GAME_OVER',
        score: data.score,
        rank: data.rank,
        rankLabel: data.rankLabel || '',
        message: data.message || '',
        isHighScore: true,
    });
}

function dismissGameOver() {
    document.getElementById('game-over-overlay').classList.remove('active');
}

// ─── Handle Game State Changes ──────────────────────────────────────────────
function handleStateChange(data) {
    const modeOverlay = document.getElementById('mode-select-overlay');
    const gameOverOverlay = document.getElementById('game-over-overlay');
    const roundToast = document.getElementById('round-clear-toast');

    // Hide overlays first
    if (modeOverlay) modeOverlay.classList.remove('active');
    if (gameOverOverlay) gameOverOverlay.classList.remove('active');
    if (roundToast) roundToast.classList.remove('active');

    switch (data.gameState) {
        case 'MODE_SELECT':
            if (modeOverlay) modeOverlay.classList.add('active');
            break;

        case 'PLAYING':
            updateModeDisplay(data.mode);
            break;

        case 'ROUND_CLEAR':
            if (roundToast) {
                document.getElementById('toast-title').textContent = `WAVE ${data.wave} CLEAR`;
                const sub = data.passed
                    ? `${data.ducksHit}/${data.ducksTotal} hits`
                    : `${data.ducksHit}/${data.ducksTotal} - NOT ENOUGH`;
                document.getElementById('toast-sub').textContent = sub;
                roundToast.classList.add('active');
                if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
                setTimeout(() => {
                    roundToast.classList.remove('active');
                }, 2500);
            }
            break;

        case 'GAME_OVER':
            if (gameOverOverlay) {
                const rankLetterEl = document.getElementById('go-rank-letter');
                const rankLabelEl = document.getElementById('go-rank-label');
                if (rankLetterEl) rankLetterEl.textContent = data.rank || 'D';
                if (rankLabelEl) rankLabelEl.textContent = data.rankLabel || '';
                document.getElementById('go-score').textContent = data.score || 0;
                document.getElementById('go-message').textContent = data.message || '';
                // Color the rank letter
                const rankColors = { S: '#FFD700', A: '#C0C0C0', B: '#CD7F32', C: '#4ECDC4', D: '#666' };
                if (rankLetterEl) {
                    rankLetterEl.style.color = rankColors[data.rank] || '#666';
                    rankLetterEl.style.textShadow = `0 0 30px ${rankColors[data.rank] || '#666'}44`;
                }
                // Show initials entry if high score
                const initialsSection = document.getElementById('mobile-initials');
                if (initialsSection) {
                    initialsSection.style.display = data.isHighScore ? 'block' : 'none';
                }
                gameOverOverlay.classList.add('active');
            }
            break;
    }
}

function updateModeDisplay(mode) {
    const waveLabel = document.getElementById('stat-wave-label');
    if (!waveLabel) return;
    switch (mode) {
        case 'TIME': waveLabel.textContent = 'TIME'; break;
        case 'SURVIVAL': waveLabel.textContent = 'LIVES'; break;
        default: waveLabel.textContent = 'WAVE'; break;
    }
}

function updateMobileInitials(data) {
    const display = document.getElementById('mobile-initials-display');
    if (display) {
        display.textContent = data.display || '___';
    }
    if (data.done) {
        const section = document.getElementById('mobile-initials');
        if (section) section.style.display = 'none';
    }
}

// ─── Mobile Menu Actions ────────────────────────────────────────────────────
function selectMode(mode) {
    sendToGame({ action: 'SELECT_MODE', mode });
    if (navigator.vibrate) navigator.vibrate(30);
}

function playAgain() {
    sendToGame({ action: 'PLAY_AGAIN' });
    if (navigator.vibrate) navigator.vibrate(30);
    const overlay = document.getElementById('game-over-overlay');
    if (overlay) overlay.classList.remove('active');
}

function initialPrev() {
    sendToGame({ action: 'INITIAL_PREV' });
    if (navigator.vibrate) navigator.vibrate(20);
}

function initialNext() {
    sendToGame({ action: 'INITIAL_NEXT' });
    if (navigator.vibrate) navigator.vibrate(20);
}

function initialConfirm() {
    sendToGame({ action: 'INITIAL_CONFIRM' });
    if (navigator.vibrate) navigator.vibrate(40);
}

// ─── Fire Button Setup ───────────────────────────────────────────────────────
function setupFireButton() {
    const fireBtn = document.getElementById('fire-btn');

    // Touch handler (primary for mobile)
    fireBtn.addEventListener(
        'touchstart',
        (e) => {
            e.preventDefault();
            sendToGame({ action: 'SHOOT' });

            // Short haptic pulse
            if (navigator.vibrate) navigator.vibrate(40);

            // Spawn ripple at touch point
            const ripple = document.createElement('div');
            ripple.className = 'fire-ripple';
            const rect = fireBtn.getBoundingClientRect();
            const touch = e.touches[0];
            const size = 50;
            ripple.style.width = size + 'px';
            ripple.style.height = size + 'px';
            ripple.style.left = (touch.clientX - rect.left - size / 2) + 'px';
            ripple.style.top = (touch.clientY - rect.top - size / 2) + 'px';
            fireBtn.appendChild(ripple);
            setTimeout(() => ripple.remove(), 600);
        },
        { passive: false }
    );

    // Click handler for desktop testing
    fireBtn.addEventListener('click', (e) => {
        // Skip if click was synthesised from a touch event
        if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
        sendToGame({ action: 'SHOOT' });
        if (navigator.vibrate) navigator.vibrate(40);
    });
}

// ─── Prevent Double-Tap Zoom & Scroll ────────────────────────────────────────
document.addEventListener(
    'touchstart',
    (e) => {
        if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false }
);

// Prevent pull-to-refresh on mobile
document.addEventListener(
    'touchmove',
    (e) => {
        e.preventDefault();
    },
    { passive: false }
);

// ─── Enter Key to Connect ────────────────────────────────────────────────────
document.getElementById('room-code-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        connect();
    }
});

// ─── Boot ───────────────────────────────────────────────────────────────────────
setupFireButton();

// Prevent phone screen from sleeping while acting as controller
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            const wl = await navigator.wakeLock.request('screen');
            wl.addEventListener('release', () => {
                if (document.visibilityState === 'visible') requestWakeLock();
            });
        }
    } catch (e) { /* Wake Lock not supported */ }
}
requestWakeLock();
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
});

// Expose to HTML onclick handlers
window.controller = { connect, syncGyro, calibrate, dismissGameOver, selectMode, playAgain, initialPrev, initialNext, initialConfirm };
