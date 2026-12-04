import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { layerMotion, prefersLightMotion, springs } from '@/animations/presets';
import { IconButton } from '@/components/ui';
import { useT } from '@/i18n';
import type { AnimationConfig, Layout, Visual } from '@/types/api';
import { PAD, boxHeight, drawLayer, rng, shade } from './shapes';

/**
 * The Food Composition Engine renderer. Given resolved layers (from the client engine, a cart
 * line or an order snapshot) it draws the food and animates every change:
 *   • added ingredient   → enters with its admin-chosen preset and springs into its slot
 *   • removed ingredient → lifts away; the layers above settle down (stack compresses)
 *   • reordered layers   → glide to their new heights
 *   • extra quantity     → extra slices drop onto the layer (the food gets thicker)
 * Rotation is a turntable: drag / arrow keys / buttons spin surface details around the stack.
 */

export interface VisualLayer {
  id: number | string;
  name: string;
  quantity: number;
  visual: Visual;
  animation?: AnimationConfig | null;
}

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
const WIDTHS: Record<Size, number> = { xs: 84, sm: 150, md: 240, lg: 300, xl: 340 };

export interface FoodStackProps {
  layers: VisualLayer[];
  layout?: Layout;
  size?: Size;
  interactive?: boolean;
  autoRotate?: boolean;
  /** Mount layers one by one (hero / "surprise me" / completion moments). */
  assemble?: boolean;
  assembleKey?: string | number;
  highlight?: number | string | null;
  label?: string;
  className?: string;
}

const SPLIT = new Set(['bun', 'bread']);
const DEFAULT_TILT = 0.34;

export function FoodStack({ layers, layout = 'stack', size = 'lg', interactive = false, autoRotate = false, assemble = false, assembleKey, highlight, label, className }: FoodStackProps) {
  const t = useT();
  const reducedPref = useReducedMotion();
  const reduced = !!reducedPref || prefersLightMotion();
  const [angle, setAngle] = useState(0.35);
  const [tilt, setTilt] = useState(DEFAULT_TILT);
  const [dragging, setDragging] = useState(false);
  const [visible, setVisible] = useState(assemble ? 0 : Number.POSITIVE_INFINITY);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<number | null>(null);
  const dir = (document.documentElement.dir === 'rtl' ? -1 : 1) as 1 | -1;
  // Never wider than the space we're given (small phones): every dimension derives from `width`.
  const width = available ? Math.max(70, Math.min(WIDTHS[size], available - PAD * 2 - 40)) : WIDTHS[size];

  useEffect(() => {
    const el = outer.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setAvailable(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Staggered assembly.
  useEffect(() => {
    if (!assemble) return setVisible(Number.POSITIVE_INFINITY);
    if (reduced) return setVisible(Number.POSITIVE_INFINITY);
    setVisible(0);
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setVisible(n);
      if (n > layers.length + 1) window.clearInterval(id);
    }, 330);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assemble, assembleKey, reduced]);

  // Gentle auto-rotation (paused while dragging, hidden, or reduced motion).
  useEffect(() => {
    if (!autoRotate || dragging || reduced) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (document.visibilityState === 'visible') setAngle((a) => a + dt * 0.00045 * dir);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [autoRotate, dragging, reduced, dir]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    setAngle((a) => a + dx * 0.012);
    setTilt((k) => Math.max(0.18, Math.min(0.52, k - dy * 0.0018)));
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };
  const rotateBy = useCallback((d: number) => setAngle((a) => a + d), []);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); rotateBy(-0.35 * dir); }
    if (e.key === 'ArrowRight') { e.preventDefault(); rotateBy(0.35 * dir); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setTilt((k) => Math.min(0.52, k + 0.04)); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setTilt((k) => Math.max(0.18, k - 0.04)); }
  };

  // Snap angle to ~1° so React re-renders only when the picture actually changes.
  const qAngle = Math.round(angle * 60) / 60;
  const shown = layers.slice(0, visible);
  const description = label ?? layers.map((l) => (l.quantity > 1 ? `${l.name} ×${l.quantity}` : l.name)).join(', ');

  return (
    <div ref={outer} className={className}>
      <div
        role="img"
        aria-label={description}
        tabIndex={interactive ? 0 : -1}
        onKeyDown={onKey}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={interactive ? 'relative mx-auto cursor-grab touch-pan-y select-none active:cursor-grabbing' : 'relative mx-auto'}
        style={{ width: width + PAD * 2 + 40 }}
      >
        {layout === 'cup' ? <CupView layers={shown} width={width} reduced={reduced} angle={qAngle} />
          : layout === 'plate' ? <PlateView layers={shown} width={width} reduced={reduced} angle={qAngle} tilt={tilt} />
          : layout === 'wrap' ? <WrapView layers={shown} width={width} reduced={reduced} angle={qAngle} />
          : layout === 'radial' || layout === 'bowl' ? <RadialView layers={shown} width={width} reduced={reduced} angle={qAngle} tilt={tilt} bowl={layout === 'bowl'} />
          : <StackView layers={shown} width={width} reduced={reduced} angle={qAngle} tilt={tilt} highlight={highlight} dir={dir} />}
      </div>
      {interactive && (
        <div className="mt-2 flex items-center justify-center gap-1 text-muted" aria-label={t('builder.rotate')}>
          <IconButton icon="rotateCcw" label={t('builder.rotateLeft')} onClick={() => rotateBy(-0.6 * dir)} />
          <span className="text-xs">{t('builder.rotate')}</span>
          <IconButton icon="rotateCw" label={t('builder.rotateRight')} onClick={() => rotateBy(0.6 * dir)} />
        </div>
      )}
    </div>
  );
}

