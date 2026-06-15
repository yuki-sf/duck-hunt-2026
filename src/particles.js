/**
 * ParticleSystem — Visual particle effects for Duck Hunt.
 * Supports feathers, muzzle flash, score popups, and hit sparks.
 * Max 150 particles; dead particles are automatically pruned.
 */
export class ParticleSystem {
    constructor() {
        this.particles = [];
        this.MAX_PARTICLES = 150;
    }

    /**
     * Emit 6-8 feather particles from a hit duck.
     */
    emitFeathers(x, y, color) {
        const count = 6 + Math.floor(Math.random() * 3);
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
            const speed = 80 + Math.random() * 100;
            const isWhite = Math.random() > 0.6;
            this.particles.push({
                type: 'feather',
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 40, // slight upward bias
                rotation: Math.random() * Math.PI * 2,
                rotationSpeed: (Math.random() - 0.5) * 8,
                color: isWhite ? '#f0ece0' : color,
                life: 1.5,
                maxLife: 1.5,
                width: 4 + Math.random() * 4,
                height: 2 + Math.random() * 2,
                gravity: 200,
            });
        }
        this._trimParticles();
    }

    /**
     * Emit 10 radial muzzle flash particles.
     */
    emitMuzzleFlash(x, y) {
        for (let i = 0; i < 10; i++) {
            const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.3;
            const speed = 300 + Math.random() * 200;
            this.particles.push({
                type: 'flash',
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.15,
                maxLife: 0.15,
                radius: 3 + Math.random() * 3,
                color: Math.random() > 0.5 ? '#ffffcc' : '#ffffff',
            });
        }
        this._trimParticles();
    }

    /**
     * Emit a floating score text popup.
     */
    emitScorePopup(x, y, text, color) {
        this.particles.push({
            type: 'score',
            x, y,
            vx: 0,
            vy: -60, // float upward
            text,
            color: color || '#FFD700',
            life: 1.0,
            maxLife: 1.0,
            scale: 1.5,
            targetScale: 1.0,
        });
        this._trimParticles();
    }

    /**
     * Emit 5 tiny hit spark particles.
     */
    emitHitSparks(x, y) {
        for (let i = 0; i < 5; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 200 + Math.random() * 200;
            this.particles.push({
                type: 'spark',
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.25,
                maxLife: 0.25,
                radius: 2 + Math.random(),
            });
        }
        this._trimParticles();
    }

    _trimParticles() {
        if (this.particles.length > this.MAX_PARTICLES) {
            // Remove oldest particles first
            this.particles.splice(0, this.particles.length - this.MAX_PARTICLES);
        }
    }

    update(dt) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;

            if (p.life <= 0) {
                this.particles.splice(i, 1);
                continue;
            }

            // Position update
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            switch (p.type) {
                case 'feather':
                    p.vy += p.gravity * dt;
                    p.rotation += p.rotationSpeed * dt;
                    // Add slight flutter
                    p.vx += Math.sin(p.life * 10) * 20 * dt;
                    break;

                case 'flash':
                    p.radius *= (1 - dt * 10);
                    if (p.radius < 0.1) p.radius = 0.1;
                    break;

                case 'score':
                    // Scale interpolation
                    p.scale += (p.targetScale - p.scale) * dt * 10;
                    break;

                case 'spark':
                    // Sparks slow down
                    p.vx *= (1 - dt * 5);
                    p.vy *= (1 - dt * 5);
                    break;
            }
        }
    }

    draw(ctx) {
        for (const p of this.particles) {
            const alpha = Math.max(0, p.life / p.maxLife);

            switch (p.type) {
                case 'feather':
                    this._drawFeather(ctx, p, alpha);
                    break;

                case 'flash':
                    this._drawFlash(ctx, p, alpha);
                    break;

                case 'score':
                    this._drawScore(ctx, p, alpha);
                    break;

                case 'spark':
                    this._drawSpark(ctx, p, alpha);
                    break;
            }
        }
    }

    _drawFeather(ctx, p, alpha) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.width, p.height, 0, 0, Math.PI * 2);
        ctx.fill();

        // Feather center line
        ctx.strokeStyle = 'rgba(0,0,0,0.2)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(-p.width, 0);
        ctx.lineTo(p.width, 0);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.restore();
    }

    _drawFlash(ctx, p, alpha) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = '#fff';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        ctx.restore();
    }

    _drawScore(ctx, p, alpha) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.scale(p.scale, p.scale);

        // Outline/shadow
        ctx.font = "bold 18px 'Press Start 2P', monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 4;
        ctx.strokeText(p.text, 0, 0);

        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fillText(p.text, 0, 0);

        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        ctx.restore();
    }

    _drawSpark(ctx, p, alpha) {
        ctx.save();
        ctx.globalAlpha = alpha;

        // Bright yellow-white dot
        const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius);
        gradient.addColorStop(0, '#ffffff');
        gradient.addColorStop(0.5, '#ffffaa');
        gradient.addColorStop(1, 'rgba(255,255,100,0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 1;
        ctx.restore();
    }
}
