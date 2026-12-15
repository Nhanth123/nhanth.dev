export interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  tint: string;
}

export interface Meteorite {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  width: number;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface NightSkyState {
  width: number;
  height: number;
  stars: Star[];
  meteorites: Meteorite[];
  nextMeteorIn: number;
  elapsed: number;
}

export interface NightSkyControllerOptions {
  getTheme: () => 'light' | 'dark';
  isDocumentHidden: () => boolean;
  prefersReducedMotion: () => boolean;
  getSize: () => { width: number; height: number };
  getContext: () => CanvasRenderingContext2D | null;
  requestFrame?: (cb: (now: number) => void) => number;
  cancelFrame?: (id: number) => void;
  rng?: () => number;
}

export interface NightSkyController {
  sync(): void;
  resize(width: number, height: number): void;
  destroy(): void;
  isRunning(): boolean;
}

const STAR_TINTS = ['#ffffff', '#dbeafe', '#fef3c7', '#e0e7ff'] as const;
const MAX_DT_SECONDS = 0.1;
const MAX_METEORITES = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function createStars(width: number, height: number, rng: () => number): Star[] {
  if (width <= 0 || height <= 0) return [];
  const count = clamp(Math.round((width * height) / 9000), 65, 200);
  const stars: Star[] = [];

  for (let i = 0; i < count; i++) {
    const sizeBias = rng();
    const radius = sizeBias > 0.9 ? 1.35 + rng() * 0.55 : 0.5 + rng() * 0.9;
    stars.push({
      x: rng() * width,
      y: rng() * height,
      radius,
      baseAlpha: 0.3 + rng() * 0.65,
      twinkleSpeed: 0.8 + rng() * 2.2,
      twinklePhase: rng() * Math.PI * 2,
      tint: STAR_TINTS[Math.floor(rng() * STAR_TINTS.length) % STAR_TINTS.length],
    });
  }

  return stars;
}

export function createNightSkyState(
  width: number,
  height: number,
  rng: () => number = Math.random
): NightSkyState {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, height);
  return {
    width: safeWidth,
    height: safeHeight,
    stars: createStars(safeWidth, safeHeight, rng),
    meteorites: [],
    nextMeteorIn: 0.9 + rng() * 1.9,
    elapsed: 0,
  };
}

export function spawnMeteorite(
  width: number,
  height: number,
  rng: () => number = Math.random
): Meteorite {
  const goingLeft = rng() < 0.78;
  const angleDeg = 25 + rng() * 17;
  const angleRad = (angleDeg * Math.PI) / 180;
  const speed = 520 + rng() * 400;
  const vx = Math.cos(angleRad) * speed * (goingLeft ? -1 : 1);
  const vy = Math.sin(angleRad) * speed;

  const startX = goingLeft
    ? width * (0.25 + rng() * 0.8)
    : width * (-0.05 + rng() * 0.7);
  const startY = height * (rng() * 0.42);

  return {
    x: startX,
    y: startY,
    vx,
    vy,
    length: 90 + rng() * 120,
    width: 1.2 + rng() * 1.0,
    alpha: 0.25,
    life: 0,
    maxLife: 0.55 + rng() * 0.6,
  };
}

export function stepNightSky(
  state: NightSkyState,
  dtSeconds: number,
  rng: () => number = Math.random
): void {
  const dt = clamp(Number.isFinite(dtSeconds) ? dtSeconds : 0, 0, MAX_DT_SECONDS);
  state.elapsed += dt;

  if (state.width <= 0 || state.height <= 0) {
    state.meteorites.length = 0;
    return;
  }

  const margin = 240;
  const remaining: Meteorite[] = [];

  for (const meteor of state.meteorites) {
    meteor.x += meteor.vx * dt;
    meteor.y += meteor.vy * dt;
    meteor.life += dt;

    const progress = meteor.life / meteor.maxLife;
    if (
      progress >= 1 ||
      meteor.x < -margin ||
      meteor.x > state.width + margin ||
      meteor.y > state.height + margin
    ) {
      continue;
    }

    const fadeIn = 0.25 + 0.75 * Math.min(1, progress / 0.16);
    const fadeOut = Math.max(0, 1 - Math.max(0, (progress - 0.5) / 0.5));
    meteor.alpha = fadeIn * fadeOut;
    remaining.push(meteor);
  }

  state.meteorites = remaining;
  state.nextMeteorIn -= dt;

  if (state.nextMeteorIn <= 0) {
    if (state.meteorites.length < MAX_METEORITES) {
      state.meteorites.push(spawnMeteorite(state.width, state.height, rng));
    }
    state.nextMeteorIn = 1.8 + rng() * 3.0;
  }
}

