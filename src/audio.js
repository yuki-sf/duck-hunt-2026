/**
 * SoundEngine — Web Audio API synthesized sound effects for Duck Hunt.
 * All sounds are procedurally generated: no external audio files required.
 */
export class SoundEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.initialized = false;
    }

    init() {
        if (this.initialized) return;
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.3;
        this.masterGain.connect(this.ctx.destination);
        this.initialized = true;
    }

    _ensureCtx() {
        if (!this.initialized) this.init();
        if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    /**
     * Creates a buffer filled with white noise.
     */
    _createNoiseBuffer(duration) {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * duration);
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    /**
     * Gunshot: white noise burst through bandpass + low sine thud for body.
     */
    playGunshot() {
        this._ensureCtx();
        const now = this.ctx.currentTime;

        // Noise burst
        const noiseBuffer = this._createNoiseBuffer(0.1);
        const noiseSource = this.ctx.createBufferSource();
        noiseSource.buffer = noiseBuffer;

        const bandpass = this.ctx.createBiquadFilter();
        bandpass.type = 'bandpass';
        bandpass.frequency.value = 800;
        bandpass.Q.value = 1;

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.6, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

        noiseSource.connect(bandpass);
        bandpass.connect(noiseGain);
        noiseGain.connect(this.masterGain);
        noiseSource.start(now);
        noiseSource.stop(now + 0.06);

        // Low thud
        const thud = this.ctx.createOscillator();
        thud.type = 'sine';
        thud.frequency.value = 80;

        const thudGain = this.ctx.createGain();
        thudGain.gain.setValueAtTime(0.4, now);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

        thud.connect(thudGain);
        thudGain.connect(this.masterGain);
        thud.start(now);
        thud.stop(now + 0.04);
    }

    /**
     * Quack: sine oscillator sweeping from 800Hz down to 400Hz.
     */
    playQuack() {
        this._ensureCtx();
        const now = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.linearRampToValueAtTime(400, now + 0.15);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.linearRampToValueAtTime(0.15, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.2);
    }

    /**
     * Hit: Short noise burst + low sine thwack.
     */
    playHit() {
        this._ensureCtx();
        const now = this.ctx.currentTime;

        // Noise burst
        const noiseBuffer = this._createNoiseBuffer(0.05);
        const noiseSource = this.ctx.createBufferSource();
        noiseSource.buffer = noiseBuffer;

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.25, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);

        noiseSource.connect(noiseGain);
        noiseGain.connect(this.masterGain);
        noiseSource.start(now);
        noiseSource.stop(now + 0.03);

        // Low sine thwack
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(60, now + 0.05);

        const oscGain = this.ctx.createGain();
        oscGain.gain.setValueAtTime(0.25, now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

        osc.connect(oscGain);
        oscGain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.05);
    }

    /**
     * Miss: Filtered noise whoosh sweeping down.
     */
    playMiss() {
        this._ensureCtx();
        const now = this.ctx.currentTime;

        const noiseBuffer = this._createNoiseBuffer(0.3);
        const noiseSource = this.ctx.createBufferSource();
        noiseSource.buffer = noiseBuffer;

        const bandpass = this.ctx.createBiquadFilter();
        bandpass.type = 'bandpass';
        bandpass.frequency.setValueAtTime(2000, now);
        bandpass.frequency.exponentialRampToValueAtTime(500, now + 0.2);
        bandpass.Q.value = 2;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        noiseSource.connect(bandpass);
        bandpass.connect(gain);
        gain.connect(this.masterGain);
        noiseSource.start(now);
        noiseSource.stop(now + 0.2);
    }

    /**
     * Round Clear: 4-note ascending arpeggio C5 → E5 → G5 → C6.
     */
    playRoundClear() {
        this._ensureCtx();
        const now = this.ctx.currentTime;
        const notes = [523, 659, 784, 1047];
        const noteDuration = 0.1;

        notes.forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = freq;

            const gain = this.ctx.createGain();
            const startTime = now + i * noteDuration;
            gain.gain.setValueAtTime(0, startTime);
            gain.gain.linearRampToValueAtTime(0.15, startTime + 0.01);
            gain.gain.setValueAtTime(0.15, startTime + noteDuration * 0.7);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + noteDuration);

            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.start(startTime);
            osc.stop(startTime + noteDuration);
        });
    }

    /**
     * Game Over: 4-note descending C5 → G4 → E4 → C4.
     */
    playGameOver() {
        this._ensureCtx();
        const now = this.ctx.currentTime;
        const notes = [523, 392, 330, 262];
        const noteDuration = 0.15;

        notes.forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'triangle';
            osc.frequency.value = freq;

            const gain = this.ctx.createGain();
            const startTime = now + i * noteDuration;
            gain.gain.setValueAtTime(0, startTime);
            gain.gain.linearRampToValueAtTime(0.15, startTime + 0.01);
            gain.gain.setValueAtTime(0.15, startTime + noteDuration * 0.7);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + noteDuration);

            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.start(startTime);
            osc.stop(startTime + noteDuration);
        });
    }

    /**
     * Combo: Quick ping at frequency based on combo level.
     */
    playCombo(level) {
        this._ensureCtx();
        const now = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 800 + level * 200;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.08);
    }

    /**
     * Menu Select: Simple 1000Hz blip.
     */
    playMenuSelect() {
        this._ensureCtx();
        const now = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 1000;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.05);
    }
}
