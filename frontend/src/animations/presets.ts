import type { TargetAndTransition, Transition } from 'motion/react';
import type { AnimationConfig, AnimationPreset } from '@/types/api';

/**
 * Reusable motion vocabulary. Ingredient animations are chosen by the admin as structured data
 * ({preset, duration, delay, intensity}) and mapped here to transform/opacity-only keyframes
 * (cheap on phones). Nothing user-supplied is ever executed.
 */

export const springs = {
  layer: { type: 'spring', stiffness: 520, damping: 34, mass: 0.9 } satisfies Transition,
  soft: { type: 'spring', stiffness: 260, damping: 26 } satisfies Transition,
  snappy: { type: 'spring', stiffness: 700, damping: 40 } satisfies Transition,
  bouncy: { type: 'spring', stiffness: 420, damping: 14 } satisfies Transition,
};

export const fadeUp = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0, transition: springs.soft },
  exit: { opacity: 0, y: -8, transition: { duration: 0.15 } },
};

export const page = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } },
  exit: { opacity: 0, transition: { duration: 0.12 } },
};

export interface LayerMotion {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
  transition: Transition;
}

/**
 * Enter/exit keyframes for an ingredient layer. `dir` flips horizontal motion in RTL.
 * Entering: the ingredient arrives from above (or the side) and settles with a spring.
 * Leaving: it lifts up, tilts and fades while the stack compresses (layout animation).
 */
export function layerMotion(cfg: AnimationConfig | null | undefined, reduced: boolean, dir: 1 | -1 = 1): LayerMotion {
  if (reduced) {
    return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.12 } };
  }
  const preset: AnimationPreset = cfg?.preset ?? 'drop';
  const k = Math.max(0.2, Math.min(2, cfg?.intensity ?? 1));
  const delay = cfg?.delay ?? 0;
  const base: Transition = { ...springs.layer, delay };
  const exit: TargetAndTransition = { opacity: 0, y: -90 * k, rotate: 8 * k * dir, scale: 0.92, transition: { duration: 0.28, ease: 'easeIn' } };

  const map: Record<AnimationPreset, Omit<LayerMotion, 'exit'>> = {
    drop: { initial: { opacity: 0, y: -160 * k, rotate: -4 * dir }, animate: { opacity: 1, y: 0, rotate: 0 }, transition: base },
    slide: { initial: { opacity: 0, x: 180 * k * dir }, animate: { opacity: 1, x: 0 }, transition: base },
    pop: { initial: { opacity: 0, scale: 0.4 }, animate: { opacity: 1, scale: 1 }, transition: { ...springs.bouncy, delay } },
    bounce: { initial: { opacity: 0, y: -120 * k }, animate: { opacity: 1, y: 0 }, transition: { ...springs.bouncy, delay } },
    fade: { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: (cfg?.duration ?? 0.35), delay } },
    rotate: { initial: { opacity: 0, rotate: -90 * k * dir, y: -60 }, animate: { opacity: 1, rotate: 0, y: 0 }, transition: base },
    scale: { initial: { opacity: 0, scaleX: 0.2 }, animate: { opacity: 1, scaleX: 1 }, transition: base },
    float: { initial: { opacity: 0, y: -60 * k, x: -20 * dir }, animate: { opacity: 1, y: 0, x: 0 }, transition: { ...springs.soft, delay } },
    shake: { initial: { opacity: 0, y: -100 * k }, animate: { opacity: 1, y: 0, x: [0, -6 * k, 6 * k, -3 * k, 0] }, transition: { ...base, x: { duration: 0.4, delay: 0.25 + delay } } },
    flip: { initial: { opacity: 0, rotateX: 180, y: -100 * k }, animate: { opacity: 1, rotateX: 0, y: 0 }, transition: base },
    spring: { initial: { opacity: 0, y: -140 * k, scaleY: 1.3 }, animate: { opacity: 1, y: 0, scaleY: 1 }, transition: { ...springs.bouncy, delay } },
  };

  return { ...map[preset], exit };
}

/** Respect the OS reduced-motion setting and cheap devices (low core count). */
export function prefersLightMotion(): boolean {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 2;
  return reduce || lowEnd;
}