// ── Stack (burgers, sandwiches) ────────────────────────────────────────────────────────

interface Slice { key: string; layerId: VisualLayer['id']; visual: Visual; animation?: AnimationConfig | null; part?: 'base' | 'crown'; seed: number; w: number; t: number; overlap: number }

function StackView({ layers, width, reduced, angle, tilt, highlight, dir }: { layers: VisualLayer[]; width: number; reduced: boolean; angle: number; tilt: number; highlight?: VisualLayer['id'] | null; dir: 1 | -1 }) {
  const factor = width / 300;
  const { slices, crown } = useMemo(() => {
    const out: Slice[] = [];
    let crownSlice: Slice | null = null;
    for (const l of layers) {
      const v = l.visual;
      if (v.visible === false) continue;
      const w = width * ((v.width ?? 100) / 100) * (v.scale ?? 1);
      const tk = Math.max(3, (v.height ?? 10) * factor * (v.scale ?? 1));
      const overlap = (v.overlap ?? 0) * factor;
      const seed = typeof l.id === 'number' ? l.id : l.id.length * 31;
      if (SPLIT.has(v.shape)) {
        out.push({ key: `${l.id}-base`, layerId: l.id, visual: v, animation: l.animation, part: 'base', seed, w, t: tk * 0.75, overlap });
        crownSlice = { key: `${l.id}-crown`, layerId: l.id, visual: v, animation: l.animation, part: 'crown', seed: seed + 1, w, t: tk, overlap: 0 };
        continue;
      }
      for (let q = 0; q < Math.max(1, l.quantity); q++) {
        out.push({ key: `${l.id}-${q}`, layerId: l.id, visual: v, animation: l.animation, seed: seed + q * 13, w, t: tk, overlap });
      }
    }
    return { slices: out, crown: crownSlice };
  }, [layers, width, factor]);

  const all = crown ? [...slices, crown] : slices;
  const positions: number[] = [];
  let y = (width / 2) * tilt + PAD + 8;
  for (const s of all) {
    positions.push(y);
    y += Math.max(2, s.t - s.overlap);
  }
  const crownExtra = crown ? crown.t * 1.9 : 0;
  const height = y + crownExtra + (width / 2) * tilt * 2 + PAD * 2 + 24;

  return (
    <motion.div className="relative" animate={{ height }} initial={false} transition={springs.soft} style={{ height }}>
      {/* plate shadow */}
      <div className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 rounded-[50%] bg-black/15 blur-md" style={{ bottom: 6, width: width * 1.05, height: width * tilt * 0.6 }} aria-hidden="true" />
      <AnimatePresence initial={false}>
        {all.map((s, i) => (
          <SliceView key={s.key} slice={s} bottom={positions[i]} tilt={tilt} angle={angle} reduced={reduced} lifted={highlight !== undefined && highlight !== null && s.layerId === highlight} dir={dir} z={i} />
        ))}
      </AnimatePresence>
    </motion.div>
  );
}

