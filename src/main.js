/**
 * Duck Hunt 2026 — Main Game Engine
 * Ties together audio, dog, particles, WebSocket, and all game logic.
 */
import { SoundEngine } from './audio.js';
import { DogAnimator } from './dog.js';
import { ParticleSystem } from './particles.js';

// ─── Constants ───────────────────────────────────────────────────────────────
const CANVAS_W = 800;
const CANVAS_H = 600;
const GRASS_Y = 500;

const DUCK_TYPES = {
    BROWN:  { color: '#8B4513', accent: '#A0522D', speedMin: 2, speedMax: 3,   points: 100,  maxLife: 7, weight: 40 },
    ORANGE: { color: '#FF8C00', accent: '#FF6347', speedMin: 3, speedMax: 4.5, points: 250,  maxLife: 6, weight: 30 },
    BLUE:   { color: '#1E90FF', accent: '#00BFFF', speedMin: 4, speedMax: 5.5, points: 500,  maxLife: 5, weight: 20 },
    GOLDEN: { color: '#FFD700', accent: '#FFA500', speedMin: 5, speedMax: 7,   points: 1000, maxLife: 4, weight: 10 },
};

// ─── Canvas Setup ────────────────────────────────────────────────────────────
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// ─── Modules ─────────────────────────────────────────────────────────────────
const sound = new SoundEngine();
const dog = new DogAnimator(canvas);
const particles = new ParticleSystem();

// ─── Game State ──────────────────────────────────────────────────────────────
let state = 'WAITING'; // WAITING | MODE_SELECT | PLAYING | ROUND_CLEAR | GAME_OVER
let gameMode = null;    // CLASSIC | TIME | SURVIVAL
let score = 0;
let wave = 1;
let combo = 0;
let ammo = 3;
const MAX_AMMO = 3;
let ducks = [];
let activeDuck = null;
let ducksHitInWave = 0;
let totalDucksInWave = 5;
let currentDuckIndex = 0;
let misses = 0;
let timeRemaining = 60;
let crosshair = { x: 400, y: 300 };
let targetCrosshair = { x: 400, y: 300 };
let screenFlashAlpha = 0;
let shootPulse = 0;
let waveAnnounceTimer = 0;
let waveAnnounceText = '';
let roundClearTimer = 0;
let roundClearText1 = '';
let roundClearText2 = '';
let spawnDelay = 0;
let waitingForDog = false;
let duckDoneHandled = false;
let gameStateSendTimer = 0;
let demoDucks = [];
let controllerPaired = false;

// Calibration
let baseAlpha = null;
let baseBeta = null;

// Cloud positions for animated background
let clouds = [
    { x: 150, y: 80, w: 90, speed: 8 },
    { x: 500, y: 120, w: 70, speed: 12 },
];

// Initials entry
let initialsChars = [0, 0, 0]; // indices into ALPHA
let initialsPos = 0;
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// ─── Background Pre-render ──────────────────────────────────────────────────
let bgCanvas = null;
let bgCtx = null;
let bgWave = -1; // track which wave bg was rendered for

function renderBackground() {
    if (!bgCanvas) {
        bgCanvas = document.createElement('canvas');
        bgCanvas.width = CANVAS_W;
        bgCanvas.height = CANVAS_H;
        bgCtx = bgCanvas.getContext('2d');
    }

    const w = wave || 1;
    bgWave = w;

    // Sky gradient
    const skyGrad = bgCtx.createLinearGradient(0, 0, 0, GRASS_Y);
    const lightness = Math.min(Math.max(12 + w * 1.5, 12), 30);
    skyGrad.addColorStop(0, `hsl(220, 60%, ${lightness}%)`);
    skyGrad.addColorStop(0.5, 'hsl(215, 50%, 18%)');
    skyGrad.addColorStop(1, 'hsl(200, 40%, 25%)');
    bgCtx.fillStyle = skyGrad;
    bgCtx.fillRect(0, 0, CANVAS_W, GRASS_Y);

    // Stars (appear after wave 5 as sky darkens)
    if (w > 5) {
        bgCtx.fillStyle = '#ffffff';
        const starCount = Math.min((w - 5) * 8, 50);
        // Use seeded positions so they don't change per frame
        let seed = 42;
        for (let i = 0; i < starCount; i++) {
            seed = (seed * 16807 + 7) % 2147483647;
            const sx = (seed % CANVAS_W);
            seed = (seed * 16807 + 7) % 2147483647;
            const sy = (seed % (GRASS_Y - 80));
            seed = (seed * 16807 + 7) % 2147483647;
            const sr = 0.5 + (seed % 100) / 100;
            bgCtx.globalAlpha = 0.4 + (seed % 60) / 100;
            bgCtx.beginPath();
            bgCtx.arc(sx, sy, sr, 0, Math.PI * 2);
            bgCtx.fill();
        }
        bgCtx.globalAlpha = 1;
    }

    // Mountains
    const mtColors = ['#1a1a2e', '#252545', '#1e1e38', '#2a2a50'];
    const mountains = [
        { cx: 150, peakY: 340, baseW: 250 },
        { cx: 400, peakY: 310, baseW: 300 },
        { cx: 650, peakY: 355, baseW: 280 },
        { cx: 50,  peakY: 380, baseW: 200 },
    ];
    mountains.forEach((m, i) => {
        bgCtx.fillStyle = mtColors[i % mtColors.length];
        bgCtx.beginPath();
        bgCtx.moveTo(m.cx - m.baseW / 2, GRASS_Y);
        bgCtx.lineTo(m.cx, m.peakY);
        bgCtx.lineTo(m.cx + m.baseW / 2, GRASS_Y);
        bgCtx.closePath();
        bgCtx.fill();
    });

    // Tree line
    const treeColors = ['#1a3a0a', '#2d5016', '#1f4410', '#264d12'];
    for (let tx = -20; tx < CANVAS_W + 40; tx += 35) {
        const treeH = 60 + Math.sin(tx * 0.1) * 25;
        const baseY = GRASS_Y;
        bgCtx.fillStyle = treeColors[(tx / 35 | 0) % treeColors.length];
        bgCtx.beginPath();
        bgCtx.moveTo(tx - 18, baseY);
        bgCtx.lineTo(tx, baseY - treeH);
        bgCtx.lineTo(tx + 18, baseY);
        bgCtx.closePath();
        bgCtx.fill();

        // Second layer slightly shorter
        bgCtx.fillStyle = treeColors[((tx / 35 | 0) + 2) % treeColors.length];
        bgCtx.beginPath();
        bgCtx.moveTo(tx - 14, baseY);
        bgCtx.lineTo(tx + 5, baseY - treeH * 0.7);
        bgCtx.lineTo(tx + 22, baseY);
        bgCtx.closePath();
        bgCtx.fill();
    }

    // Bushes
    bgCtx.fillStyle = '#2a5a1a';
    for (let bx = 0; bx < CANVAS_W; bx += 60) {
        const bw = 40 + Math.sin(bx * 0.08) * 15;
        const bh = 15 + Math.sin(bx * 0.12) * 8;
        roundRect(bgCtx, bx - bw / 2 + 30, GRASS_Y - bh + 5, bw, bh + 5, 8);
        bgCtx.fill();
    }

    // Grass
    bgCtx.fillStyle = '#4a7c2e';
    bgCtx.fillRect(0, GRASS_Y, CANVAS_W, CANVAS_H - GRASS_Y);

    // Grass detail: darker patches
    bgCtx.fillStyle = '#3d6a24';
    for (let gx = 0; gx < CANVAS_W; gx += 50) {
        bgCtx.fillRect(gx, GRASS_Y + 10, 30, CANVAS_H - GRASS_Y - 10);
    }

    // Grass tufts at the top of the grass line
    bgCtx.fillStyle = '#5a9a38';
    for (let gx = 0; gx < CANVAS_W; gx += 10) {
        const h = 4 + Math.sin(gx * 0.3) * 3;
        bgCtx.beginPath();
        bgCtx.moveTo(gx - 3, GRASS_Y);
        bgCtx.quadraticCurveTo(gx, GRASS_Y - h, gx + 3, GRASS_Y);
        bgCtx.fill();
    }
}

