/**
 * DogAnimator — The classic Duck Hunt dog companion.
 * Canvas-drawn pixel-art style dog with state machine animation.
 * States: HIDDEN → RISING → HOLDING → FALLING → HIDDEN
 */
export class DogAnimator {
    constructor(canvas) {
        this.canvas = canvas;
        this.state = 'HIDDEN';
        this.expression = 'celebrate'; // celebrate | laugh | sniff
        this.y = canvas.height + 50;
        this.x = canvas.width / 2;
        this.targetY = 500 - 55; // grassLine - 55
        this.startY = canvas.height + 50;
        this.timer = 0;
        this.holdDuration = 1.8;
        this.riseDuration = 0.4;
        this.fallDuration = 0.5;
        this.shakeX = 0;
        this.bounceY = 0;
        this.animTimer = 0;
    }

    triggerCelebrate() {
        if (this.state !== 'HIDDEN') return;
        this.expression = 'celebrate';
        this._startRise();
    }

    triggerLaugh() {
        if (this.state !== 'HIDDEN') return;
        this.expression = 'laugh';
        this._startRise();
    }

    triggerSniff() {
        if (this.state !== 'HIDDEN') return;
        this.expression = 'sniff';
        this.holdDuration = 1.2;
        this._startRise();
    }

    _startRise() {
        this.state = 'RISING';
        this.timer = 0;
        this.y = this.startY;
        this.shakeX = 0;
        this.bounceY = 0;
        this.animTimer = 0;
    }

    isAnimating() {
        return this.state !== 'HIDDEN';
    }

    update(dt) {
        if (this.state === 'HIDDEN') return;

        this.timer += dt;
        this.animTimer += dt;

        switch (this.state) {
            case 'RISING': {
                const t = Math.min(this.timer / this.riseDuration, 1);
                // Ease-out: 1 - (1-t)^2
                const ease = 1 - (1 - t) * (1 - t);
                this.y = this.startY + (this.targetY - this.startY) * ease;
                if (t >= 1) {
                    this.state = 'HOLDING';
                    this.timer = 0;
                    this.holdDuration = this.expression === 'sniff' ? 1.2 : 1.8;
                }
                break;
            }
            case 'HOLDING': {
                this.y = this.targetY;
                if (this.expression === 'celebrate') {
                    this.bounceY = Math.sin(this.animTimer * 8) * 3;
                } else if (this.expression === 'laugh') {
                    this.shakeX = Math.sin(this.animTimer * 25) * 4;
                    this.bounceY = Math.sin(this.animTimer * 6) * 2;
                }
                if (this.timer >= this.holdDuration) {
                    this.state = 'FALLING';
                    this.timer = 0;
                }
                break;
            }
            case 'FALLING': {
                const t = Math.min(this.timer / this.fallDuration, 1);
                // Ease-in: t^2
                const ease = t * t;
                this.y = this.targetY + (this.startY - this.targetY) * ease;
                this.shakeX *= (1 - t);
                this.bounceY *= (1 - t);
                if (t >= 1) {
                    this.state = 'HIDDEN';
                    this.y = this.startY;
                    this.shakeX = 0;
                    this.bounceY = 0;
                }
                break;
            }
        }
    }