export function resizeNightSky(
  state: NightSkyState,
  width: number,
  height: number,
  rng: () => number = Math.random
): void {
  state.width = Math.max(0, width);
  state.height = Math.max(0, height);
  state.stars = createStars(state.width, state.height, rng);
  if (state.width === 0 || state.height === 0) {
    state.meteorites = [];
  }
}

export function renderNightSky(
  ctx: CanvasRenderingContext2D,
  state: NightSkyState
): void {
  ctx.clearRect(0, 0, state.width, state.height);

  for (const star of state.stars) {
    const twinkle = 0.55 + 0.45 * Math.sin(state.elapsed * star.twinkleSpeed + star.twinklePhase);
    ctx.save();
    ctx.globalAlpha = clamp(star.baseAlpha * twinkle, 0, 1);
    ctx.fillStyle = star.tint;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const meteor of state.meteorites) {
    const speed = Math.hypot(meteor.vx, meteor.vy);
    if (speed === 0 || meteor.alpha <= 0) continue;

    const tailX = meteor.x - (meteor.vx / speed) * meteor.length;
    const tailY = meteor.y - (meteor.vy / speed) * meteor.length;

    ctx.save();
    ctx.globalAlpha = clamp(meteor.alpha, 0, 1);

    const gradient = ctx.createLinearGradient(meteor.x, meteor.y, tailX, tailY);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    gradient.addColorStop(0.28, 'rgba(186, 230, 253, 0.65)');
    gradient.addColorStop(1, 'rgba(148, 163, 184, 0)');

    ctx.strokeStyle = gradient;
    ctx.lineWidth = meteor.width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(meteor.x, meteor.y);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(meteor.x, meteor.y, meteor.width * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function createNightSkyController(
  options: NightSkyControllerOptions
): NightSkyController {
  const rng = options.rng ?? Math.random;
  const reqFrame =
    options.requestFrame ?? ((cb: (now: number) => void) => window.requestAnimationFrame(cb));
  const cancelFrame = options.cancelFrame ?? ((id: number) => window.cancelAnimationFrame(id));

  let state: NightSkyState | null = null;
  let rafId: number | null = null;
  let lastNow: number | null = null;
  let destroyed = false;

  const ensureState = (): NightSkyState => {
    if (!state) {
      const { width, height } = options.getSize();
      state = createNightSkyState(width, height, rng);
    }
    return state;
  };

  const stop = () => {
    if (rafId !== null) {
      cancelFrame(rafId);
      rafId = null;
    }
    lastNow = null;
  };

  const tick = (now: number) => {
    if (destroyed) return;
    rafId = null;

    if (
      options.getTheme() !== 'dark' ||
      options.isDocumentHidden() ||
      options.prefersReducedMotion()
    ) {
      lastNow = null;
      return;
    }

    const currentState = ensureState();
    const dt = lastNow === null ? 0.016 : (now - lastNow) / 1000;
    lastNow = now;

    stepNightSky(currentState, dt, rng);
    const ctx = options.getContext();
    if (ctx) {
      renderNightSky(ctx, currentState);
    }

    rafId = reqFrame(tick);
  };

  const sync = () => {
    if (destroyed) return;

    if (options.getTheme() !== 'dark' || options.isDocumentHidden()) {
      stop();
      return;
    }

    const currentState = ensureState();

    if (options.prefersReducedMotion()) {
      stop();
      currentState.meteorites = [];
      const ctx = options.getContext();
      if (ctx) {
        renderNightSky(ctx, currentState);
      }
      return;
    }

    if (rafId === null) {
      lastNow = null;
      const ctx = options.getContext();
      if (ctx) {
        renderNightSky(ctx, currentState);
      }
      rafId = reqFrame(tick);
    }
  };

  const resize = (width: number, height: number) => {
    if (destroyed) return;
    const currentState = ensureState();
    resizeNightSky(currentState, width, height, rng);
    if (options.getTheme() === 'dark' && !options.isDocumentHidden()) {
      const ctx = options.getContext();
      if (ctx) {
        renderNightSky(ctx, currentState);
      }
    }
  };

  const destroy = () => {
    destroyed = true;
    stop();
  };

  return {
    sync,
    resize,
    destroy,
    isRunning: () => rafId !== null,
  };
}