function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
}

// ─── Duck Factory ────────────────────────────────────────────────────────────
function pickDuckType() {
    // Higher waves boost rarer duck weights
    const waveBonus = Math.min(wave - 1, 9);
    const weights = {
        BROWN:  Math.max(DUCK_TYPES.BROWN.weight - waveBonus * 3, 5),
        ORANGE: DUCK_TYPES.ORANGE.weight + waveBonus * 1,
        BLUE:   DUCK_TYPES.BLUE.weight + waveBonus * 1.5,
        GOLDEN: DUCK_TYPES.GOLDEN.weight + waveBonus * 0.5,
    };
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (const [type, w] of Object.entries(weights)) {
        r -= w;
        if (r <= 0) return type;
    }
    return 'BROWN';
}

function createDuck(type) {
    const config = DUCK_TYPES[type];
    const fromLeft = Math.random() > 0.5;
    const speed = config.speedMin + Math.random() * (config.speedMax - config.speedMin);
    return {
        x: fromLeft ? -30 : CANVAS_W + 30,
        y: GRASS_Y - 50 - Math.random() * 200,
        vx: (fromLeft ? 1 : -1) * speed,
        vy: -(2 + Math.random() * 3),
        type,
        color: config.color,
        accentColor: config.accent,
        points: config.points,
        radius: 25,
        alive: true,
        escaping: false,
        falling: false,
        wingFrame: 0,
        wingTimer: 0,
        lifeTimer: 0,
        maxLife: config.maxLife,
        behaviorTimer: 0,
        fallRotation: 0,
        fallVy: 0,
        speed,
    };
}

function createDemoDuck() {
    const types = Object.keys(DUCK_TYPES);
    const type = types[Math.floor(Math.random() * 3)]; // no golden in demo
    const d = createDuck(type);
    d.y = 100 + Math.random() * 200;
    return d;
}

// ─── Duck Update ─────────────────────────────────────────────────────────────
function updateDuck(d, dt) {
    d.lifeTimer += dt;
    d.wingTimer += dt;
    d.behaviorTimer += dt;

    // Wing animation
    if (d.wingTimer > 0.12) {
        d.wingTimer = 0;
        d.wingFrame = (d.wingFrame + 1) % 3;
    }

    if (d.falling) {
        d.fallVy += 400 * dt; // gravity
        d.y += d.fallVy * dt;
        d.fallRotation += 6 * dt;
        d.vx *= 0.95;
        return;
    }

    if (d.escaping) {
        d.vy = -5;
        d.y += d.vy * 60 * dt;
        d.x += d.vx * 0.3 * dt * 60;
        return;
    }

    // Flight patterns by type
    switch (d.type) {
        case 'BROWN':
            d.vy = Math.sin(d.lifeTimer * 2) * 1.5;
            break;
        case 'ORANGE':
            if (d.behaviorTimer > 1.5) {
                d.behaviorTimer = 0;
                d.vy = -d.vy || (Math.random() > 0.5 ? 3 : -3);
            }
            break;
        case 'BLUE':
            if (d.behaviorTimer > 0.8) {
                d.behaviorTimer = 0;
                d.vy = -4 + Math.random() * 8;
                d.vx += (Math.random() - 0.5) * 1.5;
            }
            break;
        case 'GOLDEN':
            if (d.behaviorTimer > 0.5) {
                d.behaviorTimer = 0;
                d.vy = -5 + Math.random() * 10;
                d.vx = (Math.random() > 0.5 ? 1 : -1) * (DUCK_TYPES.GOLDEN.speedMin + Math.random() * (DUCK_TYPES.GOLDEN.speedMax - DUCK_TYPES.GOLDEN.speedMin));
            }
            break;
    }

    // Move
    d.x += d.vx * 60 * dt;
    d.y += d.vy * 60 * dt;

    // Bounce off edges
    if (d.x < 20) { d.x = 20; d.vx = Math.abs(d.vx); }
    if (d.x > CANVAS_W - 20) { d.x = CANVAS_W - 20; d.vx = -Math.abs(d.vx); }
    if (d.y < 40) { d.y = 40; d.vy = Math.abs(d.vy); }
    if (d.y > GRASS_Y - 30) { d.y = GRASS_Y - 30; d.vy = -Math.abs(d.vy); }

    // Escape check
    if (d.lifeTimer > d.maxLife && !d.escaping) {
        d.escaping = true;
    }
}