const SliceView = memo(function SliceView({ slice, bottom, tilt, angle, reduced, lifted, dir, z }: { slice: Slice; bottom: number; tilt: number; angle: number; reduced: boolean; lifted: boolean; dir: 1 | -1; z: number }) {
  const v = slice.visual;
  const color = v.color ?? '#C8A27A';
  const accent = v.accent ?? shade(color, -0.2);
  const ry = (slice.w / 2) * tilt;
  const h = boxHeight({ w: slice.w, t: slice.t, k: tilt, shape: v.shape, part: slice.part });
  const W = slice.w + PAD * 2;
  const gap = ry + PAD; // distance from the box bottom to the layer baseline
  const m = layerMotion(slice.animation, reduced, dir);
  const targetY = -(bottom - gap) - (lifted ? 10 : 0);
  const offsetX = (v.offset_x ?? 0);
  const svg = useMemo(
    () => drawLayer({ shape: v.shape, w: slice.w, t: slice.t, k: tilt, angle, color, accent, seed: slice.seed, part: slice.part, pattern: v.pattern }),
    [v.shape, slice.w, slice.t, tilt, angle, color, accent, slice.seed, slice.part, v.pattern],
  );

  return (
    <motion.div
      className="pointer-events-none absolute"
      style={{ left: `calc(50% - ${W / 2}px + ${offsetX}px)`, bottom: 0, width: W, height: h, zIndex: z, transformOrigin: '50% 80%' }}
      initial={{ ...m.initial, y: targetY + Number(m.initial.y ?? 0) }}
      animate={{ ...m.animate, y: targetY, rotate: v.rotation ?? 0 }}
      exit={{ ...m.exit, y: targetY + Number(m.exit.y ?? 0) }}
      transition={{ ...m.transition, y: reduced ? { duration: 0.15 } : springs.layer }}
    >
      <svg width={W} height={h} viewBox={`0 0 ${W} ${h}`} overflow="visible" style={{ filter: v.shadow ? `drop-shadow(0 ${2 + v.shadow * 4}px ${v.shadow * 6}px rgb(0 0 0 / ${0.15 + v.shadow * 0.2}))` : 'drop-shadow(0 2px 2px rgb(0 0 0 / .12))' }}>
        {svg}
      </svg>
    </motion.div>
  );
});

// ── Cup (shakes, sodas) ────────────────────────────────────────────────────────────────

