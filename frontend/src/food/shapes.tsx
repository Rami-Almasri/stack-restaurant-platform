import type { ReactNode } from 'react';
import type { Shape } from '@/types/api';

/**
 * Procedural SVG ingredient renderer.
 *
 * Every layer is drawn as a slice of a cylinder seen from above at a tilt `k` (ellipse ratio).
 * Surface details are placed by polar angle θ; the current turntable `angle` is added to θ, so
 * dragging spins details around the stack — a convincing 3D turn without WebGL. Details on the
 * back half (sin < 0) are dimmed/hidden so depth reads correctly.
 */

export interface DrawParams {
  shape: Shape;
  w: number;          // diameter (px)
  t: number;          // thickness (px)
  k: number;          // tilt: ellipse ry/rx (0.18 flat … 0.55 steep)
  angle: number;      // turntable rotation (radians)
  color: string;
  accent: string;
  seed: number;
  part?: 'base' | 'crown'; // split shapes (bun / bread)
  pattern?: 'none' | 'seeds' | 'grill' | 'dots';
}

export const PAD = 14; // room for drips / crown overhang

/** Deterministic pseudo-random sequence (stable details per ingredient). */
export function rng(seed: number): () => number {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

/** Height of the SVG box for a layer. */
export function boxHeight(p: Pick<DrawParams, 'w' | 't' | 'k' | 'shape' | 'part'>): number {
  const ry = (p.w / 2) * p.k;
  const crown = p.part === 'crown' ? p.t * 1.9 : 0;
  return Math.ceil(p.t + ry * 2 + PAD * 2 + crown);
}

export function drawLayer(p: DrawParams): ReactNode {
  const W = p.w + PAD * 2;
  const rx = p.w / 2;
  const ry = rx * p.k;
  const crown = p.part === 'crown' ? p.t * 1.9 : 0;
  const cx = W / 2;
  const top = PAD + ry + crown; // y of the top face centre
  const ctx: Ctx = { ...p, W, rx, ry, cx, top, rand: rng(p.seed) };

  switch (p.shape) {
    case 'bun':
    case 'bun_top':
    case 'bun_bottom':
      return p.part === 'crown' || p.shape === 'bun_top' ? bunCrown(ctx) : bunBase(ctx);
    case 'bread':
    case 'bread_slice':
      return bread(ctx);
    case 'patty': return patty(ctx);
    case 'chicken_fillet': return chicken(ctx);
    case 'crispy_chicken': return crispy(ctx);
    case 'cheese_slice':
    case 'melted_cheese': return cheese(ctx);
    case 'lettuce':
    case 'bowl_leaf': return lettuce(ctx);
    case 'tomato': return discs(ctx, 3, 0.36, true);
    case 'onion': return rings(ctx, 4, 0.3);
    case 'pickles': return discs(ctx, 5, 0.24, false);
    case 'jalapeno': return rings(ctx, 6, 0.18);
    case 'sauce': return sauce(ctx);
    case 'bacon': return bacon(ctx);
    case 'avocado': return blob(ctx, 0.88, true);
    case 'mushroom': return mushrooms(ctx);
    case 'egg': return egg(ctx);
    case 'tortilla': return cylinder(ctx, shade(p.color, -0.08));
    default: return cylinder(ctx, p.accent);
  }
}

interface Ctx extends DrawParams { W: number; rx: number; ry: number; cx: number; top: number; rand: () => number }

/** Point on the top face at polar (θ, r∈0..1) after turntable rotation. */
function at(c: Ctx, theta: number, r: number): { x: number; y: number; front: number } {
  const a = theta + c.angle;
  return { x: c.cx + Math.cos(a) * c.rx * r, y: c.top + Math.sin(a) * c.ry * r, front: Math.sin(a) };
}

function sidePath(c: Ctx, t = c.t): string {
  const { cx, rx, ry, top } = c;
  return `M${cx - rx},${top} L${cx - rx},${top + t} A${rx},${ry} 0 0 0 ${cx + rx},${top + t} L${cx + rx},${top} A${rx},${ry} 0 0 1 ${cx - rx},${top} Z`;
}

function cylinder(c: Ctx, side: string, topFill?: string): ReactNode {
  return (
    <>
      <path d={sidePath(c)} fill={side} />
      <ellipse cx={c.cx} cy={c.top} rx={c.rx} ry={c.ry} fill={topFill ?? c.color} />
    </>
  );
}

/** Irregular outline around the ellipse (lettuce ruffles, crispy coating, avocado mash). */
function wobbly(c: Ctx, scale: number, amp: number, freq: number, yShift = 0): string {
  const pts: string[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const th = (i / n) * Math.PI * 2;
    const r = scale * (1 + amp * Math.sin(th * freq + c.seed + c.angle * freq * 0.5) + amp * 0.5 * Math.sin(th * (freq + 3) + c.seed * 2));
    const a = th + c.angle;
    pts.push(`${(c.cx + Math.cos(a) * c.rx * r).toFixed(1)},${(c.top + yShift + Math.sin(a) * c.ry * r).toFixed(1)}`);
  }
  return `M${pts.join(' L')} Z`;
}

function bunBase(c: Ctx): ReactNode {
  return (
    <>
      <path d={sidePath(c)} fill={c.accent} />
      <ellipse cx={c.cx} cy={c.top} rx={c.rx} ry={c.ry} fill={shade(c.color, 0.16)} />
      <ellipse cx={c.cx} cy={c.top} rx={c.rx * 0.82} ry={c.ry * 0.78} fill={shade(c.color, 0.24)} opacity={0.7} />
    </>
  );
}

function bunCrown(c: Ctx): ReactNode {
  const { cx, rx, ry, top, t } = c;
  const domeH = t * 1.9 + ry;
  const base = top + t * 0.35;
  const seeds: ReactNode[] = [];
  const r = rng(c.seed + 7);
  for (let i = 0; i < 22; i++) {
    const th = r() * Math.PI * 2 + c.angle;
    const h = 0.25 + r() * 0.65; // height on dome
    const front = Math.sin(th);
    if (front < -0.15) continue;
    const ringR = Math.sqrt(1 - h * h);
    const x = cx + Math.cos(th) * rx * ringR * 0.96;
    const y = base - domeH * h + Math.sin(th) * ry * ringR;
    seeds.push(<ellipse key={i} cx={x} cy={y} rx={2.6} ry={1.4} transform={`rotate(${Math.cos(th) * 40} ${x} ${y})`} fill="#FFF6DD" opacity={0.55 + front * 0.45} />);
  }
  const sesame = c.pattern === 'seeds' ? seeds : null;
  return (
    <>
      <path d={`M${cx - rx},${base} A${rx},${ry} 0 0 0 ${cx + rx},${base} L${cx + rx},${base - 2} C${cx + rx},${base - domeH * 1.25} ${cx - rx},${base - domeH * 1.25} ${cx - rx},${base - 2} Z`} fill={c.color} />
      <path d={`M${cx - rx},${base} A${rx},${ry} 0 0 0 ${cx + rx},${base}`} fill="none" stroke={c.accent} strokeWidth={t * 0.55} strokeLinecap="round" />
      <ellipse cx={cx - rx * 0.32} cy={base - domeH * 0.62} rx={rx * 0.3} ry={domeH * 0.18} fill="#fff" opacity={0.22} />
      {sesame}
    </>
  );
}

function bread(c: Ctx): ReactNode {
  return (
    <>
      <path d={sidePath(c)} fill={c.accent} />
      <ellipse cx={c.cx} cy={c.top} rx={c.rx} ry={c.ry} fill={c.part === 'crown' ? shade(c.color, -0.05) : shade(c.color, 0.12)} />
      {c.part !== 'crown' && <ellipse cx={c.cx} cy={c.top} rx={c.rx * 0.86} ry={c.ry * 0.84} fill={shade(c.color, 0.2)} />}
    </>
  );
}

function patty(c: Ctx): ReactNode {
  const specks: ReactNode[] = [];
  for (let i = 0; i < 26; i++) {
    const p = at(c, c.rand() * Math.PI * 2, Math.sqrt(c.rand()) * 0.92);
    specks.push(<circle key={i} cx={p.x} cy={p.y} r={1 + c.rand() * 1.6} fill={shade(c.accent, -0.05)} opacity={0.7} />);
  }
  return (
    <>
      <path d={sidePath(c)} fill={c.accent} />
      <path d={wobbly(c, 1, 0.025, 9)} fill={c.color} />
      {specks}
      <ellipse cx={c.cx - c.rx * 0.25} cy={c.top - c.ry * 0.3} rx={c.rx * 0.35} ry={c.ry * 0.25} fill="#fff" opacity={0.07} />
    </>
  );
}

function chicken(c: Ctx): ReactNode {
  const marks: ReactNode[] = [];
  for (let i = -2; i <= 2; i++) {
    const a = at(c, Math.PI * 0.75, 0.9);
    const b = at(c, -Math.PI * 0.25, 0.9);
    const off = i * c.rx * 0.22;
    marks.push(<line key={i} x1={a.x + off} y1={a.y} x2={b.x + off} y2={b.y} stroke={c.accent} strokeWidth={3} strokeLinecap="round" opacity={0.55} />);
  }
  return (
    <>
      <path d={sidePath(c)} fill={c.accent} />
      <path d={wobbly(c, 1, 0.05, 3)} fill={c.color} />
      <g clipPath="none">{marks}</g>
    </>
  );
}

function crispy(c: Ctx): ReactNode {
  const crumbs: ReactNode[] = [];
  for (let i = 0; i < 34; i++) {
    const p = at(c, c.rand() * Math.PI * 2, Math.sqrt(c.rand()));
    crumbs.push(<circle key={i} cx={p.x} cy={p.y} r={1.2 + c.rand() * 2.2} fill={shade(c.color, 0.12)} />);
  }
  return (
    <>
      <path d={wobbly(c, 1.04, 0.06, 11, c.t)} fill={c.accent} />
      <path d={sidePath(c)} fill={c.accent} />
      <path d={wobbly(c, 1.04, 0.06, 11)} fill={c.color} />
      {crumbs}
    </>
  );
}

/** A square slice rotated with the turntable, with drips over the front corners. */
function cheese(c: Ctx): ReactNode {
  const R = 1.18;
  const corners = [0, 1, 2, 3].map((i) => at(c, Math.PI / 4 + (i * Math.PI) / 2, R));
  const drips = corners.filter((p) => p.front > 0.2).map((p, i) => (
    <path key={i} d={`M${p.x - 7},${p.y} Q${p.x},${p.y + 14 + c.t * 2} ${p.x + 7},${p.y} Z`} fill={c.color} />
  ));
  const d = `M${corners.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L')} Z`;
  const edge = `M${corners.map((p) => `${p.x.toFixed(1)},${(p.y + c.t).toFixed(1)}`).join(' L')} Z`;
  return (
    <>
      <path d={edge} fill={c.accent} />
      {drips}
      <path d={d} fill={c.color} strokeLinejoin="round" stroke={c.color} strokeWidth={6} />
      <ellipse cx={c.cx - c.rx * 0.2} cy={c.top - c.ry * 0.2} rx={c.rx * 0.3} ry={c.ry * 0.25} fill="#fff" opacity={0.18} />
    </>
  );
}

function lettuce(c: Ctx): ReactNode {
  const veins: ReactNode[] = [];
  for (let i = 0; i < 7; i++) {
    const a = at(c, (i / 7) * Math.PI * 2, 0.15);
    const b = at(c, (i / 7) * Math.PI * 2, 0.95);
    veins.push(<line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={shade(c.color, 0.22)} strokeWidth={1.5} opacity={0.6} />);
  }
  return (
    <>
      <path d={wobbly(c, 1.08, 0.07, 14, c.t)} fill={c.accent} />
      <path d={wobbly(c, 1.08, 0.07, 14)} fill={c.color} />
      {veins}
    </>
  );
}

function discs(c: Ctx, n: number, size: number, seeds: boolean): ReactNode {
  const items: { x: number; y: number; front: number; key: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p = at(c, (i / n) * Math.PI * 2 + c.seed, n <= 3 ? 0.48 : 0.58);
    items.push({ ...p, key: i });
  }
  items.sort((a, b) => a.front - b.front); // back to front
  const dr = c.rx * size;
  return (
    <>
      {items.map((p) => (
        <g key={p.key}>
          <ellipse cx={p.x} cy={p.y + c.t} rx={dr} ry={dr * c.k * 1.6} fill={c.accent} />
          <ellipse cx={p.x} cy={p.y} rx={dr} ry={dr * c.k * 1.6} fill={c.color} />
          {seeds && <ellipse cx={p.x} cy={p.y} rx={dr * 0.6} ry={dr * c.k} fill={shade(c.color, 0.18)} />}
          {seeds && [0, 1, 2, 3, 4].map((s) => (
            <ellipse key={s} cx={p.x + Math.cos(s * 1.25 + c.angle) * dr * 0.38} cy={p.y + Math.sin(s * 1.25 + c.angle) * dr * c.k * 0.9} rx={1.8} ry={1.2} fill="#FFE8A3" />
          ))}
          {!seeds && <circle cx={p.x} cy={p.y} r={dr * 0.35} fill={shade(c.color, 0.15)} opacity={0.8} />}
        </g>
      ))}
    </>
  );
}

function rings(c: Ctx, n: number, size: number): ReactNode {
  const out: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const p = at(c, (i / n) * Math.PI * 2 + c.seed * 0.7, 0.52 + (i % 2) * 0.18);
    const r = c.rx * size * (0.85 + (i % 3) * 0.12);
    out.push(
      <g key={i} opacity={0.75 + p.front * 0.25}>
        <ellipse cx={p.x} cy={p.y} rx={r} ry={r * c.k * 1.5} fill="none" stroke={c.accent} strokeWidth={3.2} />
        <ellipse cx={p.x} cy={p.y} rx={r * 0.72} ry={r * c.k * 1.08} fill="none" stroke={c.color} strokeWidth={2.4} />
      </g>,
    );
  }
  return <>{out}</>;
}