// ─── Duck Drawing ────────────────────────────────────────────────────────────
function drawDuck(c, d) {
    c.save();
    c.translate(d.x, d.y);

    if (d.falling) {
        c.rotate(d.fallRotation);
    }

    // Flip if going left
    const facingLeft = d.vx < 0;
    if (facingLeft) {
        c.scale(-1, 1);
    }

    // Wing
    c.fillStyle = d.accentColor;
    c.strokeStyle = 'rgba(0,0,0,0.2)';
    c.lineWidth = 1;
    c.beginPath();
    switch (d.wingFrame) {
        case 0: // up
            c.moveTo(-5, 0);
            c.lineTo(0, -20);
            c.lineTo(10, -5);
            break;
        case 1: // middle
            c.moveTo(-5, 0);
            c.lineTo(-18, -5);
            c.lineTo(-5, -8);
            break;
        case 2: // down
            c.moveTo(-5, 0);
            c.lineTo(0, 18);
            c.lineTo(10, 5);
            break;
    }
    c.closePath();
    c.fill();
    c.stroke();

    // Body (ellipse)
    c.fillStyle = d.color;
    c.beginPath();
    c.ellipse(0, 0, 20, 14, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)';
    c.stroke();

    // Head
    c.fillStyle = d.color;
    c.beginPath();
    c.arc(16, -6, 10, 0, Math.PI * 2);
    c.fill();

    // Eye
    if (d.falling) {
        // X eyes
        c.strokeStyle = '#fff';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(16 - 3, -9); c.lineTo(16 + 3, -3);
        c.moveTo(16 + 3, -9); c.lineTo(16 - 3, -3);
        c.stroke();
    } else {
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(19, -8, 3.5, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#111';
        c.beginPath();
        c.arc(20, -8, 2, 0, Math.PI * 2);
        c.fill();
    }

    // Beak
    c.fillStyle = '#FFA500';
    c.beginPath();
    c.moveTo(25, -6);
    c.lineTo(32, -4);
    c.lineTo(25, -2);
    c.closePath();
    c.fill();

    // Tail feathers
    c.fillStyle = d.accentColor;
    c.beginPath();
    c.moveTo(-18, -4);
    c.lineTo(-26, -8);
    c.lineTo(-24, 0);
    c.lineTo(-26, 6);
    c.lineTo(-18, 4);
    c.closePath();
    c.fill();

    // Golden glow
    if (d.type === 'GOLDEN' && !d.falling) {
        c.shadowColor = '#FFD700';
        c.shadowBlur = 15;
        c.fillStyle = 'rgba(255,215,0,0.1)';
        c.beginPath();
        c.arc(0, 0, 28, 0, Math.PI * 2);
        c.fill();
        c.shadowBlur = 0;
    }

    c.restore();
}

// ─── Crosshair Drawing ──────────────────────────────────────────────────────
function drawCrosshair(c) {
    const cx = crosshair.x;
    const cy = crosshair.y;
    const pulseScale = 1 + shootPulse * 0.3;

    c.save();
    c.translate(cx, cy);
    c.scale(pulseScale, pulseScale);

    c.strokeStyle = '#00ff41';
    c.shadowColor = '#00ff41';
    c.shadowBlur = 8;
    c.lineWidth = 2;

    // Outer ring
    c.beginPath();
    c.arc(0, 0, 18, 0, Math.PI * 2);
    c.stroke();

    // Cross lines (with gap from center)
    const gap = 8;
    const len = 28;
    c.beginPath();
    c.moveTo(0, -len); c.lineTo(0, -gap);
    c.moveTo(0, gap);  c.lineTo(0, len);
    c.moveTo(-len, 0); c.lineTo(-gap, 0);
    c.moveTo(gap, 0);  c.lineTo(len, 0);
    c.stroke();

    // Center dot
    c.fillStyle = '#00ff41';
    c.beginPath();
    c.arc(0, 0, 2, 0, Math.PI * 2);
    c.fill();

    c.shadowBlur = 0;
    c.restore();
}

// ─── HUD Drawing ────────────────────────────────────────────────────────────
function drawHUD(c) {
    c.save();

    const font = "'Press Start 2P', monospace";

    // Score
    c.font = `bold 16px ${font}`;
    c.fillStyle = '#ffffff';
    c.shadowColor = 'rgba(0,0,0,0.5)';
    c.shadowBlur = 4;
    c.textAlign = 'left';
    c.fillText(`SCORE ${score.toString().padStart(6, '0')}`, 15, 30);

    // Mode-specific HUD
    c.textAlign = 'right';
    if (gameMode === 'CLASSIC') {
        c.fillStyle = '#a8dadc';
        c.fillText(`WAVE ${wave}/10`, CANVAS_W - 15, 30);
    } else if (gameMode === 'TIME') {
        const t = Math.ceil(timeRemaining);
        c.fillStyle = t <= 10 ? (Math.floor(Date.now() / 300) % 2 ? '#ff4444' : '#ff8888') : '#a8dadc';
        c.fillText(`TIME ${t}s`, CANVAS_W - 15, 30);
    } else if (gameMode === 'SURVIVAL') {
        c.font = `20px ${font}`;
        const hearts = '♥'.repeat(Math.max(0, 3 - misses)) + '♡'.repeat(misses);
        c.fillStyle = '#e63946';
        c.fillText(hearts, CANVAS_W - 15, 30);
    }

    // Combo display
    if (combo > 1) {
        c.textAlign = 'center';
        c.font = `bold 22px ${font}`;
        c.fillStyle = '#FFD700';
        c.shadowColor = '#FFD700';
        c.shadowBlur = 12;
        c.fillText(`x${combo}`, CANVAS_W / 2, 30);
        c.shadowBlur = 0;
    }

    // Ammo shells at bottom center
    c.shadowBlur = 0;
    const shellW = 12;
    const shellH = 24;
    const shellGap = 8;
    const totalW = MAX_AMMO * shellW + (MAX_AMMO - 1) * shellGap;
    const startX = (CANVAS_W - totalW) / 2;
    const shellY = CANVAS_H - 40;

    for (let i = 0; i < MAX_AMMO; i++) {
        const sx = startX + i * (shellW + shellGap);
        const hasAmmo = i < ammo;

        // Shell body
        c.fillStyle = hasAmmo ? '#c5873a' : '#333';
        roundRect(c, sx, shellY, shellW, shellH, 3);
        c.fill();

        // Shell casing (top part)
        c.fillStyle = hasAmmo ? '#d4a04a' : '#444';
        roundRect(c, sx + 1, shellY, shellW - 2, 8, 2);
        c.fill();

        // Brass base
        c.fillStyle = hasAmmo ? '#b8860b' : '#2a2a2a';
        c.fillRect(sx, shellY + shellH - 4, shellW, 4);

        // Shell outline
        c.strokeStyle = hasAmmo ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.05)';
        c.lineWidth = 1;
        roundRect(c, sx, shellY, shellW, shellH, 3);
        c.stroke();
    }

    // Wave announcement
    if (waveAnnounceTimer > 0) {
        const alpha = waveAnnounceTimer > 1.0
            ? Math.min((1.5 - waveAnnounceTimer) * 2, 1)
            : Math.min(waveAnnounceTimer / 0.3, 1);
        c.globalAlpha = alpha;
        c.textAlign = 'center';
        c.font = `bold 32px ${font}`;
        c.fillStyle = '#FFD700';
        c.shadowColor = '#FFD700';
        c.shadowBlur = 20;
        c.fillText(waveAnnounceText, CANVAS_W / 2, CANVAS_H / 2 - 30);
        c.shadowBlur = 0;
        c.globalAlpha = 1;
    }

    c.restore();
}