function CupView({ layers, width, reduced, angle }: { layers: VisualLayer[]; width: number; reduced: boolean; angle: number }) {
  const w = width * 0.62;
  const h = w * 1.45;
  const topW = w;
  const botW = w * 0.74;
  const x0 = (width + PAD * 2 + 40 - topW) / 2;
  const liquid = layers.find((l) => l.visual.shape === 'liquid');
  const ice = layers.find((l) => l.visual.shape === 'ice');
  const cream = layers.find((l) => l.visual.shape === 'cream');
  const drizzles = layers.filter((l) => l.visual.shape === 'sauce');
  const scatter = layers.filter((l) => l.visual.shape === 'topping_scatter');
  const glass = `M${x0},40 L${x0 + topW},40 L${x0 + (topW + botW) / 2},${40 + h} L${x0 + (topW - botW) / 2},${40 + h} Z`;
  const cx = x0 + topW / 2;
  const totalH = h + 70;
  const pop = reduced ? { duration: 0.15 } : springs.bouncy;

  return (
    <svg width="100%" viewBox={`0 0 ${width + PAD * 2 + 40} ${totalH}`} className="mx-auto block" style={{ maxWidth: width + PAD * 2 + 40 }}>
      <defs>
        <clipPath id="glass-clip"><path d={glass} /></clipPath>
        <linearGradient id="glass-shine" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.5" /><stop offset="0.3" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <ellipse cx={cx} cy={40 + h + 6} rx={botW * 0.7} ry={8} fill="black" opacity={0.12} />
      <g clipPath="url(#glass-clip)">
        <AnimatePresence>
          {liquid && (
            <motion.rect key={`liq-${liquid.id}`} x={x0 - 4} width={topW + 8} y={40 + h * 0.12} height={h} fill={liquid.visual.color}
              initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} exit={{ opacity: 0 }} style={{ transformOrigin: `0px ${40 + h}px`, transformBox: 'view-box' }}
              transition={reduced ? { duration: 0.15 } : { duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {ice && Array.from({ length: 3 * Math.max(1, ice.quantity) }).map((_, i) => {
            const r = rng(i + 3);
            const cxI = x0 + topW * (0.2 + r() * 0.6);
            const cyI = 40 + h * (0.18 + (i % 4) * 0.12);
            return (
              <motion.rect key={`ice-${i}`} x={cxI - 13} y={cyI} width={26} height={24} rx={6} fill="#ffffff" opacity={0.45} stroke="#ffffff" strokeOpacity={0.7}
                initial={{ y: -120, rotate: 30 }} animate={{ y: 0, rotate: (r() - 0.5) * 30 }} exit={{ opacity: 0, y: -60 }} transition={reduced ? { duration: 0.1 } : { ...springs.bouncy, delay: i * 0.06 }} />
            );
          })}
        </AnimatePresence>
      </g>
      <path d={glass} fill="url(#glass-shine)" stroke="#d9cfc4" strokeWidth={2.5} />
      {/* straw */}
      <motion.g animate={{ rotate: Math.sin(angle) * 4 }} style={{ transformOrigin: `${cx}px ${40 + h}px` }}>
        <rect x={cx + topW * 0.18} y={-10} width={9} height={h * 0.9} rx={4.5} fill="var(--brand)" />
      </motion.g>
      <AnimatePresence>
        {cream && (
          <motion.path key="cream" d={`M${x0 - 4},44 C${x0},${8} ${cx - 30},${-14} ${cx},${-6} C${cx + 30},${-14} ${x0 + topW},${8} ${x0 + topW + 4},44 Z`} fill={cream.visual.color} stroke={cream.visual.accent} strokeWidth={2}
            initial={{ scale: 0.2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0, y: -30 }} style={{ transformOrigin: `${cx}px 44px` }} transition={pop} />
        )}
        {drizzles.map((d) => (
          <motion.path key={`dr-${d.id}`} d={`M${x0 + 6},30 Q${cx - 30},${cream ? -2 : 46} ${cx},20 T${x0 + topW - 6},28`} fill="none" stroke={d.visual.color} strokeWidth={5} strokeLinecap="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} exit={{ opacity: 0 }} transition={reduced ? { duration: 0.1 } : { duration: 0.6 }} />
        ))}
        {scatter.flatMap((s) => Array.from({ length: 10 * Math.max(1, s.quantity) }).map((_, i) => {
          const r = rng(i + (typeof s.id === 'number' ? s.id : 9));
          return (
            <motion.circle key={`sc-${s.id}-${i}`} cx={x0 + 14 + r() * (topW - 28)} cy={(cream ? 6 : 38) + r() * 22} r={2 + r() * 2.5} fill={s.visual.color}
              initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={reduced ? { duration: 0.1 } : { ...springs.bouncy, delay: i * 0.02 }} />
          );
        }))}
      </AnimatePresence>
    </svg>
  );
}

// ── Plate (fries, sides) ───────────────────────────────────────────────────────────────

function PlateView({ layers, width, reduced, angle, tilt }: { layers: VisualLayer[]; width: number; reduced: boolean; angle: number; tilt: number }) {
  const W = width + PAD * 2 + 40;
  const cx = W / 2;
  const plateRy = width * 0.5 * Math.max(0.28, tilt);
  const cy = width * 0.62;
  const H = cy + plateRy + 24;
  const enter = (i: number) => (reduced ? { duration: 0.1 } : { ...springs.bouncy, delay: i * 0.015 });

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} className="mx-auto block" style={{ maxWidth: W }}>
      <ellipse cx={cx} cy={cy + 6} rx={width * 0.56} ry={plateRy} fill="black" opacity={0.12} />
      <ellipse cx={cx} cy={cy} rx={width * 0.55} ry={plateRy} fill="#fdfbf8" stroke="#e9e1d6" strokeWidth={3} />
      <ellipse cx={cx} cy={cy - 2} rx={width * 0.42} ry={plateRy * 0.74} fill="#f6f0e8" />
      <AnimatePresence>
        {layers.flatMap((l, li) => {
          const v = l.visual;
          const r = rng((typeof l.id === 'number' ? l.id : 5) * 7);
          if (v.shape === 'fries') {
            return Array.from({ length: 26 }).map((_, i) => {
              const a = r() * Math.PI * 2 + angle;
              const d = Math.sqrt(r()) * width * 0.3;
              const x = cx + Math.cos(a) * d;
              const y = cy - 10 - Math.sin(a) * d * tilt - r() * 26;
              return (
                <motion.rect key={`f-${l.id}-${i}`} x={x - 5} y={y - 34} width={10} height={58} rx={3} fill={i % 3 ? v.color : v.accent}
                  initial={{ y: -140, rotate: 0, opacity: 0 }} animate={{ y: 0, rotate: (r() - 0.5) * 80, opacity: 1 }} exit={{ opacity: 0, y: -50 }}
                  style={{ transformOrigin: `${x}px ${y}px` }} transition={enter(i)} />
              );
            });
          }
          if (v.shape === 'sauce') {
            const pts = Array.from({ length: 7 }).map((_, i) => `${cx - width * 0.3 + i * width * 0.1},${cy - 40 + (i % 2 ? -14 : 12) - li * 6}`);
            return [<motion.path key={`s-${l.id}`} d={`M${pts.join(' L')}`} fill="none" stroke={v.color} strokeWidth={9 + (l.quantity - 1) * 4} strokeLinecap="round" strokeLinejoin="round"
              initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 0.95 }} exit={{ opacity: 0 }} transition={reduced ? { duration: 0.1 } : { duration: 0.7 }} />];
          }
          // toppings / generic pieces scattered over the pile
          return Array.from({ length: 12 * Math.max(1, l.quantity) }).map((_, i) => {
            const a = r() * Math.PI * 2 + angle;
            const d = Math.sqrt(r()) * width * 0.28;
            return (
              <motion.circle key={`t-${l.id}-${i}`} cx={cx + Math.cos(a) * d} cy={cy - 46 - Math.sin(a) * d * tilt - r() * 18} r={3 + r() * 3} fill={i % 2 ? v.color : (v.accent ?? v.color)}
                initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={enter(i)} />
            );
          });
        })}
      </AnimatePresence>
    </svg>
  );
}