    draw(ctx) {
        if (this.state === 'HIDDEN') return;

        const drawX = this.x + this.shakeX;
        const drawY = this.y + this.bounceY;

        ctx.save();
        ctx.translate(drawX, drawY);

        // --- Body ---
        ctx.fillStyle = '#8B4513';
        this._roundRect(ctx, -20, 10, 40, 45, 10);
        ctx.fill();

        // Belly
        ctx.fillStyle = '#D2B48C';
        this._roundRect(ctx, -14, 20, 28, 28, 8);
        ctx.fill();

        // --- Head ---
        ctx.fillStyle = '#8B4513';
        ctx.beginPath();
        ctx.arc(0, 2, 18, 0, Math.PI * 2);
        ctx.fill();

        // Lighter face patch
        ctx.fillStyle = '#A0704A';
        ctx.beginPath();
        ctx.arc(0, 6, 12, 0, Math.PI * 2);
        ctx.fill();

        // --- Floppy Ears ---
        ctx.fillStyle = '#5C3317';
        // Left ear
        ctx.save();
        ctx.translate(-16, -2);
        ctx.rotate(-0.3);
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Right ear
        ctx.save();
        ctx.translate(16, -2);
        ctx.rotate(0.3);
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // --- Eyes ---
        const eyeY = -2;
        if (this.expression === 'celebrate') {
            // Happy upward-looking eyes
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(-7, eyeY, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(7, eyeY, 5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#111';
            ctx.beginPath();
            ctx.arc(-7, eyeY - 2, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(7, eyeY - 2, 2.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (this.expression === 'laugh') {
            // Squinted laughing eyes (arcs)
            ctx.strokeStyle = '#111';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(-7, eyeY, 4, 0.2, Math.PI - 0.2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(7, eyeY, 4, 0.2, Math.PI - 0.2);
            ctx.stroke();
        } else {
            // Sniffing - normal eyes looking to the side
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(-7, eyeY, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(7, eyeY, 5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#111';
            ctx.beginPath();
            ctx.arc(-5, eyeY, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(9, eyeY, 2.5, 0, Math.PI * 2);
            ctx.fill();
        }

        // --- Nose ---
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(0, 7, 4, 0, Math.PI * 2);
        ctx.fill();

        // Nose shine
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(-1.5, 5.5, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // --- Mouth ---
        ctx.strokeStyle = '#5C3317';
        ctx.lineWidth = 1.5;
        if (this.expression === 'celebrate') {
            // Big smile
            ctx.beginPath();
            ctx.arc(0, 8, 7, 0.1, Math.PI - 0.1);
            ctx.stroke();
        } else if (this.expression === 'laugh') {
            // Open mouth laughing
            ctx.fillStyle = '#3a1a0a';
            ctx.beginPath();
            ctx.ellipse(0, 12, 8, 6, 0, 0, Math.PI * 2);
            ctx.fill();

            // Tongue
            ctx.fillStyle = '#FF6B8A';
            ctx.beginPath();
            ctx.ellipse(2, 16, 5, 4, 0.2, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // Sniff - small circle mouth
            ctx.fillStyle = '#3a1a0a';
            ctx.beginPath();
            ctx.arc(0, 12, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        // --- Arms ---
        ctx.fillStyle = '#8B4513';
        if (this.expression === 'celebrate') {
            // Left arm at side
            ctx.save();
            ctx.translate(-22, 22);
            ctx.rotate(-0.1);
            this._roundRect(ctx, -4, 0, 8, 20, 4);
            ctx.fill();
            ctx.restore();

            // Right arm raised (holding duck up)
            ctx.save();
            ctx.translate(22, 10);
            ctx.rotate(-0.7);
            this._roundRect(ctx, -4, -18, 8, 20, 4);
            ctx.fill();
            ctx.restore();

            // Small "duck" held up (simple oval)
            ctx.fillStyle = '#A0522D';
            ctx.save();
            ctx.translate(30, -6);
            ctx.beginPath();
            ctx.ellipse(0, 0, 7, 5, -0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (this.expression === 'laugh') {
            // Both arms on belly (holding belly laughing)
            ctx.save();
            ctx.translate(-18, 28);
            ctx.rotate(0.5);
            this._roundRect(ctx, -4, 0, 8, 16, 4);
            ctx.fill();
            ctx.restore();

            ctx.save();
            ctx.translate(18, 28);
            ctx.rotate(-0.5);
            this._roundRect(ctx, -4, 0, 8, 16, 4);
            ctx.fill();
            ctx.restore();
        } else {
            // Sniff: one arm forward
            ctx.save();
            ctx.translate(-22, 22);
            ctx.rotate(-0.1);
            this._roundRect(ctx, -4, 0, 8, 20, 4);
            ctx.fill();
            ctx.restore();

            ctx.save();
            ctx.translate(22, 18);
            ctx.rotate(-0.3);
            this._roundRect(ctx, -4, 0, 8, 22, 4);
            ctx.fill();
            ctx.restore();
        }

        ctx.restore();

        // --- Draw grass over the dog so it appears behind ---
        this._drawGrassOverlay(ctx, drawX, drawY);
    }

    _drawGrassOverlay(ctx, dogX, dogY) {
        const grassY = 500;
        ctx.save();

        // Main grass rectangle covering anything below grass line
        ctx.fillStyle = '#4a7c2e';
        ctx.fillRect(dogX - 60, grassY, 120, this.canvas.height - grassY);

        // Grass tufts for natural look
        ctx.fillStyle = '#5a9a38';
        for (let i = -55; i <= 55; i += 8) {
            const tuftX = dogX + i;
            const tuftH = 6 + Math.sin(i * 0.5) * 4;
            ctx.beginPath();
            ctx.moveTo(tuftX - 4, grassY);
            ctx.quadraticCurveTo(tuftX, grassY - tuftH, tuftX + 4, grassY);
            ctx.fill();
        }

        ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }
}