// ─── Round Clear Overlay ────────────────────────────────────────────────────
function drawRoundClear(c) {
    if (state !== 'ROUND_CLEAR') return;

    c.save();
    c.fillStyle = 'rgba(0,0,0,0.4)';
    c.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const font = "'Press Start 2P', monospace";
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    c.font = `bold 28px ${font}`;
    c.fillStyle = '#00ff41';
    c.shadowColor = '#00ff41';
    c.shadowBlur = 15;
    c.fillText(roundClearText1, CANVAS_W / 2, CANVAS_H / 2 - 30);

    c.font = `16px ${font}`;
    c.fillStyle = '#a8dadc';
    c.shadowColor = 'transparent';
    c.shadowBlur = 0;
    c.fillText(roundClearText2, CANVAS_W / 2, CANVAS_H / 2 + 20);

    c.restore();
}

// ─── Screen Flash ───────────────────────────────────────────────────────────
function drawScreenFlash(c) {
    if (screenFlashAlpha <= 0) return;
    c.save();
    c.fillStyle = `rgba(255,255,255,${screenFlashAlpha})`;
    c.fillRect(0, 0, CANVAS_W, CANVAS_H);
    c.restore();
}

// ─── Leaderboard ────────────────────────────────────────────────────────────
function getLeaderboard() {
    try {
        return JSON.parse(localStorage.getItem('duckHuntLeaderboard') || '[]');
    } catch {
        return [];
    }
}

function saveScore(name, s, mode) {
    const lb = getLeaderboard();
    lb.push({ name, score: s, mode, date: new Date().toLocaleDateString() });
    lb.sort((a, b) => b.score - a.score);
    localStorage.setItem('duckHuntLeaderboard', JSON.stringify(lb.slice(0, 10)));
}

function displayLeaderboard() {
    const lb = getLeaderboard();
    const table = document.getElementById('leaderboard-table');
    if (!table) return;

    if (lb.length === 0) {
        table.innerHTML = '<tr><td style="color:#667;padding:8px;">No scores yet</td></tr>';
        return;
    }

    table.innerHTML = lb.map((entry, i) =>
        `<tr>
            <td style="padding:3px 10px;">${i + 1}.</td>
            <td style="padding:3px 10px;">${entry.name}</td>
            <td style="padding:3px 10px;">${entry.score.toString().padStart(6, '0')}</td>
            <td style="padding:3px 10px;">${entry.mode || ''}</td>
        </tr>`
    ).join('');
}

function checkHighScore() {
    const lb = getLeaderboard();
    return lb.length < 10 || score > (lb[lb.length - 1]?.score || 0);
}