function sauce(c: Ctx): ReactNode {
  const drips = [0.15, 0.5, 0.85].map((f, i) => {
    const p = at(c, Math.PI * (0.15 + f * 0.7), 0.9);
    if (p.front < 0.1) return null;
    const len = 6 + ((c.seed + i * 5) % 9);
    return <path key={i} d={`M${p.x - 5},${p.y} Q${p.x - 4},${p.y + len} ${p.x},${p.y + len + 3} Q${p.x + 4},${p.y + len} ${p.x + 5},${p.y} Z`} fill={c.color} />;
  });
  return (
    <>
      {drips}
      <path d={wobbly(c, 0.92, 0.05, 6)} fill={c.color} />
      <path d={wobbly(c, 0.6, 0.08, 4, -c.ry * 0.15)} fill="#fff" opacity={0.18} />
    </>
  );
}

function bacon(c: Ctx): ReactNode {
  const strips: ReactNode[] = [];
  for (let s = 0; s < 3; s++) {
    const off = (s - 1) * 0.42;
    const pts: string[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16 * 2 - 1; // -1..1 along strip
      const wave = Math.sin(i * 1.2 + s + c.seed) * 0.08;
      // strip runs along a rotated axis on the top face
      const ax = c.angle + 0.6;
      const x = c.cx + (Math.cos(ax) * u * 1.02 - Math.sin(ax) * (off + wave)) * c.rx;
      const y = c.top + (Math.sin(ax) * u * 1.02 + Math.cos(ax) * (off + wave)) * c.ry;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const d = `M${pts.join(' L')}`;
    strips.push(
      <g key={s}>
        <path d={d} stroke={c.accent} strokeWidth={c.rx * 0.2 + 3} fill="none" strokeLinecap="round" transform={`translate(0 ${c.t * 0.8})`} />
        <path d={d} stroke={c.color} strokeWidth={c.rx * 0.2} fill="none" strokeLinecap="round" />
        <path d={d} stroke="#F6C6B0" strokeWidth={c.rx * 0.045} fill="none" strokeLinecap="round" opacity={0.85} />
      </g>,
    );
  }
  return <>{strips}</>;
}

function blob(c: Ctx, scale: number, center: boolean): ReactNode {
  return (
    <>
      <path d={wobbly(c, scale, 0.08, 7, c.t)} fill={c.accent} />
      <path d={wobbly(c, scale, 0.08, 7)} fill={c.color} />
      {center && <path d={wobbly(c, scale * 0.55, 0.12, 5)} fill={shade(c.color, 0.18)} />}
    </>
  );
}

function mushrooms(c: Ctx): ReactNode {
  const out: ReactNode[] = [];
  for (let i = 0; i < 7; i++) {
    const p = at(c, (i / 7) * Math.PI * 2 + c.seed, 0.25 + (i % 3) * 0.28);
    const r = c.rx * 0.2;
    out.push(
      <g key={i} transform={`translate(${p.x} ${p.y})`}>
        <path d={`M${-r},0 A${r},${r * 0.75} 0 0 1 ${r},0 Z`} fill={c.color} />
        <rect x={-r * 0.25} y={0} width={r * 0.5} height={r * 0.55} rx={2} fill={shade(c.color, 0.35)} />
        <path d={`M${-r},0 A${r},${r * 0.75} 0 0 1 ${r},0`} fill="none" stroke={c.accent} strokeWidth={2} />
      </g>,
    );
  }
  return <>{out}</>;
}

function egg(c: Ctx): ReactNode {
  const yolk = at(c, 0.8, 0.22);
  return (
    <>
      <path d={wobbly(c, 0.95, 0.09, 5, c.t * 0.6)} fill={shade(c.color, -0.08)} />
      <path d={wobbly(c, 0.95, 0.09, 5)} fill={c.color} />
      <ellipse cx={yolk.x} cy={yolk.y - 2} rx={c.rx * 0.28} ry={c.rx * 0.28 * (c.k + 0.35)} fill={c.accent} />
      <ellipse cx={yolk.x - 4} cy={yolk.y - 5} rx={c.rx * 0.08} ry={c.rx * 0.05} fill="#fff" opacity={0.6} />
    </>
  );
}