// ── Wrap (cut cross-section) ───────────────────────────────────────────────────────────

function WrapView({ layers, width, reduced, angle }: { layers: VisualLayer[]; width: number; reduced: boolean; angle: number }) {
  const W = width + PAD * 2 + 40;
  const R = width * 0.36;
  const cx = W / 2;
  const cy = R + 34;
  const tortilla = layers.find((l) => l.visual.shape === 'tortilla');
  const fillings = layers.filter((l) => l.visual.shape !== 'tortilla');
  const units = fillings.reduce((s, l) => s + Math.max(1, l.quantity) * Math.max(4, l.visual.height ?? 8), 0) || 1;
  const inner = R * 0.86;
  let yCursor = cy + inner;
  const rot = (Math.sin(angle) * 18).toFixed(1);

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${cy + R + 30}`} className="mx-auto block" style={{ maxWidth: W }}>
      <defs><clipPath id="wrap-inner"><circle cx={cx} cy={cy} r={inner} /></clipPath></defs>
      <ellipse cx={cx} cy={cy + R + 12} rx={R * 1.4} ry={12} fill="black" opacity={0.12} />
      <g transform={`rotate(${rot} ${cx} ${cy})`}>
        {/* body of the wrap behind the cut */}
        <path d={`M${cx - R * 0.2},${cy - R} L${cx + R * 1.5},${cy - R * 0.7} A${R * 0.4},${R} 0 0 1 ${cx + R * 1.5},${cy + R * 1.0} L${cx - R * 0.2},${cy + R} Z`} fill={shade(tortilla?.visual.color ?? '#EED9A8', -0.08)} />
        <circle cx={cx} cy={cy} r={R} fill={tortilla?.visual.color ?? '#EED9A8'} />
        <g clipPath="url(#wrap-inner)">
          <circle cx={cx} cy={cy} r={inner} fill="#f5ead5" />
          <AnimatePresence initial={false}>
            {fillings.map((l) => {
              const hBand = (Math.max(1, l.quantity) * Math.max(4, l.visual.height ?? 8) / units) * inner * 2;
              yCursor -= hBand;
              return (
                <motion.rect key={l.id} x={cx - inner} width={inner * 2} fill={l.visual.color} initial={{ opacity: 0, y: yCursor - 40, height: hBand }}
                  animate={{ opacity: 1, y: yCursor, height: hBand }} exit={{ opacity: 0 }} transition={reduced ? { duration: 0.12 } : springs.layer} />
              );
            })}
          </AnimatePresence>
        </g>
        <circle cx={cx} cy={cy} r={inner} fill="none" stroke={shade(tortilla?.visual.color ?? '#EED9A8', -0.12)} strokeWidth={4} />
      </g>
    </svg>
  );
}

// ── Radial (pizza) and bowl (salad) ────────────────────────────────────────────────────

function RadialView({ layers, width, reduced, angle, tilt, bowl }: { layers: VisualLayer[]; width: number; reduced: boolean; angle: number; tilt: number; bowl: boolean }) {
  const W = width + PAD * 2 + 40;
  const cx = W / 2;
  const rx = width * 0.5;
  const ry = rx * Math.max(0.3, tilt * 1.2);
  const cy = ry + 40;
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${cy + ry + 40}`} className="mx-auto block" style={{ maxWidth: W }}>
      <ellipse cx={cx} cy={cy + 10} rx={rx * 1.05} ry={ry} fill="black" opacity={0.12} />
      {bowl
        ? <path d={`M${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy} L${cx + rx * 0.7},${cy + ry * 1.3} A${rx * 0.7},${ry * 0.5} 0 0 1 ${cx - rx * 0.7},${cy + ry * 1.3} Z`} fill="#f2ece4" stroke="#ddd2c4" strokeWidth={3} />
        : null}
      <AnimatePresence>
        {layers.map((l, li) => {
          const v = l.visual;
          if (v.shape === 'pizza_base' || li === 0) {
            return <motion.ellipse key={l.id} cx={cx} cy={cy} rx={rx} ry={ry} fill={v.color} stroke={v.accent} strokeWidth={10} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={springs.soft} />;
          }
          if (v.shape === 'sauce' || v.shape === 'melted_cheese' || v.shape === 'cheese_slice') {
            return <motion.ellipse key={l.id} cx={cx} cy={cy} rx={rx * 0.86} ry={ry * 0.86} fill={v.color} opacity={0.92} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={reduced ? { duration: 0.1 } : springs.soft} />;
          }
          const r = rng((typeof l.id === 'number' ? l.id : 3) * 11);
          return (
            <motion.g key={l.id} exit={{ opacity: 0 }}>
              {Array.from({ length: 9 * Math.max(1, l.quantity) }).map((_, i) => {
                const a = r() * Math.PI * 2 + angle;
                const d = Math.sqrt(r()) * 0.8;
                return <motion.circle key={i} cx={cx + Math.cos(a) * rx * d} cy={cy + Math.sin(a) * ry * d} r={rx * 0.06} fill={i % 2 ? v.color : (v.accent ?? v.color)}
                  initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={reduced ? { duration: 0.1 } : { ...springs.bouncy, delay: i * 0.02 }} />;
              })}
            </motion.g>
          );
        })}
      </AnimatePresence>
    </svg>
  );
}

/** Adapter: server/engine `Layer` objects → VisualLayer. */
export function toVisualLayers(layers: { option_id?: number; name: string; quantity: number; visual: Visual; animation?: AnimationConfig | null }[]): VisualLayer[] {
  return layers.map((l, i) => ({ id: l.option_id ?? i, name: l.name, quantity: l.quantity, visual: l.visual, animation: l.animation }));
}
