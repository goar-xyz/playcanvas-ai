import type {
  GamePhase,
  GameTemplate,
  HudSnapshot,
  StudioConfig,
  UnifiedInputState,
} from '../types/game';
import { clamp, createSeededRandom } from './engineTypes';
import { UnifiedInputController } from './input';
import { arcadeAudio } from './audio';

export interface Canvas2DCallbacks {
  onHudUpdate: (snapshot: Partial<HudSnapshot>) => void;
  onRunFinished: (outcome: 'gameover' | 'victory', finalScore: number, bannerText?: string) => void;
}

interface Particle2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Shockwave2D {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

function drawRadialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 0.45
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(0.45, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

interface Game2DModule {
  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void;
  startRun(): void;
  update(dt: number, input: UnifiedInputState, phase: GamePhase, w: number, h: number): void;
  render(ctx: CanvasRenderingContext2D, w: number, h: number, phase: GamePhase): void;
  applyStudio(studio: StudioConfig): void;
}

/* ============================================================================
 * 1. APEX 2D RALLY — Top-down neon drift circuit with tire marks & rival AI
 * ==========================================================================*/
class Rally2DModule implements Game2DModule {
  private host!: Canvas2DHost;
  private template!: GameTemplate;
  private studio!: StudioConfig;
  private angle = 0;
  private px = 0;
  private py = 0;
  private vx = 0;
  private vy = 0;
  private nitro = 100;
  private laps = 0;
  private checkpoint = 0;
  private score = 0;
  private timeLeft = 60;
  private elapsed = 0;
  private skids: { x: number; y: number; a: number }[] = [];
  private rivals: { t: number; speed: number; lane: number; color: string }[] = [];

  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void {
    this.template = template;
    this.studio = studio;
    this.host = host;
    this.reset();
  }

  private reset(): void {
    this.px = 0;
    this.py = -165;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.nitro = 100;
    this.laps = 0;
    this.checkpoint = 0;
    this.score = 0;
    this.timeLeft = 60;
    this.skids = [];
    this.rivals = [
      { t: 0.4, speed: 0.56 * this.template.params.baseSpeed, lane: -26, color: '#38BDF8' },
      { t: 2.2, speed: 0.62 * this.template.params.baseSpeed, lane: 24, color: '#F43F5E' },
      { t: 4.1, speed: 0.51 * this.template.params.baseSpeed, lane: 0, color: '#A855F7' },
    ];
    this.report();
  }

  startRun(): void {
    this.reset();
    arcadeAudio.playPlaceTower();
  }

  applyStudio(studio: StudioConfig): void {
    this.studio = studio;
  }

  private report(): void {
    this.host.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.laps + 1),
      health: Math.ceil((this.timeLeft / 60) * 5),
      maxHealth: 5,
      metricLabel: 'Circuit',
      metricValue: `Lap ${this.laps + 1} · ${Math.ceil(this.timeLeft)}s`,
      secondaryLabel: 'Nitro',
      secondaryValue: `${Math.round(this.nitro)}%`,
    });
  }

  update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    this.elapsed += dt;
    for (const r of this.rivals) {
      r.t = (r.t + r.speed * this.studio.speedScale * dt) % (Math.PI * 2);
    }
    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.host.finishRun('victory', Math.round(this.score), `${this.laps} Laps Completed`);
      return;
    }

    const boost = (input.primaryHeld || input.secondaryHeld) && this.nitro > 4;
    if (boost) this.nitro = Math.max(0, this.nitro - 42 * dt);
    else this.nitro = Math.min(100, this.nitro + 18 * dt);

    const steerRate = 3.2;
    this.angle += input.moveX * steerRate * dt;
    const accel = (boost ? 440 : 295) * this.template.params.baseSpeed * this.studio.speedScale;
    const throttle = input.moveY < -0.2 ? -0.4 : Math.max(0.55, input.moveY + 0.65);

    this.vx += Math.cos(this.angle) * accel * throttle * dt;
    this.vy += Math.sin(this.angle) * accel * throttle * dt;

    // Lateral drift grip vs slide
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    const forwardSpeed = this.vx * fx + this.vy * fy;
    const lateralSpeed = -this.vx * fy + this.vy * fx;
    const newLat = lateralSpeed * Math.exp(-4.2 * dt);
    this.vx = fx * forwardSpeed * Math.exp(-1.15 * dt) - fy * newLat;
    this.vy = fy * forwardSpeed * Math.exp(-1.15 * dt) + fx * newLat;

    this.px += this.vx * dt;
    this.py += this.vy * dt;

    // Track oval boundary (rx=260, ry=165)
    const rx = 260;
    const ry = 165;
    const normR = Math.hypot(this.px / rx, this.py / ry);
    if (normR < 0.64 || normR > 1.32) {
      const clampedR = clamp(normR, 0.64, 1.32);
      const scale = clampedR / Math.max(0.01, normR);
      this.px *= scale;
      this.py *= scale;
      this.vx *= 0.65;
      this.vy *= 0.65;
      this.host.triggerShake(4);
    }

    if (Math.abs(lateralSpeed) > 55) {
      this.skids.push({ x: this.px, y: this.py, a: this.angle });
      if (this.skids.length > 140) this.skids.shift();
      this.score += Math.abs(lateralSpeed) * 0.14 * dt * 60;
    }

    // Track progress & lap gates
    const theta = Math.atan2(this.py / ry, this.px / rx); // -PI..PI
    if (this.checkpoint === 0 && theta > 1.2) this.checkpoint = 1;
    else if (this.checkpoint === 1 && theta < -1.0) this.checkpoint = 2;
    else if (this.checkpoint === 2 && theta > -0.35 && theta < 0.4) {
      this.checkpoint = 0;
      this.laps += 1;
      this.score += 650;
      this.host.spawnBurst(this.px, this.py, this.studio.accentHex, 18);
      arcadeAudio.playCollect(this.laps);
    }

    this.score += Math.max(0, forwardSpeed) * 0.08 * dt;
    this.report();
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = Math.min(w / 760, h / 500);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Track outer ambient glow & layered asphalt tarmac
    ctx.save();
    ctx.shadowColor = this.studio.accentHex;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 120;
    ctx.beginPath();
    ctx.ellipse(0, 0, 260, 165, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#181E2B';
    ctx.lineWidth = 112;
    ctx.beginPath();
    ctx.ellipse(0, 0, 260, 165, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner racing groove dark sheen
    ctx.strokeStyle = 'rgba(7, 10, 16, 0.48)';
    ctx.lineWidth = 54;
    ctx.beginPath();
    ctx.ellipse(0, 0, 260, 165, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Alternating apex rumble curbs
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 6;
    ctx.setLineDash([14, 14]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 314, 219, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, 206, 111, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Racing centerline
    ctx.strokeStyle = this.studio.accentHex;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 260, 165, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer/Inner neon rails
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 318, 223, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, 202, 107, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Checkered Start/Finish gate
    ctx.fillStyle = '#F8FAFC';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(206 + i * 13, -7, 7, 7);
      ctx.fillRect(212 + i * 13, 0, 7, 7);
    }

    // Tire drift skid marks
    ctx.fillStyle = 'rgba(4,6,10,0.52)';
    for (const s of this.skids) {
      ctx.fillRect(s.x - 2.5, s.y - 2.5, 5, 5);
    }

    // Rival cars
    for (const r of this.rivals) {
      const rx = Math.cos(r.t) * (260 + r.lane);
      const ry = Math.sin(r.t) * (165 + r.lane);
      const ang = Math.atan2(Math.cos(r.t) * 165, -Math.sin(r.t) * 260);
      this.drawCar(ctx, rx, ry, ang, r.color, false);
    }

    // Player car with live nitro plume
    this.drawCar(ctx, this.px, this.py, this.angle, this.studio.accentHex, this.nitro < 96);

    // Local bursts
    this.host.renderParticlesLocal(ctx);
    ctx.restore();
  }

  private drawCar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ang: number,
    color: string,
    boosting: boolean
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);

    // Soft multi-layered contact shadow beneath supercar
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.ellipse(0, 2.5, 22, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Additive volumetric LED headlight cones + twin nitro afterburner plumes
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) {
      const beam = ctx.createLinearGradient(16, side * 5, 78, side * 14);
      beam.addColorStop(0, 'rgba(255, 250, 225, 0.42)');
      beam.addColorStop(0.5, 'rgba(255, 245, 210, 0.14)');
      beam.addColorStop(1, 'rgba(255, 245, 210, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(16, side * 3.5);
      ctx.lineTo(78, side * 22);
      ctx.lineTo(78, side * 2);
      ctx.lineTo(16, side * 7.5);
      ctx.closePath();
      ctx.fill();
    }

    if (boosting) {
      const flameLen = 15 + Math.sin(this.elapsed * 48) * 6;
      const flameGrad = ctx.createLinearGradient(-19, 0, -19 - flameLen, 0);
      flameGrad.addColorStop(0, '#FFFFFF');
      flameGrad.addColorStop(0.35, '#38BDF8');
      flameGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = flameGrad;
      for (const offsetY of [-3.5, 3.5]) {
        ctx.beginPath();
        ctx.moveTo(-18.5, offsetY - 2.2);
        ctx.quadraticCurveTo(-18.5 - flameLen * 0.6, offsetY, -18.5 - flameLen, offsetY);
        ctx.quadraticCurveTo(-18.5 - flameLen * 0.6, offsetY, -18.5, offsetY + 2.2);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // Wide low-profile rubber tires recessed inside sculpted wheel wells
    ctx.fillStyle = '#090C12';
    for (const [wx, wy] of [
      [-11.5, -10.4],
      [-11.5, 7.6],
      [10.2, -10.0],
      [10.2, 7.2],
    ]) {
      ctx.beginPath();
      ctx.roundRect(wx - 4.2, wy, 8.4, 2.8, 1.2);
      ctx.fill();
    }

    // Sculpted Bezier Ferrari-style aerodynamic supercar body (zero boxy rectangles!)
    const bodyGrad = ctx.createLinearGradient(-20, -11, -20, 11);
    bodyGrad.addColorStop(0, '#FFFFFF');
    bodyGrad.addColorStop(0.18, color);
    bodyGrad.addColorStop(0.52, color);
    bodyGrad.addColorStop(0.85, '#111827');
    bodyGrad.addColorStop(1, '#06080E');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(20.5, 0);
    // Right-side sculpted nose -> front fender -> waist air-intake -> wide rear haunch -> diffuser
    ctx.bezierCurveTo(20.2, 5.2, 15.8, 9.6, 10.5, 9.8);
    ctx.bezierCurveTo(6.2, 10.0, 4.2, 8.4, 0.5, 8.6);
    ctx.bezierCurveTo(-4.8, 8.8, -8.4, 10.5, -13.5, 10.2);
    ctx.bezierCurveTo(-17.8, 9.9, -19.5, 7.5, -19.8, 4.8);
    ctx.lineTo(-19.8, -4.8);
    // Left-side mirrored contour
    ctx.bezierCurveTo(-19.5, -7.5, -17.8, -9.9, -13.5, -10.2);
    ctx.bezierCurveTo(-8.4, -10.5, -4.8, -8.8, 0.5, -8.6);
    ctx.bezierCurveTo(4.2, -8.4, 6.2, -10.0, 10.5, -9.8);
    ctx.bezierCurveTo(15.8, -9.6, 20.2, -5.2, 20.5, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp clearcoat shoulder crease highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Twin sculpted hood air-extractor vents & carbon side intake ducts
    ctx.fillStyle = 'rgba(8, 12, 20, 0.62)';
    ctx.beginPath();
    ctx.moveTo(15.5, -3.2);
    ctx.quadraticCurveTo(11.5, -4.6, 9.2, -2.5);
    ctx.lineTo(13.8, -1.6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(15.5, 3.2);
    ctx.quadraticCurveTo(11.5, 4.6, 9.2, 2.5);
    ctx.lineTo(13.8, 1.6);
    ctx.closePath();
    ctx.fill();

    // Teardrop wraparound panoramic glass canopy + rear engine louver glass
    const glassGrad = ctx.createLinearGradient(8, -6, -12, 6);
    glassGrad.addColorStop(0, '#38BDF8');
    glassGrad.addColorStop(0.28, '#0D1726');
    glassGrad.addColorStop(0.75, '#070B12');
    glassGrad.addColorStop(1, '#1E293B');
    ctx.fillStyle = glassGrad;
    ctx.beginPath();
    ctx.moveTo(9.4, 0);
    ctx.bezierCurveTo(9.0, 4.8, 4.2, 6.6, -1.8, 6.2);
    ctx.bezierCurveTo(-7.2, 5.8, -11.8, 4.2, -13.2, 0);
    ctx.bezierCurveTo(-11.8, -4.2, -7.2, -5.8, -1.8, -6.2);
    ctx.bezierCurveTo(4.2, -6.6, 9.0, -4.8, 9.4, 0);
    ctx.closePath();
    ctx.fill();

    // Diagonal clearcoat reflection streak across curved windshield
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.moveTo(7.4, -3.6);
    ctx.quadraticCurveTo(4.5, -1.0, 3.2, 4.2);
    ctx.lineTo(5.6, 4.4);
    ctx.quadraticCurveTo(6.8, -0.4, 8.4, -2.6);
    ctx.closePath();
    ctx.fill();

    // Sculpted carbon-fiber GT rear wing with curved endplates
    ctx.fillStyle = '#0F1520';
    ctx.beginPath();
    ctx.moveTo(-15.5, -10.8);
    ctx.quadraticCurveTo(-17.8, 0, -15.5, 10.8);
    ctx.lineTo(-19.2, 10.6);
    ctx.quadraticCurveTo(-20.8, 0, -19.2, -10.6);
    ctx.closePath();
    ctx.fill();

    // Swept LED laser headlight blades & glowing circular Ferrari taillights
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.ellipse(16.8, -5.4, 2.8, 1.1, -0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(16.8, 5.4, 2.8, 1.1, 0.32, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FF2438';
    ctx.beginPath();
    ctx.arc(-18.6, -5.2, 1.65, 0, Math.PI * 2);
    ctx.arc(-18.6, 5.2, 1.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/* ============================================================================
 * 2. PRISM BREAKER 2D — High-craft neon brick breaker with power-ups & laser
 * ==========================================================================*/
class Breaker2DModule implements Game2DModule {
  private host!: Canvas2DHost;
  private template!: GameTemplate;
  private studio!: StudioConfig;
  private paddleX = 0;
  private paddleW = 112;
  private balls: { x: number; y: number; vx: number; vy: number; trail: { x: number; y: number }[] }[] = [];
  private bricks: { x: number; y: number; w: number; h: number; hp: number; color: string }[] = [];
  private lasers: { x: number; y: number }[] = [];
  private lives = 3;
  private wave = 1;
  private score = 0;
  private combo = 1;
  private laserCooldown = 0;

  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void {
    this.template = template;
    this.studio = studio;
    this.host = host;
    this.reset();
  }

  private buildWave(): void {
    this.bricks = [];
    const cols = 10;
    const rows = 5;
    const bw = 60;
    const bh = 22;
    const palette = [this.studio.accentHex, '#38BDF8', '#A855F7', '#F43F5E', '#10B981'];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.bricks.push({
          x: -((cols - 1) * 66) * 0.5 + c * 66,
          y: -175 + r * 30,
          w: bw,
          h: bh,
          hp: r < 2 ? 2 : 1,
          color: palette[(r + c + this.wave) % palette.length],
        });
      }
    }
  }

  private spawnBall(): void {
    const speed = 340 * this.template.params.baseSpeed * this.studio.speedScale;
    this.balls = [{ x: this.paddleX, y: 155, vx: speed * 0.48, vy: -speed * 0.88, trail: [] }];
  }

  private reset(): void {
    this.paddleX = 0;
    this.lives = 3;
    this.wave = 1;
    this.score = 0;
    this.combo = 1;
    this.lasers = [];
    this.buildWave();
    this.spawnBall();
    this.report();
  }

  startRun(): void {
    this.reset();
    arcadeAudio.playPlaceTower();
  }

  applyStudio(studio: StudioConfig): void {
    this.studio = studio;
  }

  private report(): void {
    this.host.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: this.lives,
      maxHealth: 3,
      metricLabel: `Wave ${this.wave}`,
      metricValue: `${this.bricks.length} Bricks`,
      secondaryLabel: 'Balls',
      secondaryValue: `${this.balls.length} Active`,
    });
  }

  update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    if (phase !== 'playing') return;

    this.paddleX = clamp(this.paddleX + input.moveX * 520 * dt, -300, 300);
    if (this.laserCooldown > 0) this.laserCooldown -= dt;

    if ((input.primaryJustPressed || input.primaryHeld) && this.laserCooldown <= 0) {
      this.laserCooldown = 0.42;
      this.lasers.push({ x: this.paddleX - 38, y: 170 }, { x: this.paddleX + 38, y: 170 });
      arcadeAudio.playShoot();
    }

    // Update lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.y -= 620 * dt;
      if (l.y < -230) {
        this.lasers.splice(i, 1);
        continue;
      }
      for (let bIdx = this.bricks.length - 1; bIdx >= 0; bIdx--) {
        const b = this.bricks[bIdx];
        if (Math.abs(l.x - b.x) < b.w * 0.5 && Math.abs(l.y - b.y) < b.h * 0.5) {
          b.hp -= 1;
          this.lasers.splice(i, 1);
          if (b.hp <= 0) {
            this.score += 75 * this.combo;
            this.host.spawnBurst(b.x, b.y, b.color, 10);
            this.bricks.splice(bIdx, 1);
            arcadeAudio.playCollect(this.combo);
          }
          break;
        }
      }
    }

    // Update balls & comet motion trails
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const ball = this.balls[i];
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 10) ball.trail.shift();
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x < -340) {
        ball.x = -340;
        ball.vx = Math.abs(ball.vx);
        arcadeAudio.playBounce();
      } else if (ball.x > 340) {
        ball.x = 340;
        ball.vx = -Math.abs(ball.vx);
        arcadeAudio.playBounce();
      }
      if (ball.y < -220) {
        ball.y = -220;
        ball.vy = Math.abs(ball.vy);
        arcadeAudio.playBounce();
      }

      // Paddle bounce
      if (
        ball.vy > 0 &&
        ball.y >= 170 &&
        ball.y <= 192 &&
        Math.abs(ball.x - this.paddleX) <= this.paddleW * 0.56
      ) {
        const hitNorm = (ball.x - this.paddleX) / (this.paddleW * 0.5);
        const speed = Math.hypot(ball.vx, ball.vy);
        ball.vx = hitNorm * speed * 0.85;
        ball.vy = -Math.max(speed * 0.55, Math.sqrt(Math.max(100, speed * speed - ball.vx * ball.vx)));
        this.combo = 1;
        arcadeAudio.playBounce();
      }

      // Brick collisions
      for (let bIdx = this.bricks.length - 1; bIdx >= 0; bIdx--) {
        const b = this.bricks[bIdx];
        if (Math.abs(ball.x - b.x) < b.w * 0.5 + 8 && Math.abs(ball.y - b.y) < b.h * 0.5 + 8) {
          ball.vy = -ball.vy;
          b.hp -= 1;
          if (b.hp <= 0) {
            this.combo = Math.min(12, this.combo + 1);
            this.score += 110 * this.combo;
            this.host.spawnBurst(b.x, b.y, b.color, 12);
            this.host.triggerShake(3);
            this.bricks.splice(bIdx, 1);
            // Multi-ball bonus every 12th brick
            if (this.bricks.length % 12 === 0 && this.balls.length < 3) {
              this.balls.push({ x: ball.x, y: ball.y, vx: -ball.vx, vy: ball.vy, trail: [] });
            }
            arcadeAudio.playCollect(this.combo);
          } else {
            arcadeAudio.playHit(false);
          }
          break;
        }
      }

      if (ball.y > 240) {
        this.balls.splice(i, 1);
      }
    }

    if (this.balls.length === 0) {
      this.lives -= 1;
      this.combo = 1;
      this.host.triggerShake(7);
      arcadeAudio.playHit(true);
      if (this.lives <= 0) {
        this.host.finishRun('gameover', Math.round(this.score), `Cleared ${this.wave - 1} Waves`);
        return;
      }
      this.spawnBall();
    }

    if (this.bricks.length === 0) {
      this.wave += 1;
      this.score += 750;
      arcadeAudio.playVictory();
      this.buildWave();
      this.spawnBall();
    }

    this.report();
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const scale = Math.min(w / 760, h / 500);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(scale, scale);

    // Recessed glass arena frame with subtle corner accents
    ctx.fillStyle = 'rgba(10, 14, 24, 0.52)';
    ctx.beginPath();
    ctx.roundRect(-350, -230, 700, 460, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Beveled metallic glass bricks with specular highlight & drop shadow
    for (const b of this.bricks) {
      const bx = b.x - b.w * 0.5;
      const by = b.y - b.h * 0.5;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.roundRect(bx + 2, by + 4, b.w, b.h, 4);
      ctx.fill();

      ctx.fillStyle = b.color;
      ctx.globalAlpha = b.hp > 1 ? 0.98 : 0.8;
      ctx.beginPath();
      ctx.roundRect(bx, by, b.w, b.h, 4);
      ctx.fill();

      // Top clearcoat glint
      ctx.fillStyle = 'rgba(255,255,255,0.36)';
      ctx.fillRect(bx + 3, by + 2, b.w - 6, 4);
      if (b.hp > 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(bx + 2, by + 2, b.w - 4, b.h - 4);
      }
    }
    ctx.globalAlpha = 1;

    // Glowing additive plasma lasers
    for (const l of this.lasers) {
      drawRadialGlow(ctx, l.x, l.y - 3, 14, '#38BDF8', 0.55);
      ctx.fillStyle = '#E0F2FE';
      ctx.fillRect(l.x - 2, l.y - 12, 4, 20);
    }

    // Beveled neon titanium paddle with thruster underglow
    drawRadialGlow(ctx, this.paddleX, 186, 56, this.studio.accentHex, 0.35);
    const padGrad = ctx.createLinearGradient(0, 176, 0, 194);
    padGrad.addColorStop(0, '#FFFFFF');
    padGrad.addColorStop(0.28, this.studio.accentHex);
    padGrad.addColorStop(1, '#111827');
    ctx.fillStyle = padGrad;
    ctx.beginPath();
    ctx.roundRect(this.paddleX - this.paddleW * 0.5, 177, this.paddleW, 15, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(this.paddleX - this.paddleW * 0.28, 179.5, this.paddleW * 0.56, 3.5);

    // Balls with luminous additive comet tails
    for (const ball of this.balls) {
      for (let t = 0; t < ball.trail.length; t++) {
        const pt = ball.trail[t];
        const frac = (t + 1) / (ball.trail.length + 1);
        ctx.fillStyle = this.studio.accentHex;
        ctx.globalAlpha = frac * 0.45;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7.5 * frac, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      drawRadialGlow(ctx, ball.x, ball.y, 24, this.studio.accentHex, 0.6);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }

    this.host.renderParticlesLocal(ctx);
    ctx.restore();
  }
}

/* ============================================================================
 * 3. SHADOW DOJO 2D FIGHTER — Side-view arcade martial arts duel
 * ==========================================================================*/
class Fighter2DModule implements Game2DModule {
  private host!: Canvas2DHost;
  private template!: GameTemplate;
  private studio!: StudioConfig;
  private px = -140;
  private py = 0;
  private pvy = 0;
  private ex = 140;
  private pHp = 100;
  private eHp = 100;
  private pAtk = 0;
  private pHeavy = false;
  private eWindup = 0;
  private eCooldown = 1.1;
  private round = 1;
  private score = 0;
  private combo = 1;

  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void {
    this.template = template;
    this.studio = studio;
    this.host = host;
    this.reset(true);
  }

  private reset(full: boolean): void {
    this.px = -150;
    this.py = 0;
    this.pvy = 0;
    this.ex = 150;
    this.pHp = 100;
    this.eHp = 100 + (this.round - 1) * 20;
    this.pAtk = 0;
    this.eWindup = 0;
    this.eCooldown = 1.0;
    if (full) {
      this.round = 1;
      this.score = 0;
      this.combo = 1;
    }
    this.report();
  }

  startRun(): void {
    this.reset(true);
    arcadeAudio.playPlaceTower();
  }

  applyStudio(studio: StudioConfig): void {
    this.studio = studio;
  }

  private report(): void {
    this.host.reportHud({
      score: Math.round(this.score),
      combo: this.combo,
      health: Math.ceil(this.pHp / 20),
      maxHealth: 5,
      metricLabel: `Dojo Round ${this.round}`,
      metricValue: `Foe ${Math.max(0, Math.round(this.eHp))}%`,
      secondaryLabel: 'Fighter',
      secondaryValue: `HP ${Math.max(0, Math.round(this.pHp))}%`,
    });
  }

  update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    if (phase !== 'playing') return;

    this.px = clamp(this.px + input.moveX * 290 * this.studio.speedScale * dt, -310, 310);
    if (input.moveY > 0.5 && this.py === 0) {
      this.pvy = 430;
      arcadeAudio.playJump();
    }
    this.pvy -= 1150 * dt;
    this.py = Math.max(0, this.py + this.pvy * dt);
    if (this.py === 0) this.pvy = 0;

    if (this.pAtk > 0) this.pAtk = Math.max(0, this.pAtk - dt);
    const dist = Math.abs(this.ex - this.px);

    if ((input.primaryJustPressed || input.primaryBuffer > 0) && this.pAtk <= 0) {
      input.primaryBuffer = 0;
      this.pAtk = 0.24;
      this.pHeavy = false;
      if (dist < 102) {
        this.eHp -= 16;
        this.ex = clamp(this.ex + Math.sign(this.ex - this.px || 1) * 28, -310, 310);
        this.combo = Math.min(10, this.combo + 1);
        this.score += 180 * this.combo;
        this.eWindup = 0;
        this.host.spawnBurst(this.ex, 70, this.studio.accentHex, 12);
        this.host.triggerShake(4);
        arcadeAudio.playHit(false);
      } else {
        arcadeAudio.playDash();
      }
    } else if ((input.secondaryJustPressed || input.secondaryBuffer > 0) && this.pAtk <= 0) {
      input.secondaryBuffer = 0;
      this.pAtk = 0.4;
      this.pHeavy = true;
      if (dist < 126) {
        this.eHp -= 28;
        this.ex = clamp(this.ex + Math.sign(this.ex - this.px || 1) * 58, -310, 310);
        this.combo = Math.min(10, this.combo + 1);
        this.score += 340 * this.combo;
        this.eWindup = 0;
        this.host.spawnBurst(this.ex, 70, '#38BDF8', 20);
        this.host.triggerShake(8);
        arcadeAudio.playHit(true);
      } else {
        arcadeAudio.playDash();
      }
    }

    if (this.eHp <= 0) {
      this.round += 1;
      this.score += 800;
      arcadeAudio.playVictory();
      this.reset(false);
      return;
    }

    // Opponent AI
    if (this.eWindup > 0) {
      this.eWindup -= dt;
      if (this.eWindup <= 0) {
        this.eCooldown = Math.max(0.7, 1.4 / this.template.params.hazardDensity);
        if (dist < 105 && this.py < 40) {
          this.pHp -= 16;
          this.combo = 1;
          this.host.spawnBurst(this.px, 70, '#EF4444', 12);
          this.host.triggerShake(7);
          arcadeAudio.playHit(true);
          if (this.pHp <= 0) {
            this.host.finishRun('gameover', Math.round(this.score), `Defeated on Round ${this.round}`);
            return;
          }
        }
      }
    } else {
      const dir = Math.sign(this.px - this.ex);
      if (dist > 82) this.ex += dir * (165 + this.round * 14) * dt;
      this.eCooldown -= dt;
      if (dist < 102 && this.eCooldown <= 0) {
        this.eWindup = 0.46;
      }
    }

    this.report();
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const scale = Math.min(w / 760, h / 500);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5 + 120 * scale);
    ctx.scale(scale, scale);

    // Radiant dojo moon + atmospheric temple torii silhouette
    drawRadialGlow(ctx, 0, -185, 170, this.studio.accentHex, 0.32);
    const moonGrad = ctx.createRadialGradient(0, -185, 12, 0, -185, 96);
    moonGrad.addColorStop(0, '#FFF7ED');
    moonGrad.addColorStop(0.55, this.studio.accentHex + '99');
    moonGrad.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(0, -185, 96, 0, Math.PI * 2);
    ctx.fill();

    // Distant silhouette mountains & torii shrine gate
    ctx.fillStyle = 'rgba(11, 15, 25, 0.72)';
    ctx.beginPath();
    ctx.moveTo(-360, 0);
    ctx.lineTo(-240, -125);
    ctx.lineTo(-110, -55);
    ctx.lineTo(20, -140);
    ctx.lineTo(170, -68);
    ctx.lineTo(295, -130);
    ctx.lineTo(360, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#121723';
    ctx.fillRect(-130, -145, 14, 145);
    ctx.fillRect(116, -145, 14, 145);
    ctx.fillRect(-158, -148, 316, 14);
    ctx.fillRect(-142, -122, 284, 8);

    // Reflective obsidian dojo floor with specular horizon strip
    const floorGrad = ctx.createLinearGradient(0, 0, 0, 75);
    floorGrad.addColorStop(0, '#1E2636');
    floorGrad.addColorStop(1, '#090C12');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(-360, 0, 720, 75);
    ctx.fillStyle = this.studio.accentHex;
    ctx.fillRect(-360, 0, 720, 3);

    // Sleek metallic health bars
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(-312, -292, 244, 18, 5);
    ctx.fill();
    ctx.fillStyle = this.studio.accentHex;
    ctx.beginPath();
    ctx.roundRect(-310, -290, 240 * clamp(this.pHp / 100, 0, 1), 14, 4);
    ctx.fill();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(68, -292, 244, 18, 5);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(70, -290, 240 * clamp(this.eHp / (100 + (this.round - 1) * 20), 0, 1), 14, 4);
    ctx.fill();

    // Draw player & rival fighters
    const pDir = this.ex >= this.px ? 1 : -1;
    this.drawFighter(ctx, this.px, -this.py, pDir, this.studio.accentHex, this.pAtk > 0, this.pHeavy);
    this.drawFighter(ctx, this.ex, 0, -pDir, '#EF4444', this.eWindup > 0, false, this.eWindup > 0);

    this.host.renderParticlesLocal(ctx);
    ctx.restore();
  }

  private drawFighter(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dir: number,
    accent: string,
    striking: boolean,
    heavy: boolean,
    telegraph = false
  ): void {
    ctx.save();
    // Grounded contact shadow (stays on y=0)
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(x, 4, clamp(34 + y * 0.14, 14, 34), 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, y);
    if (telegraph) {
      drawRadialGlow(ctx, 0, -64, 64, '#EF4444', 0.45);
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -64, 54, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Martial artist silhouette with subtle rim lighting
    ctx.fillStyle = '#0D1320';
    ctx.beginPath();
    ctx.roundRect(-19, -92, 38, 56, 6);
    ctx.fill();
    ctx.fillRect(-16, -38, 12, 38);
    ctx.fillRect(4, -38, 12, 38);
    // Rim highlight edge
    ctx.fillStyle = accent;
    ctx.fillRect(dir > 0 ? 15 : -19, -90, 4, 52);
    // Belt & flowing headband
    ctx.fillRect(-19, -68, 38, 9);
    ctx.beginPath();
    ctx.arc(0, -108, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-14, -113, 28, 4);

    // Dynamic glowing energy slash arc on strikes
    if (striking) {
      const slashColor = heavy ? '#38BDF8' : accent;
      drawRadialGlow(ctx, dir * (heavy ? 52 : 36), heavy ? -56 : -76, heavy ? 56 : 36, slashColor, 0.7);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = heavy ? 6 : 4;
      ctx.beginPath();
      ctx.arc(
        dir * 18,
        heavy ? -56 : -74,
        heavy ? 56 : 38,
        dir > 0 ? -0.9 : Math.PI - 0.9,
        dir > 0 ? 0.9 : Math.PI + 0.9
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ============================================================================
 * 4. NEON AIR HOCKEY 2D — Frictionless striker & glowing puck duels
 * ==========================================================================*/
class Hockey2DModule implements Game2DModule {
  private host!: Canvas2DHost;
  private template!: GameTemplate;
  private studio!: StudioConfig;
  private px = 0;
  private py = 140;
  private pvx = 0;
  private pvy = 0;
  private ax = 0;
  private ay = -140;
  private puckX = 0;
  private puckY = 0;
  private puckVx = 140;
  private puckVy = 210;
  private puckTrail: { x: number; y: number }[] = [];
  private playerGoals = 0;
  private aiGoals = 0;
  private score = 0;

  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void {
    this.template = template;
    this.studio = studio;
    this.host = host;
    this.reset();
  }

  private resetPuck(towardPlayer: boolean): void {
    this.puckX = 0;
    this.puckY = 0;
    this.puckTrail = [];
    this.puckVx = (Math.random() - 0.5) * 180;
    this.puckVy = towardPlayer ? 220 : -220;
  }

  private reset(): void {
    this.px = 0;
    this.py = 140;
    this.ax = 0;
    this.ay = -140;
    this.playerGoals = 0;
    this.aiGoals = 0;
    this.score = 0;
    this.resetPuck(true);
    this.report();
  }

  startRun(): void {
    this.reset();
    arcadeAudio.playPlaceTower();
  }

  applyStudio(studio: StudioConfig): void {
    this.studio = studio;
  }

  private report(): void {
    this.host.reportHud({
      score: Math.round(this.score),
      combo: Math.max(1, this.playerGoals + 1),
      health: Math.max(1, 5 - this.aiGoals),
      maxHealth: 5,
      metricLabel: 'First to 5',
      metricValue: `YOU ${this.playerGoals} – ${this.aiGoals} AI`,
    });
  }

  update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    if (phase !== 'playing') return;

    const prevPx = this.px;
    const prevPy = this.py;
    const spd = 430 * this.studio.speedScale;
    this.px = clamp(this.px + input.moveX * spd * dt, -165, 165);
    this.py = clamp(this.py - input.moveY * spd * dt, 24, 200);
    this.pvx = (this.px - prevPx) / Math.max(0.001, dt);
    this.pvy = (this.py - prevPy) / Math.max(0.001, dt);

    // AI striker tracks puck smoothly
    const aiSpd = 260 * this.template.params.baseSpeed * this.studio.speedScale;
    const targetAx = clamp(this.puckX, -155, 155);
    const targetAy = this.puckY < 0 ? clamp(this.puckY - 12, -200, -34) : -155;
    this.ax += clamp(targetAx - this.ax, -aiSpd * dt, aiSpd * dt);
    this.ay += clamp(targetAy - this.ay, -aiSpd * dt, aiSpd * dt);

    this.puckTrail.push({ x: this.puckX, y: this.puckY });
    if (this.puckTrail.length > 12) this.puckTrail.shift();
    this.puckX += this.puckVx * dt;
    this.puckY += this.puckVy * dt;
    this.puckVx *= Math.exp(-0.25 * dt);
    this.puckVy *= Math.exp(-0.25 * dt);

    // Table walls
    if (this.puckX < -180) {
      this.puckX = -180;
      this.puckVx = Math.abs(this.puckVx);
      arcadeAudio.playBounce();
    } else if (this.puckX > 180) {
      this.puckX = 180;
      this.puckVx = -Math.abs(this.puckVx);
      arcadeAudio.playBounce();
    }

    // Goals vs back walls
    const inGoalMouth = Math.abs(this.puckX) < 68;
    if (this.puckY < -224) {
      if (inGoalMouth) {
        this.playerGoals += 1;
        this.score += 450;
        this.host.spawnBurst(this.puckX, -220, this.studio.accentHex, 24);
        this.host.triggerShake(7);
        arcadeAudio.playVictory();
        if (this.playerGoals >= 5) {
          this.host.finishRun('victory', Math.round(this.score + 600), `Won ${this.playerGoals}–${this.aiGoals}`);
          return;
        }
        this.resetPuck(false);
      } else {
        this.puckY = -224;
        this.puckVy = Math.abs(this.puckVy);
        arcadeAudio.playBounce();
      }
    } else if (this.puckY > 224) {
      if (inGoalMouth) {
        this.aiGoals += 1;
        this.host.spawnBurst(this.puckX, 220, '#EF4444', 20);
        this.host.triggerShake(7);
        arcadeAudio.playHit(true);
        if (this.aiGoals >= 5) {
          this.host.finishRun('gameover', Math.round(this.score), `Final ${this.playerGoals}–${this.aiGoals}`);
          return;
        }
        this.resetPuck(true);
      } else {
        this.puckY = 224;
        this.puckVy = -Math.abs(this.puckVy);
        arcadeAudio.playBounce();
      }
    }

    // Striker collisions
    this.collideStriker(this.px, this.py, this.pvx * 0.45, this.pvy * 0.45);
    this.collideStriker(this.ax, this.ay, 0, 120);

    this.report();
  }

  private collideStriker(sx: number, sy: number, svx: number, svy: number): void {
    const dx = this.puckX - sx;
    const dy = this.puckY - sy;
    const d = Math.hypot(dx, dy);
    const minDist = 41;
    if (d < minDist && d > 0.01) {
      const nx = dx / d;
      const ny = dy / d;
      this.puckX = sx + nx * minDist;
      this.puckY = sy + ny * minDist;
      const baseSpeed = Math.max(320, Math.hypot(this.puckVx, this.puckVy) * 1.06);
      this.puckVx = clamp(nx * baseSpeed + svx, -680, 680);
      this.puckVy = clamp(ny * baseSpeed + svy, -680, 680);
      this.score += 25;
      this.host.spawnBurst(this.puckX, this.puckY, '#FFFFFF', 6);
      arcadeAudio.playBounce();
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const scale = Math.min(w / 460, h / 520);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(scale, scale);

    // Illuminated frosted ice table surface with overhead studio sheen
    const iceGrad = ctx.createRadialGradient(0, -40, 20, 0, 0, 290);
    iceGrad.addColorStop(0, '#1B273F');
    iceGrad.addColorStop(0.65, '#111827');
    iceGrad.addColorStop(1, '#090D16');
    ctx.fillStyle = iceGrad;
    ctx.beginPath();
    ctx.roundRect(-195, -235, 390, 470, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Glowing center faceoff circle & goal creases
    ctx.strokeStyle = 'rgba(56,189,248,0.34)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-195, 0);
    ctx.lineTo(195, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -235, 74, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 235, 74, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Glowing neon goal mouths
    drawRadialGlow(ctx, 0, -235, 62, '#EF4444', 0.4);
    drawRadialGlow(ctx, 0, 235, 62, this.studio.accentHex, 0.4);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-68, -239, 136, 8);
    ctx.fillStyle = this.studio.accentHex;
    ctx.fillRect(-68, 231, 136, 8);

    // Metallic 3D-shaded strikers with concentric inner grip & ambient glow
    const drawStriker = (sx: number, sy: number, col: string) => {
      drawRadialGlow(ctx, sx, sy, 42, col, 0.42);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(sx + 3, sy + 5, 26, 0, Math.PI * 2);
      ctx.fill();
      const sg = ctx.createRadialGradient(sx - 7, sy - 7, 3, sx, sy, 26);
      sg.addColorStop(0, '#FFFFFF');
      sg.addColorStop(0.35, col);
      sg.addColorStop(1, '#0F172A');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 13, 0, Math.PI * 2);
      ctx.stroke();
    };
    drawStriker(this.ax, this.ay, '#EF4444');
    drawStriker(this.px, this.py, this.studio.accentHex);

    // Additive glowing puck comet tail & luminous puck
    for (let i = 0; i < this.puckTrail.length; i++) {
      const pt = this.puckTrail[i];
      const frac = (i + 1) / (this.puckTrail.length + 1);
      ctx.fillStyle = '#38BDF8';
      ctx.globalAlpha = frac * 0.48;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 13 * frac, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawRadialGlow(ctx, this.puckX, this.puckY, 32, '#38BDF8', 0.65);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(this.puckX, this.puckY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.stroke();

    this.host.renderParticlesLocal(ctx);
    ctx.restore();
  }
}

/* ============================================================================
 * 5. DUNGEON BLITZ 2D — Top-down roguelite arena with blink-dash & auto-bolts
 * ==========================================================================*/
class Dungeon2DModule implements Game2DModule {
  private host!: Canvas2DHost;
  private template!: GameTemplate;
  private studio!: StudioConfig;
  private px = 0;
  private py = 0;
  private hp = 5;
  private wave = 1;
  private score = 0;
  private fireTimer = 0;
  private dashCooldown = 0;
  private spawnTimer = 0;
  private enemies: { x: number; y: number; hp: number; speed: number }[] = [];
  private bullets: { x: number; y: number; vx: number; vy: number; life: number }[] = [];

  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void {
    this.template = template;
    this.studio = studio;
    this.host = host;
    this.reset();
  }

  private reset(): void {
    this.px = 0;
    this.py = 0;
    this.hp = 5;
    this.wave = 1;
    this.score = 0;
    this.enemies = [];
    this.bullets = [];
    this.spawnTimer = 0.2;
    this.report();
  }

  startRun(): void {
    this.reset();
    arcadeAudio.playPlaceTower();
  }

  applyStudio(studio: StudioConfig): void {
    this.studio = studio;
  }

  private report(): void {
    this.host.reportHud({
      score: Math.round(this.score),
      combo: this.wave,
      health: this.hp,
      maxHealth: 5,
      metricLabel: `Depth ${this.wave}`,
      metricValue: `${this.enemies.length} Foes`,
    });
  }

  update(dt: number, input: UnifiedInputState, phase: GamePhase): void {
    if (phase !== 'playing') return;

    const spd = 250 * this.studio.speedScale;
    this.px = clamp(this.px + input.moveX * spd * dt, -310, 310);
    this.py = clamp(this.py - input.moveY * spd * dt, -200, 200);

    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if ((input.secondaryJustPressed || input.primaryJustPressed) && this.dashCooldown <= 0) {
      this.dashCooldown = 1.1;
      this.px = clamp(this.px + (input.moveX || 1) * 110, -310, 310);
      this.py = clamp(this.py - input.moveY * 110, -200, 200);
      this.host.spawnBurst(this.px, this.py, '#38BDF8', 14);
      arcadeAudio.playDash();
    }

    // Spawn waves
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < 18) {
      this.spawnTimer = Math.max(0.45, 1.35 / this.template.params.hazardDensity);
      const a = Math.random() * Math.PI * 2;
      this.enemies.push({
        x: Math.cos(a) * 330,
        y: Math.sin(a) * 215,
        hp: 2 + Math.floor(this.wave / 3),
        speed: (75 + this.wave * 8) * this.template.params.baseSpeed,
      });
    }

    // Auto-target nearest enemy
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && this.enemies.length > 0) {
      this.fireTimer = 0.24;
      let nearest = this.enemies[0];
      let bestD = Infinity;
      for (const e of this.enemies) {
        const d = Math.hypot(e.x - this.px, e.y - this.py);
        if (d < bestD) {
          bestD = d;
          nearest = e;
        }
      }
      const dx = nearest.x - this.px;
      const dy = nearest.y - this.py;
      const d = Math.hypot(dx, dy) || 1;
      this.bullets.push({ x: this.px, y: this.py, vx: (dx / d) * 520, vy: (dy / d) * 520, life: 1.4 });
      arcadeAudio.playShoot();
    }

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }
      for (let eIdx = this.enemies.length - 1; eIdx >= 0; eIdx--) {
        const e = this.enemies[eIdx];
        if (Math.hypot(b.x - e.x, b.y - e.y) < 20) {
          e.hp -= 1;
          this.bullets.splice(i, 1);
          if (e.hp <= 0) {
            this.score += 140;
            this.wave = 1 + Math.floor(this.score / 1200);
            this.host.spawnBurst(e.x, e.y, '#F43F5E', 12);
            this.enemies.splice(eIdx, 1);
            arcadeAudio.playCollect(2);
          }
          break;
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = this.px - e.x;
      const dy = this.py - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.x += (dx / d) * e.speed * dt;
      e.y += (dy / d) * e.speed * dt;
      if (d < 24) {
        this.enemies.splice(i, 1);
        this.hp -= 1;
        this.host.triggerShake(8);
        this.host.spawnBurst(this.px, this.py, '#EF4444', 18);
        arcadeAudio.playHit(true);
        if (this.hp <= 0) {
          this.host.finishRun('gameover', Math.round(this.score), `Survived to Depth ${this.wave}`);
          return;
        }
      }
    }

    this.report();
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const scale = Math.min(w / 760, h / 500);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(scale, scale);

    // Vaulted obsidian dungeon chamber with arcane center sigil
    ctx.fillStyle = 'rgba(11, 16, 26, 0.74)';
    ctx.beginPath();
    ctx.roundRect(-330, -215, 660, 430, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 82, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, Math.PI * 2);
    ctx.stroke();

    // Glowing dungeon foes with contact shadow & crimson aura
    for (const e of this.enemies) {
      drawRadialGlow(ctx, e.x, e.y, 26, '#F43F5E', 0.4);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + 12, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      const eg = ctx.createRadialGradient(e.x - 4, e.y - 4, 2, e.x, e.y, 14);
      eg.addColorStop(0, '#FECDD3');
      eg.addColorStop(0.45, '#F43F5E');
      eg.addColorStop(1, '#881337');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Luminous plasma bolts with directional streaks
    for (const b of this.bullets) {
      drawRadialGlow(ctx, b.x, b.y, 16, '#38BDF8', 0.65);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.028, b.y - b.vy * 0.028);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Heroic vanguard orb with ambient spotlight halo
    drawRadialGlow(ctx, this.px, this.py, 44, this.studio.accentHex, 0.5);
    const pg = ctx.createRadialGradient(this.px - 5, this.py - 5, 2, this.px, this.py, 16);
    pg.addColorStop(0, '#FFFFFF');
    pg.addColorStop(0.4, this.studio.accentHex);
    pg.addColorStop(1, '#1E293B');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(this.px, this.py, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    this.host.renderParticlesLocal(ctx);
    ctx.restore();
  }
}

/* ============================================================================
 * 6. CHROMA CASCADE 2D — 7x7 Faceted Gem Match-3 Blitz with tap/cursor swap
 * ==========================================================================*/
const GEM_COLORS = ['#F59E0B', '#38BDF8', '#F43F5E', '#10B981', '#A855F7', '#FACC15'];

class Cascade2DModule implements Game2DModule {
  private host!: Canvas2DHost;
  private template!: GameTemplate;
  private studio!: StudioConfig;
  private readonly size = 7;
  private grid: number[][] = [];
  private cursorR = 3;
  private cursorC = 3;
  private selected: { r: number; c: number } | null = null;
  private timeLeft = 60;
  private score = 0;
  private chain = 1;
  private moveCooldown = 0;

  mount(template: GameTemplate, studio: StudioConfig, host: Canvas2DHost): void {
    this.template = template;
    this.studio = studio;
    this.host = host;
    this.reset();
  }

  private fillBoard(): void {
    const rand = createSeededRandom(this.template.params.seed + Math.floor(Date.now() % 999));
    this.grid = [];
    for (let r = 0; r < this.size; r++) {
      const row: number[] = [];
      for (let c = 0; c < this.size; c++) {
        row.push(Math.floor(rand() * GEM_COLORS.length));
      }
      this.grid.push(row);
    }
    this.resolveMatches(false);
  }

  private reset(): void {
    this.cursorR = 3;
    this.cursorC = 3;
    this.selected = null;
    this.timeLeft = 60;
    this.score = 0;
    this.chain = 1;
    this.fillBoard();
    this.report();
  }

  startRun(): void {
    this.reset();
    arcadeAudio.playPlaceTower();
  }

  applyStudio(studio: StudioConfig): void {
    this.studio = studio;
  }

  private report(): void {
    this.host.reportHud({
      score: Math.round(this.score),
      combo: this.chain,
      health: Math.ceil((this.timeLeft / 60) * 5),
      maxHealth: 5,
      metricLabel: 'Blitz Clock',
      metricValue: `${Math.ceil(this.timeLeft)}s`,
      secondaryLabel: 'Selection',
      secondaryValue: this.selected ? 'Pick Neighbor' : 'Tap / Space Gem',
    });
  }

  private trySwap(r1: number, c1: number, r2: number, c2: number): void {
    const tmp = this.grid[r1][c1];
    this.grid[r1][c1] = this.grid[r2][c2];
    this.grid[r2][c2] = tmp;
    const matched = this.resolveMatches(true);
    if (!matched) {
      // Swap back if no match
      this.grid[r2][c2] = this.grid[r1][c1];
      this.grid[r1][c1] = tmp;
      this.chain = 1;
      arcadeAudio.playHit(false);
    } else {
      arcadeAudio.playCollect(this.chain);
    }
  }

  private resolveMatches(awardPoints: boolean): boolean {
    const mark: boolean[][] = Array.from({ length: this.size }, () => Array(this.size).fill(false));
    let any = false;

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size - 2; c++) {
        const v = this.grid[r][c];
        if (v === this.grid[r][c + 1] && v === this.grid[r][c + 2]) {
          mark[r][c] = mark[r][c + 1] = mark[r][c + 2] = true;
          any = true;
        }
      }
    }
    for (let c = 0; c < this.size; c++) {
      for (let r = 0; r < this.size - 2; r++) {
        const v = this.grid[r][c];
        if (v === this.grid[r + 1][c] && v === this.grid[r + 2][c]) {
          mark[r][c] = mark[r + 1][c] = mark[r + 2][c] = true;
          any = true;
        }
      }
    }

    if (!any) return false;

    let cleared = 0;
    for (let c = 0; c < this.size; c++) {
      const survivors: number[] = [];
      for (let r = this.size - 1; r >= 0; r--) {
        if (mark[r][c]) {
          cleared += 1;
          if (awardPoints) {
            this.host.spawnBurst((c - 3) * 56, (r - 3) * 56, GEM_COLORS[this.grid[r][c]], 6);
          }
        } else {
          survivors.push(this.grid[r][c]);
        }
      }
      while (survivors.length < this.size) {
        survivors.push(Math.floor(Math.random() * GEM_COLORS.length));
      }
      for (let r = this.size - 1; r >= 0; r--) {
        this.grid[r][c] = survivors[this.size - 1 - r];
      }
    }

    if (awardPoints) {
      this.chain = Math.min(10, this.chain + 1);
      this.score += cleared * 85 * this.chain;
      this.host.triggerShake(3);
    }
    // Chain cascades automatically
    this.resolveMatches(awardPoints);
    return true;
  }

  update(dt: number, input: UnifiedInputState, phase: GamePhase, w: number, h: number): void {
    if (phase !== 'playing') return;

    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.host.finishRun('victory', Math.round(this.score), `Chroma Blitz Finished`);
      return;
    }

    if (this.moveCooldown > 0) this.moveCooldown -= dt;
    if (this.moveCooldown <= 0) {
      if (input.leftJustPressed || input.moveX < -0.5) {
        this.cursorC = clamp(this.cursorC - 1, 0, this.size - 1);
        this.moveCooldown = 0.16;
      } else if (input.rightJustPressed || input.moveX > 0.5) {
        this.cursorC = clamp(this.cursorC + 1, 0, this.size - 1);
        this.moveCooldown = 0.16;
      } else if (input.upJustPressed || input.moveY > 0.5) {
        this.cursorR = clamp(this.cursorR - 1, 0, this.size - 1);
        this.moveCooldown = 0.16;
      } else if (input.downJustPressed || input.moveY < -0.5) {
        this.cursorR = clamp(this.cursorR + 1, 0, this.size - 1);
        this.moveCooldown = 0.16;
      }
    }

    // Tap directly on board cells
    if (input.pointerTap) {
      const scale = Math.min(w / 520, h / 520);
      const localX = (input.pointerTap.x * w - w * 0.5) / scale;
      const localY = (input.pointerTap.y * h - h * 0.5) / scale;
      const c = Math.round(localX / 56 + 3);
      const r = Math.round(localY / 56 + 3);
      if (r >= 0 && r < this.size && c >= 0 && c < this.size) {
        this.cursorR = r;
        this.cursorC = c;
        this.selectCell(r, c);
      }
    }

    if (input.primaryJustPressed || input.primaryBuffer > 0) {
      input.primaryBuffer = 0;
      this.selectCell(this.cursorR, this.cursorC);
    }
    if (input.secondaryJustPressed) {
      this.fillBoard();
      arcadeAudio.playDash();
    }

    this.report();
  }

  private selectCell(r: number, c: number): void {
    if (!this.selected) {
      this.selected = { r, c };
      arcadeAudio.playJump();
      return;
    }
    const dist = Math.abs(this.selected.r - r) + Math.abs(this.selected.c - c);
    if (dist === 1) {
      this.trySwap(this.selected.r, this.selected.c, r, c);
      this.selected = null;
    } else {
      this.selected = { r, c };
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const scale = Math.min(w / 520, h / 520);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(scale, scale);

    // Beveled obsidian jewel tray with ambient backdrop glow
    drawRadialGlow(ctx, 0, 0, 260, this.studio.accentHex, 0.14);
    ctx.fillStyle = 'rgba(12, 17, 28, 0.88)';
    ctx.beginPath();
    ctx.roundRect(-208, -208, 416, 416, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        const x = (c - 3) * 56;
        const y = (r - 3) * 56;
        const col = GEM_COLORS[this.grid[r][c]];

        // Recessed stone cell socket
        ctx.fillStyle = 'rgba(255,255,255,0.035)';
        ctx.beginPath();
        ctx.roundRect(x - 24, y - 24, 48, 48, 7);
        ctx.fill();

        // Soft drop shadow & multi-faceted crystal cut
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.moveTo(x + 2, y - 18);
        ctx.lineTo(x + 22, y + 3);
        ctx.lineTo(x + 2, y + 23);
        ctx.lineTo(x - 18, y + 3);
        ctx.closePath();
        ctx.fill();

        const gg = ctx.createLinearGradient(x - 18, y - 18, x + 18, y + 18);
        gg.addColorStop(0, '#FFFFFF');
        gg.addColorStop(0.28, col);
        gg.addColorStop(0.85, col);
        gg.addColorStop(1, '#0F172A');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.moveTo(x, y - 21);
        ctx.lineTo(x + 21, y);
        ctx.lineTo(x, y + 21);
        ctx.lineTo(x - 21, y);
        ctx.closePath();
        ctx.fill();

        // Inner refractive crown facet & specular glint
        ctx.fillStyle = 'rgba(255,255,255,0.36)';
        ctx.beginPath();
        ctx.moveTo(x, y - 14);
        ctx.lineTo(x + 10, y - 2);
        ctx.lineTo(x - 10, y - 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(x - 4, y - 8, 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (this.selected && this.selected.r === r && this.selected.c === c) {
          drawRadialGlow(ctx, x, y, 36, '#FFFFFF', 0.45);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.strokeRect(x - 25, y - 25, 50, 50);
        } else if (this.cursorR === r && this.cursorC === c) {
          ctx.strokeStyle = this.studio.accentHex;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x - 25, y - 25, 50, 50);
        }
      }
    }

    this.host.renderParticlesLocal(ctx);
    ctx.restore();
  }
}

/* ============================================================================
 * CANVAS 2D HOST — Isolated 60fps loop with shared UnifiedInputController
 * ==========================================================================*/
export class Canvas2DHost {
  private canvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D | null;
  private callbacks: Canvas2DCallbacks;
  private input: UnifiedInputController;
  private activeModule: Game2DModule | null = null;
  private currentTemplate: GameTemplate | null = null;
  private currentStudio: StudioConfig | null = null;
  private phase: GamePhase = 'title';
  private active = false;
  private rafId = 0;
  private lastTime = 0;
  private shake = 0;
  private bgTime = 0;
  private particles: Particle2D[] = [];
  private shockwaves: Shockwave2D[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    input: UnifiedInputController,
    callbacks: Canvas2DCallbacks
  ) {
    this.canvas = canvas;
    this.ctx2d = canvas.getContext('2d');
    this.input = input;
    this.callbacks = callbacks;
  }

  public startLoop(): void {
    this.lastTime = performance.now();
    const step = (now: number) => {
      const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0.001), 0.05);
      this.lastTime = now;
      if (this.active) {
        this.tick(dt);
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (active) this.syncSize();
  }

  public syncSize(): void {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w > 0 && h > 0) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
  }

  public loadTemplate(template: GameTemplate, studio: StudioConfig, startImmediately = false): void {
    this.currentTemplate = template;
    this.currentStudio = { ...studio };
    this.phase = startImmediately ? 'playing' : 'title';
    this.particles = [];
    this.shockwaves = [];
    this.shake = 0;

    switch (template.engineId) {
      case '2d-rally':
        this.activeModule = new Rally2DModule();
        break;
      case '2d-breaker':
        this.activeModule = new Breaker2DModule();
        break;
      case '2d-fighter':
        this.activeModule = new Fighter2DModule();
        break;
      case '2d-hockey':
        this.activeModule = new Hockey2DModule();
        break;
      case '2d-dungeon':
        this.activeModule = new Dungeon2DModule();
        break;
      case '2d-cascade':
      default:
        this.activeModule = new Cascade2DModule();
        break;
    }

    this.activeModule.mount(template, studio, this);
    if (startImmediately) {
      this.activeModule.startRun();
    }
  }

  public setPhase(phase: GamePhase): void {
    const prev = this.phase;
    this.phase = phase;
    if (phase === 'playing' && (prev === 'title' || prev === 'gameover' || prev === 'victory')) {
      this.input.clearAll();
      this.activeModule?.startRun();
    }
  }

  public restartRun(): void {
    this.input.clearAll();
    this.phase = 'playing';
    this.particles = [];
    this.shockwaves = [];
    this.activeModule?.startRun();
  }

  public applyStudio(studio: StudioConfig): void {
    this.currentStudio = { ...studio };
    this.activeModule?.applyStudio(studio);
  }

  public reportHud(partial: Partial<HudSnapshot>): void {
    this.callbacks.onHudUpdate({ ...partial, phase: this.phase });
  }

  public finishRun(outcome: 'gameover' | 'victory', finalScore: number, bannerText?: string): void {
    this.phase = outcome;
    this.callbacks.onRunFinished(outcome, finalScore, bannerText);
  }

  public triggerShake(intensity: number): void {
    this.shake = Math.max(this.shake, intensity);
  }

  public spawnBurst(x: number, y: number, color: string, count: number): void {
    this.shockwaves.push({
      x,
      y,
      radius: 6,
      maxRadius: 34 + Math.min(48, count * 2.4),
      life: 0.34,
      maxLife: 0.34,
      color,
    });
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 55 + Math.random() * 210;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
        size: 3 + Math.random() * 4.5,
        color,
      });
    }
  }

  public renderParticlesLocal(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of this.shockwaves) {
      const t = 1 - clamp(sw.life / sw.maxLife, 0, 1);
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = (1 - t) * 0.75;
      ctx.lineWidth = 3.5 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius + (sw.maxRadius - sw.radius) * t, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of this.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = a * 0.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private tick(dt: number): void {
    const ctx = this.ctx2d;
    if (!ctx || !this.activeModule || !this.currentTemplate) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;
    this.bgTime += dt;

    if (this.phase !== 'paused') {
      this.activeModule.update(dt, this.input.state, this.phase, w, h);
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-2.2 * dt);
        p.vy *= Math.exp(-2.2 * dt);
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        this.shockwaves[i].life -= dt;
        if (this.shockwaves[i].life <= 0) this.shockwaves.splice(i, 1);
      }
      this.shake *= Math.exp(-12 * dt);
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rich radial atmospheric studio backdrop + subtle drifting ambient dust motes
    const skyBase = this.currentTemplate.palette.sky || '#090B10';
    const accent = this.currentStudio?.accentHex || '#F59E0B';
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.38, 24, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    bgGrad.addColorStop(0, skyBase);
    bgGrad.addColorStop(1, '#05070C');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft overhead ambient color wash
    drawRadialGlow(ctx, w * 0.5, h * 0.14, Math.max(w, h) * 0.42, accent, 0.1);

    // Precision architectural drafting grid
    ctx.strokeStyle = 'rgba(255,255,255,0.032)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Subtle drifting ambient starlight/dust motes
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 22; i++) {
      const mx = ((i * 197.3 + this.bgTime * (6 + (i % 5) * 2)) % (w + 20)) - 10;
      const my = ((i * 131.7 + Math.sin(this.bgTime * 0.6 + i) * 18) % h + h) % h;
      const r = 1 + (i % 3) * 0.6;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.shake > 0.25) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    this.activeModule.render(ctx, w, h, this.phase);

    // Subtle filmic edge vignette for gallery-grade framing
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.36, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(3,5,10,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();

    this.input.endFrame(dt);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.active = false;
  }
}