// ─── Initials Entry ─────────────────────────────────────────────────────────
function updateInitialsDisplay() {
    const el = document.getElementById('initials-display');
    if (!el) return;
    let display = '';
    for (let i = 0; i < 3; i++) {
        if (i < initialsPos) {
            display += ALPHA[initialsChars[i]];
        } else if (i === initialsPos) {
            display += ALPHA[initialsChars[i]];
        } else {
            display += '_';
        }
    }
    el.innerText = display;
    // Sync initials to mobile controller
    sendToController({
        action: 'INITIALS_UPDATE',
        display: display,
        position: initialsPos,
        done: initialsPos >= 3,
    });
}

function prevChar() {
    sound._ensureCtx();
    sound.playMenuSelect();
    initialsChars[initialsPos] = (initialsChars[initialsPos] - 1 + 26) % 26;
    updateInitialsDisplay();
}

function nextChar() {
    sound._ensureCtx();
    sound.playMenuSelect();
    initialsChars[initialsPos] = (initialsChars[initialsPos] + 1) % 26;
    updateInitialsDisplay();
}

function confirmChar() {
    sound._ensureCtx();
    sound.playMenuSelect();
    initialsPos++;
    if (initialsPos >= 3) {
        const name = initialsChars.map(i => ALPHA[i]).join('');
        saveScore(name, score, gameMode);
        displayLeaderboard();
        document.getElementById('initial-entry').style.display = 'none';
    }
    updateInitialsDisplay();
}

// ─── Game Flow ──────────────────────────────────────────────────────────────
function startGame(mode) {
    sound.init();
    sound.playMenuSelect();

    gameMode = mode;
    score = 0;
    wave = 1;
    combo = 0;
    ammo = MAX_AMMO;
    misses = 0;
    currentDuckIndex = 0;
    ducksHitInWave = 0;
    totalDucksInWave = 5;
    activeDuck = null;
    waitingForDog = false;
    duckDoneHandled = false;
    spawnDelay = 0.8;
    timeRemaining = 60;

    // Hide UI overlay
    document.getElementById('ui-layer').classList.add('hidden');
    document.getElementById('step-waiting').style.display = 'none';
    document.getElementById('step-modes').style.display = 'none';
    document.getElementById('step-gameover').style.display = 'none';

    state = 'PLAYING';

    // Notify controller of state change
    sendToController({ action: 'STATE_CHANGE', gameState: 'PLAYING', mode: gameMode });

    // Render background for wave 1
    renderBackground();

    // Wave announcement
    waveAnnounceText = `WAVE ${wave}`;
    waveAnnounceTimer = 1.5;
}

function spawnNextDuck() {
    const type = pickDuckType();
    activeDuck = createDuck(type);
    ammo = MAX_AMMO;
    duckDoneHandled = false;
}

function handleDuckDone(wasHit) {
    if (duckDoneHandled) return;
    duckDoneHandled = true;

    if (wasHit) {
        dog.triggerCelebrate();
    } else {
        dog.triggerLaugh();
        combo = 0;
        if (gameMode === 'SURVIVAL') {
            misses++;
            if (misses >= 3) {
                waitingForDog = true;
                // Will trigger game over after dog finishes
                return;
            }
        }
    }
    waitingForDog = true;
}

function advanceAfterDog() {
    waitingForDog = false;

    // Check survival game over
    if (gameMode === 'SURVIVAL' && misses >= 3) {
        endGame("TOO MANY MISSES!");
        return;
    }

    currentDuckIndex++;

    if (gameMode === 'TIME') {
        // In time attack, just keep spawning
        spawnDelay = 0.3;
        activeDuck = null;
        return;
    }

    if (currentDuckIndex >= totalDucksInWave) {
        // Wave complete
        startRoundClear();
    } else {
        spawnDelay = 0.5;
        activeDuck = null;
    }
}

function startRoundClear() {
    state = 'ROUND_CLEAR';
    roundClearTimer = 2.5;
    roundClearText1 = `WAVE ${wave} CLEAR!`;
    roundClearText2 = `Ducks Hit: ${ducksHitInWave}/${totalDucksInWave}`;

    sound.playRoundClear();
    dog.triggerSniff();

    // Notify controller
    sendToController({
        action: 'STATE_CHANGE',
        gameState: 'ROUND_CLEAR',
        wave,
        ducksHit: ducksHitInWave,
        ducksTotal: totalDucksInWave,
        passed: gameMode !== 'CLASSIC' || ducksHitInWave >= Math.ceil(totalDucksInWave * 0.6),
    });

    // Check if enough ducks hit in classic mode
    if (gameMode === 'CLASSIC') {
        const required = Math.ceil(totalDucksInWave * 0.6);
        if (ducksHitInWave < required) {
            roundClearTimer = 2.0;
            roundClearText2 = `${ducksHitInWave}/${totalDucksInWave} — Need ${required}!`;
            setTimeout(() => {
                if (state === 'ROUND_CLEAR') {
                    endGame("NOT ENOUGH DUCKS!");
                }
            }, 2000);
            return;
        }
    }
}

function advanceWave() {
    wave++;

    if (gameMode === 'CLASSIC' && wave > 10) {
        endGame("ALL WAVES COMPLETE!");
        return;
    }

    currentDuckIndex = 0;
    ducksHitInWave = 0;
    activeDuck = null;
    spawnDelay = 0.8;

    // Increase difficulty
    totalDucksInWave = Math.min(5 + Math.floor(wave / 3), 8);

    renderBackground();

    waveAnnounceText = `WAVE ${wave}`;
    waveAnnounceTimer = 1.5;

    state = 'PLAYING';
}

