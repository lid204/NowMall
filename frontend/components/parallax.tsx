"use client";

// NowMall pointer-motion helpers — desktop-only hover parallax + magnetic CTA.
// Design constraints:
// - No refs held across render (react-hooks/refs safe): handlers resolve their
//   target from the event (`currentTarget` / `[data-parallax]` child).
// - No global listeners — bindings attach to the element itself, so cleanup is
//   automatic on unmount; nothing to leak.
// - Disabled entirely for coarse/touch pointers and prefers-reduced-motion.
// - Only element.style.transform is touched (compositor-friendly), never
//   width/height/top/left.

import { useCallback, type MouseEvent as ReactMouseEvent } from "react";

function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  // hover:hover + pointer:fine ⇒ real mouse/trackpad, not touch.
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/**
 * Image hover parallax. Spread `containerProps` on a container and mark the
 * moving element with `data-parallax` (usually the <img>):
 *
 *   <Link {...parallax.containerProps}>
 *     <img data-parallax ... />
 *   </Link>
 *
 * Target drifts up to ±`max`px opposite the cursor with a subtle `scale`.
 */
export function useParallax(max = 5, scale = 1.04) {
  const onMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      if (!motionAllowed()) return;
      const el = e.currentTarget.querySelector<HTMLElement>("[data-parallax]");
      if (el == null) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      const x = Math.max(-max, Math.min(max, -nx * max));
      const y = Math.max(-max, Math.min(max, -ny * max));
      el.style.transitionDuration = "120ms";
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${scale})`;
    },
    [max, scale],
  );

  const onMouseLeave = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    const el = e.currentTarget.querySelector<HTMLElement>("[data-parallax]");
    if (el == null) return;
    el.style.removeProperty("transform");
    el.style.removeProperty("transition-duration");
  }, []);

  return { onMouseMove, onMouseLeave } as const;
}

/**
 * Magnetic pull for an important CTA: the bound element itself shifts up to
 * ±`max` px toward the cursor (keep ≤ 5px). Desktop-only, reduced-motion-safe.
 *
 *   const mag = useMagnetic(4);
 *   <div {...mag}> …button… </div>
 */
export function useMagnetic(max = 4) {
  const onMouseMove = useCallback(
    (e: ReactMouseEvent<HTMLElement>) => {
      if (!motionAllowed()) return;
      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      el.style.transform = `translate3d(${(nx * max).toFixed(2)}px, ${(ny * max).toFixed(2)}px, 0)`;
    },
    [max],
  );

  const onMouseLeave = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    e.currentTarget.style.removeProperty("transform");
  }, []);

  return { onMouseMove, onMouseLeave } as const;
}
