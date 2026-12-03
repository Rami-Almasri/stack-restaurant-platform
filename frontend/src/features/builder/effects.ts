/**
 * Small, dependency-free celebratory effects. Both respect reduced motion and clean up after
 * themselves; neither blocks interaction (pointer-events: none).
 */
function reduced(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/** Fly a snapshot of an element to the cart button, then bump. */
export function flyToCart(source: HTMLElement | null): Promise<void> {
  const target = document.getElementById('cart-button');
  if (!source || !target || reduced()) return Promise.resolve();
  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const ghost = source.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, {
    position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
    margin: '0', zIndex: '80', pointerEvents: 'none', transformOrigin: 'center', willChange: 'transform, opacity',
  });
  document.body.appendChild(ghost);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const anim = ghost.animate(
    [
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.35 - 60}px) scale(0.45) rotate(-8deg)`, opacity: 0.95, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.08)`, opacity: 0.2 },
    ],
    { duration: 720, easing: 'cubic-bezier(0.5, 0, 0.75, 0.6)' },
  );
  return anim.finished.then(() => ghost.remove(), () => ghost.remove());
}

/** One short confetti burst (used once: first custom meal / order success). */
export function confetti(origin?: { x: number; y: number }): void {
  if (reduced()) return;
  const colors = ['#E8590C', '#F5B83D', '#7CB342', '#E53935', '#FFFFFF'];
  const x0 = origin?.x ?? window.innerWidth / 2;
  const y0 = origin?.y ?? window.innerHeight / 3;
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('i');
    const size = 6 + Math.random() * 6;
    Object.assign(p.style, {
      position: 'fixed', left: `${x0}px`, top: `${y0}px`, width: `${size}px`, height: `${size * 0.45}px`,
      background: colors[i % colors.length], borderRadius: '2px', zIndex: '90', pointerEvents: 'none',
    });
    document.body.appendChild(p);
    const angle = Math.random() * Math.PI * 2;
    const speed = 120 + Math.random() * 260;
    const dx = Math.cos(angle) * speed;
    const dy = Math.sin(angle) * speed - 160;
    p.animate(
      [
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy + 420}px) rotate(${Math.random() * 720}deg)`, opacity: 0 },
      ],
      { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' },
    ).finished.then(() => p.remove(), () => p.remove());
  }
}