function endGame(message) {
    state = 'GAME_OVER';

    // Calculate rank
    let rank, rankLabel;
    if (score >= 8000) { rank = 'S'; rankLabel = 'MASTER HUNTER'; }
    else if (score >= 5000) { rank = 'A'; rankLabel = 'SHARPSHOOTER'; }
    else if (score >= 3000) { rank = 'B'; rankLabel = 'MARKSMAN'; }
    else if (score >= 1500) { rank = 'C'; rankLabel = 'AMATEUR'; }
    else { rank = 'D'; rankLabel = 'ROOKIE'; }

    const isHighScore = checkHighScore();

    // Show game over UI
    const uiLayer = document.getElementById('ui-layer');
    uiLayer.classList.remove('hidden');
    document.getElementById('step-waiting').style.display = 'none';
    document.getElementById('step-modes').style.display = 'none';
    document.getElementById('step-gameover').style.display = 'block';

    document.getElementById('gameover-title').textContent = score >= 8000 ? 'VICTORY!' : 'GAME OVER';
    document.getElementById('gameover-subtitle').textContent = message || '';
    document.getElementById('rank-display').textContent = rank;
    document.getElementById('final-score').textContent = `SCORE: ${score.toString().padStart(6, '0')} - ${rankLabel}`;

    // Color the rank letter
    const rankEl = document.getElementById('rank-display');
    const rankColors = { S: '#FFD700', A: '#C0C0C0', B: '#CD7F32', C: '#4ECDC4', D: '#666' };
    rankEl.style.color = rankColors[rank] || '#666';
    rankEl.style.textShadow = `0 0 30px ${rankColors[rank] || '#666'}44`;

    // Leaderboard
    displayLeaderboard();

    // Check if qualifies for high score
    if (isHighScore) {
        initialsChars = [0, 0, 0];
        initialsPos = 0;
        updateInitialsDisplay();
        document.getElementById('initial-entry').style.display = 'block';
    } else {
        document.getElementById('initial-entry').style.display = 'none';
    }

    // Send to controller
    sendToController({
        action: 'GAME_OVER',
        score,
        rank,
        rankLabel,
        message: message || 'Game Over',
    });
    sendToController({
        action: 'STATE_CHANGE',
        gameState: 'GAME_OVER',
        score,
        rank,
        rankLabel,
        message: message || 'Game Over',
        isHighScore,
    });

    sound.playGameOver();
}

function backToMenu() {
    sound._ensureCtx();
    sound.playMenuSelect();

    state = 'MODE_SELECT';
    activeDuck = null;

    const uiLayer = document.getElementById('ui-layer');
    uiLayer.classList.remove('hidden');
    document.getElementById('step-waiting').style.display = 'none';
    document.getElementById('step-modes').style.display = 'block';
    document.getElementById('step-gameover').style.display = 'none';

    // Notify controller
    sendToController({ action: 'STATE_CHANGE', gameState: 'MODE_SELECT' });
}

// ─── Shoot Handler ──────────────────────────────────────────────────────────
function handleShoot() {
    if (state !== 'PLAYING') return;
    if (ammo <= 0) return;

    ammo--;
    sound.playGunshot();
    particles.emitMuzzleFlash(crosshair.x, crosshair.y);
    screenFlashAlpha = 0.3;
    shootPulse = 1;

    // Check hit on active duck
    if (activeDuck && activeDuck.alive && !activeDuck.escaping && !activeDuck.falling) {
        const dx = crosshair.x - activeDuck.x;
        const dy = crosshair.y - activeDuck.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < activeDuck.radius + 12) {
            // HIT!
            activeDuck.alive = false;
            activeDuck.falling = true;
            activeDuck.fallVy = -2;
            activeDuck.vx *= 0.3;

            combo++;
            const multiplier = Math.min(combo, 4);
            const points = activeDuck.points * multiplier;
            score += points;

            sound.playHit();
            particles.emitFeathers(activeDuck.x, activeDuck.y, activeDuck.color);
            particles.emitHitSparks(activeDuck.x, activeDuck.y);
            particles.emitScorePopup(activeDuck.x, activeDuck.y - 20, `+${points}`, '#FFD700');

            if (combo > 1) {
                sound.playCombo(Math.min(combo, 4));
                particles.emitScorePopup(activeDuck.x, activeDuck.y - 45, `x${combo} COMBO`, '#FF6347');
            }

            sendToController({ action: 'HIT' });
            ducksHitInWave++;
        }
    }

    // If ammo depleted and duck still alive, start escape after a brief delay
    if (ammo <= 0 && activeDuck && activeDuck.alive && !activeDuck.escaping) {
        sound.playMiss();
        setTimeout(() => {
            if (activeDuck && activeDuck.alive && !activeDuck.escaping) {
                activeDuck.escaping = true;
            }
        }, 300);
    }
}

