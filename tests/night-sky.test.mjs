import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNightSkyState,
  spawnMeteorite,
  stepNightSky,
  resizeNightSky,
  renderNightSky,
  createNightSkyController,
} from '../src/lib/night-sky.ts';

function seededRng(seed = 12345) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createMockContext() {
  const calls = [];
  return {
    calls,
    clearRect: (...a) => calls.push(['clearRect', ...a]),
    beginPath: () => calls.push(['beginPath']),
    arc: (...a) => calls.push(['arc', ...a]),
    fill: () => calls.push(['fill']),
    moveTo: (...a) => calls.push(['moveTo', ...a]),
    lineTo: (...a) => calls.push(['lineTo', ...a]),
    stroke: () => calls.push(['stroke']),
    save: () => calls.push(['save']),
    restore: () => calls.push(['restore']),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    set fillStyle(_) {},
    set strokeStyle(_) {},
    set lineWidth(_) {},
    set lineCap(_) {},
    set globalAlpha(_) {},
  };
}

test('createNightSkyState creates bounded stars and handles 0x0 viewport safely', () => {
  const empty = createNightSkyState(0, 0, seededRng());
  assert.equal(empty.stars.length, 0);
  assert.equal(empty.meteorites.length, 0);

  const state = createNightSkyState(1280, 720, seededRng());
  assert.ok(state.stars.length >= 60 && state.stars.length <= 220);
  for (const star of state.stars) {
    assert.ok(Number.isFinite(star.x) && star.x >= 0 && star.x <= 1280);
    assert.ok(Number.isFinite(star.y) && star.y >= 0 && star.y <= 720);
    assert.ok(star.radius > 0 && star.baseAlpha > 0 && star.baseAlpha <= 1);
  }
});

test('spawnMeteorite produces a downward diagonal trajectory with positive speed and lifetime', () => {
  const m = spawnMeteorite(1280, 720, seededRng(99));
  assert.ok(m.vy > 0, 'meteorite should fall downward');
  assert.ok(Math.abs(m.vx) > 0, 'meteorite should travel diagonally');
  assert.ok(m.length > 40 && m.maxLife > 0.3);
});

test('stepNightSky clamps large dt spikes, spawns meteorites, and expires finished ones', () => {
  const rng = seededRng(7);
  const state = createNightSkyState(1280, 720, rng);
  state.nextMeteorIn = 0.05;

  // Simulate huge 30s tab-resume spike: must clamp to <= 0.1s and spawn at most 1 meteorite
  stepNightSky(state, 30, rng);
  assert.ok(state.elapsed <= 0.1 + 1e-6);
  assert.equal(state.meteorites.length, 1);

  const m = state.meteorites[0];
  const startX = m.x;
  const startY = m.y;
  stepNightSky(state, 0.05, rng);
  assert.notEqual(m.x, startX);
  assert.notEqual(m.y, startY);

  // Advance until initial meteorite expires
  state.nextMeteorIn = 999;
  for (let i = 0; i < 40; i++) stepNightSky(state, 0.1, rng);
  assert.equal(state.meteorites.length, 0);
});

test('resizeNightSky rebuilds stars for new bounds and clears on zero size', () => {
  const rng = seededRng(3);
  const state = createNightSkyState(800, 600, rng);
  resizeNightSky(state, 400, 300, rng);
  assert.equal(state.width, 400);
  assert.equal(state.height, 300);
  assert.ok(state.stars.every((s) => s.x <= 400 && s.y <= 300));

  resizeNightSky(state, 0, 300, rng);
  assert.equal(state.stars.length, 0);
  assert.equal(state.meteorites.length, 0);
});

test('controller starts RAF only in dark + visible + motion-allowed mode and cancels immediately otherwise', () => {
  let theme = 'light';
  let hidden = false;
  let reduced = false;
  let nextId = 1;
  const scheduled = new Map();
  const cancelled = [];
  const ctx = createMockContext();

  const ctrl = createNightSkyController({
    getTheme: () => theme,
    isDocumentHidden: () => hidden,
    prefersReducedMotion: () => reduced,
    getSize: () => ({ width: 1000, height: 600 }),
    getContext: () => ctx,
    requestFrame: (cb) => {
      const id = nextId++;
      scheduled.set(id, cb);
      return id;
    },
    cancelFrame: (id) => {
      cancelled.push(id);
      scheduled.delete(id);
    },
    rng: seededRng(42),
  });

  // Light mode: never starts RAF
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);

  // Dark + reduced motion: draws one static frame, 0 RAFs
  theme = 'dark';
  reduced = true;
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);
  assert.ok(ctx.calls.some(([name]) => name === 'arc'));

  // Dark + motion allowed: starts exactly one RAF loop
  reduced = false;
  ctrl.sync();
  ctrl.sync(); // idempotent: must not schedule duplicate loop
  assert.equal(ctrl.isRunning(), true);
  assert.equal(scheduled.size, 1);

  // Tab hidden: cancels RAF immediately
  hidden = true;
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);
  assert.equal(cancelled.length, 1);

  // Resume, then switch back to light: cancels RAF immediately
  hidden = false;
  ctrl.sync();
  assert.equal(ctrl.isRunning(), true);
  theme = 'light';
  ctrl.sync();
  assert.equal(ctrl.isRunning(), false);
  assert.equal(scheduled.size, 0);

  ctrl.destroy();
});

test('renderNightSky clears canvas and draws stars and active meteorite trails', () => {
  const rng = seededRng(11);
  const state = createNightSkyState(800, 600, rng);
  state.meteorites.push(spawnMeteorite(800, 600, rng));
  const ctx = createMockContext();
  renderNightSky(ctx, state);
  assert.ok(ctx.calls.some(([name]) => name === 'clearRect'));
  assert.ok(ctx.calls.some(([name]) => name === 'arc'));
  assert.ok(ctx.calls.some(([name]) => name === 'stroke'));
});
