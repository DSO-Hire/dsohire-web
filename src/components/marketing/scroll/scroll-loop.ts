/**
 * One shared scroll loop for every scroll-driven scene on a page.
 *
 * - A single rAF loop, started on scroll/resize and stopped once every
 *   scene reports it has settled. Nothing runs while the page is idle.
 * - The loop eases a smoothed scrollY toward the real one (exponential
 *   smoothing), so wheel steps blend instead of stepping.
 * - Layout is read only in `measure()`, which runs on subscribe, on resize
 *   and after fonts load. `frame()` must never read layout: it receives
 *   numbers and writes numbers (CSS custom properties), so INP stays low.
 */

export interface ScrollScene {
  /** Read layout here (and only here). */
  measure(): void;
  /**
   * Advance the scene. `y` is the smoothed scrollY, `dt` seconds since the
   * last frame. Return true while still moving.
   */
  frame(y: number, dt: number): boolean;
}

const scenes = new Set<ScrollScene>();
let raf = 0;
let last = 0;
let smoothY = 0;
let listening = false;

/** Smoothing rate (1/s). Higher = tighter to the real scroll position. */
const SMOOTH = 14;

function tick(now: number) {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
  last = now;
  const target = window.scrollY;
  const k = 1 - Math.exp(-SMOOTH * dt);
  smoothY += (target - smoothY) * k;
  if (Math.abs(target - smoothY) < 0.5) smoothY = target;

  let moving = smoothY !== target;
  for (const s of scenes) {
    if (s.frame(smoothY, dt)) moving = true;
  }
  if (moving) {
    raf = requestAnimationFrame(tick);
  } else {
    raf = 0;
    last = 0;
  }
}

function kick() {
  if (!raf) raf = requestAnimationFrame(tick);
}

function onResize() {
  for (const s of scenes) s.measure();
  kick();
}

export function subscribeScene(scene: ScrollScene): () => void {
  if (!listening) {
    listening = true;
    smoothY = window.scrollY;
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(onResize).catch(() => {});
  }
  scenes.add(scene);
  scene.measure();
  kick();
  return () => {
    scenes.delete(scene);
    if (scenes.size === 0 && listening) {
      listening = false;
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    }
  };
}

/** Clamp to [0, 1]. */
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Map v from [a, b] onto [0, 1], clamped. */
export const range = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));

/** The house settle curve (cubic-bezier(0.22,1,0.36,1) approximated). */
export const settle = (t: number) => 1 - Math.pow(1 - t, 3.2);

/**
 * Paced follower: moves `cur` toward `target` no faster than
 * `fwd` units/s going forward and `back` units/s going back, so a reader
 * who scrolls faster than the build can play still sees it build.
 */
export function pace(cur: number, target: number, dt: number, fwd: number, back: number) {
  const d = target - cur;
  if (Math.abs(d) < 1e-4) return target;
  const max = (d > 0 ? fwd : back) * dt;
  return cur + Math.max(-max, Math.min(max, d));
}

/**
 * Inline boot script for pinned scroll scenes: runs before first paint and
 * opts the page into the pinned layout (html.ocs-live) only when motion is
 * allowed, so there is no layout swap after hydration.
 */
export const SCENE_BOOT = `try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('ocs-live')}catch(e){}`;

/**
 * Same check as SCENE_BOOT, run from a scene's mount effect. Inline scripts
 * in the server HTML only execute on a full page load; arriving through a
 * client-side <Link> skips them, which left the stories on their stacked
 * snapshots. Returns whether the pinned scene should run.
 */
export function ensureSceneLive(): boolean {
  const html = document.documentElement;
  if (!html.classList.contains("ocs-live") && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    html.classList.add("ocs-live");
  }
  return html.classList.contains("ocs-live");
}