// ─── Gyro Input Processing ──────────────────────────────────────────────────
function processGyro(alpha, beta) {
    if (baseAlpha === null) return;

    // Calculate delta from calibrated center
    let deltaAlpha = alpha - baseAlpha;
    let deltaBeta = beta - baseBeta;

    // Handle wrap-around for alpha (0-360)
    if (deltaAlpha > 180) deltaAlpha -= 360;
    if (deltaAlpha < -180) deltaAlpha += 360;

    // Drift correction: slowly pull baseline toward current reading.
    // This acts as a high-pass filter that compensates for gyro sensor drift
    // over time, preventing the crosshair from gradually sliding off-center.
    // Rate of 0.003 means ~0.3% correction per frame — imperceptible to the
    // player but accumulates to fix drift within 10–20 seconds.
    const DRIFT_RATE = 0.003;
    baseAlpha += deltaAlpha * DRIFT_RATE;
    baseBeta += deltaBeta * DRIFT_RATE;
    // Keep baseAlpha in valid 0-360 range
    if (baseAlpha < 0) baseAlpha += 360;
    if (baseAlpha >= 360) baseAlpha -= 360;

    // Recalculate deltas after drift correction
    deltaAlpha = alpha - baseAlpha;
    deltaBeta = beta - baseBeta;
    if (deltaAlpha > 180) deltaAlpha -= 360;
    if (deltaAlpha < -180) deltaAlpha += 360;

    // Map gyro deltas to screen coordinates
    // Alpha = left/right (yaw), Beta = forward/backward (pitch)
    // Negative signs match natural "point phone at screen" mapping
    const sensitivity = 15;
    targetCrosshair.x = (CANVAS_W / 2) - (deltaAlpha * sensitivity);
    targetCrosshair.y = (CANVAS_H / 2) - (deltaBeta * sensitivity);

    // Clamp
    targetCrosshair.x = Math.max(0, Math.min(CANVAS_W, targetCrosshair.x));
    targetCrosshair.y = Math.max(0, Math.min(CANVAS_H, targetCrosshair.y));
}

// ─── WebSocket ──────────────────────────────────────────────────────────────
let ws = null;
const roomCode = Math.floor(1000 + Math.random() * 9000).toString();
document.getElementById('room-display').innerText = roomCode;

// Connect via same origin — Vite proxies /room/* to the WS relay server.
// This keeps everything over HTTPS (required for mobile gyroscope API).
const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${wsProtocol}//${window.location.host}/room/${roomCode}`;

function connectWS() {
    try {
        ws = new WebSocket(wsUrl);
    } catch (e) {
        console.error('WebSocket creation failed:', e);
        setTimeout(connectWS, 3000);
        return;
    }

    ws.onopen = () => {
        console.log('WebSocket connected to room', roomCode);
    };

    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            handleWSMessage(data);
        } catch (e) {
            console.error('Invalid WS message:', e);
        }
    };

    ws.onerror = (e) => {
        console.error('WS error', e);
    };

    ws.onclose = () => {
        console.log('WS closed, reconnecting in 2s...');
        setTimeout(connectWS, 2000);
    };
}

function handleWSMessage(data) {
    switch (data.action) {
        case 'PAIR_REQUEST':
            controllerPaired = true;
            sendToController({ action: 'PAIR_ACK' });
            if (state === 'WAITING') {
                state = 'MODE_SELECT';
                document.getElementById('step-waiting').style.display = 'none';
                document.getElementById('step-modes').style.display = 'block';
            }
            // Tell controller which screen to show
            sendToController({ action: 'STATE_CHANGE', gameState: state === 'MODE_SELECT' ? 'MODE_SELECT' : state });
            break;

        case 'CALIBRATE':
            baseAlpha = data.alpha;
            baseBeta = data.beta;
            crosshair.x = CANVAS_W / 2;
            crosshair.y = CANVAS_H / 2;
            targetCrosshair.x = CANVAS_W / 2;
            targetCrosshair.y = CANVAS_H / 2;
            break;

        case 'MOVE':
            processGyro(data.alpha, data.beta);
            break;

        case 'SHOOT':
            handleShoot();
            break;

        // Mobile menu controls
        case 'SELECT_MODE':
            if (state === 'MODE_SELECT' && data.mode) {
                startGame(data.mode);
            }
            break;

        case 'PLAY_AGAIN':
            backToMenu();
            break;

        case 'INITIAL_PREV':
            if (state === 'GAME_OVER') prevChar();
            break;

        case 'INITIAL_NEXT':
            if (state === 'GAME_OVER') nextChar();
            break;

        case 'INITIAL_CONFIRM':
            if (state === 'GAME_OVER') confirmChar();
            break;
    }
}

function sendToController(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}

// ─── Demo Ducks (for waiting/menu screens) ──────────────────────────────────
function initDemoDucks() {
    demoDucks = [];
    for (let i = 0; i < 3; i++) {
        demoDucks.push(createDemoDuck());
    }
}

function updateDemoDucks(dt) {
    for (const d of demoDucks) {
        d.lifeTimer += dt;
        d.wingTimer += dt;
        if (d.wingTimer > 0.12) {
            d.wingTimer = 0;
            d.wingFrame = (d.wingFrame + 1) % 3;
        }

        // Simple sine wave flight
        d.vy = Math.sin(d.lifeTimer * 1.5) * 2;
        d.x += d.vx * 60 * dt;
        d.y += d.vy * 60 * dt;

        // Bounce or wrap
        if (d.x < -40) { d.x = CANVAS_W + 40; d.y = 100 + Math.random() * 200; }
        if (d.x > CANVAS_W + 40) { d.x = -40; d.y = 100 + Math.random() * 200; }
        if (d.y < 50) d.vy = Math.abs(d.vy);
        if (d.y > GRASS_Y - 40) d.vy = -Math.abs(d.vy);
    }
}

// ─── Main Update ────────────────────────────────────────────────────────────
function update(dt) {
    // Update clouds
    for (const cloud of clouds) {
        cloud.x += cloud.speed * dt;
        if (cloud.x > CANVAS_W + 100) cloud.x = -100;
    }

    // Update particles always
    particles.update(dt);

    // Smooth crosshair
    crosshair.x += (targetCrosshair.x - crosshair.x) * Math.min(dt * 15, 1);
    crosshair.y += (targetCrosshair.y - crosshair.y) * Math.min(dt * 15, 1);

    // Shoot pulse decay
    if (shootPulse > 0) shootPulse = Math.max(0, shootPulse - dt * 8);

    // Screen flash decay
    if (screenFlashAlpha > 0) screenFlashAlpha = Math.max(0, screenFlashAlpha - dt * 4);

    // Wave announcement timer
    if (waveAnnounceTimer > 0) waveAnnounceTimer = Math.max(0, waveAnnounceTimer - dt);

    // Dog update
    dog.update(dt);

    switch (state) {
        case 'WAITING':
        case 'MODE_SELECT':
            updateDemoDucks(dt);
            break;

        case 'PLAYING':
            // Time attack timer
            if (gameMode === 'TIME') {
                timeRemaining -= dt;
                if (timeRemaining <= 0) {
                    timeRemaining = 0;
                    endGame("TIME'S UP!");
                    return;
                }
            }

            // Waiting for dog animation to complete
            if (waitingForDog) {
                if (!dog.isAnimating()) {
                    advanceAfterDog();
                }
                // Still update the falling duck for visual
                if (activeDuck && activeDuck.falling) {
                    updateDuck(activeDuck, dt);
                }
                return;
            }

            // Spawn delay
            if (!activeDuck) {
                spawnDelay -= dt;
                if (spawnDelay <= 0) {
                    spawnNextDuck();
                }
                return;
            }

            // Update active duck
            updateDuck(activeDuck, dt);

            // Check if falling duck hit ground
            if (activeDuck.falling && activeDuck.y > GRASS_Y) {
                handleDuckDone(true);
            }

            // Check if escaping duck left screen
            if (activeDuck.escaping && activeDuck.y < -50) {
                handleDuckDone(false);
            }

            // Periodically send game state
            gameStateSendTimer -= dt;
            if (gameStateSendTimer <= 0) {
                gameStateSendTimer = 0.5;
                sendToController({
                    action: 'GAME_STATE',
                    score,
                    ammo,
                    maxAmmo: MAX_AMMO,
                    combo,
                    wave,
                    mode: gameMode,
                    timeRemaining: Math.ceil(timeRemaining),
                    misses,
                    maxMisses: 3,
                    duckIndex: currentDuckIndex + 1,
                    ducksInWave: totalDucksInWave,
                    duckType: activeDuck ? activeDuck.type : null,
                });
            }
            break;

        case 'ROUND_CLEAR':
            roundClearTimer -= dt;
            if (roundClearTimer <= 0) {
                advanceWave();
            }
            break;

        case 'GAME_OVER':
            // Just animate background
            updateDemoDucks(dt);
            break;
    }
}

// ─── Main Render ────────────────────────────────────────────────────────────
function render() {
    // Draw pre-rendered background
    if (!bgCanvas) renderBackground();
    ctx.drawImage(bgCanvas, 0, 0);

    // Clouds (animated, not pre-rendered)
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (const cloud of clouds) {
        drawCloud(ctx, cloud.x, cloud.y, cloud.w);
    }
    ctx.restore();

    // Draw ducks
    if (state === 'WAITING' || state === 'MODE_SELECT' || state === 'GAME_OVER') {
        for (const d of demoDucks) {
            drawDuck(ctx, d);
        }
    }

    if (state === 'PLAYING' || state === 'ROUND_CLEAR') {
        if (activeDuck) {
            drawDuck(ctx, activeDuck);
        }
    }

    // Draw dog
    dog.draw(ctx);

    // Draw particles
    particles.draw(ctx);

    // Draw HUD (only when playing or round clear)
    if (state === 'PLAYING' || state === 'ROUND_CLEAR') {
        drawHUD(ctx);
    }

    // Round clear overlay
    drawRoundClear(ctx);

    // Draw crosshair (always visible when playing)
    if (state === 'PLAYING') {
        drawCrosshair(ctx);
    }

    // Screen flash
    drawScreenFlash(ctx);
}

function drawCloud(c, x, y, w) {
    const h = w * 0.4;
    c.beginPath();
    c.arc(x, y, h * 0.6, 0, Math.PI * 2);
    c.arc(x + w * 0.25, y - h * 0.2, h * 0.5, 0, Math.PI * 2);
    c.arc(x + w * 0.5, y, h * 0.55, 0, Math.PI * 2);
    c.arc(x + w * 0.2, y + h * 0.1, h * 0.45, 0, Math.PI * 2);
    c.fill();
}

// ─── Game Loop ──────────────────────────────────────────────────────────────
let lastTimestamp = 0;

function gameLoop(timestamp) {
    const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.05);
    lastTimestamp = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
}

// ─── Keyboard Controls (for testing without controller) ─────────────────────
document.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
        handleShoot();
    }
});

document.addEventListener('mousemove', (e) => {
    // Skip mouse aiming when mobile controller is connected
    if (controllerPaired) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    targetCrosshair.x = (e.clientX - rect.left) * scaleX;
    targetCrosshair.y = (e.clientY - rect.top) * scaleY;
});

canvas.addEventListener('click', (e) => {
    handleShoot();
});

// ─── Initialize ─────────────────────────────────────────────────────────────
renderBackground();
initDemoDucks();
connectWS();

// Prevent laptop screen from sleeping during gameplay (no keyboard/mouse input)
let wakeLock = null;
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log('[WakeLock] Screen wake lock acquired');
            wakeLock.addEventListener('release', () => {
                console.log('[WakeLock] Released, re-acquiring...');
                // Re-acquire if released (e.g., tab hidden then shown again)
                if (document.visibilityState === 'visible') {
                    requestWakeLock();
                }
            });
        }
    } catch (err) {
        console.log('[WakeLock] Not available:', err.message);
    }
}
requestWakeLock();
// Re-acquire wake lock when tab becomes visible again
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        requestWakeLock();
    }
});

// Expose for HTML buttons
window.gameInstance = {
    startGame,
    prevChar,
    nextChar,
    confirmChar,
    backToMenu,
};

// Start the loop
requestAnimationFrame(gameLoop);
