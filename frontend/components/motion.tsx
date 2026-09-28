"use client";

// NowMall lightweight motion system — CSS-driven, no animation library.
// - Reveal: scroll-triggered entrance (opacity/translate/scale), once.
// - All motion respects prefers-reduced-motion (renders visible, no animation).
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "./ui";

type RevealVariant = "up" | "fade" | "scale" | "mask";

const VARIANT_CLASS: Record<RevealVariant, string> = {
  up: "nm-reveal-up",
  fade: "nm-reveal-fade",
  scale: "nm-reveal-scale",
  mask: "nm-reveal-mask",
};

export function Reveal({
  children,
  className,
  variant = "up",
  delay = 0,
  label,
}: {
  children: ReactNode;
  className?: string;
  variant?: RevealVariant;
  /** Stagger delay in ms. */
  delay?: number;
  /** Accessible label — renders role="region" when set. */
  label?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (el == null) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(true);
      return undefined;
    }
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const style: CSSProperties | undefined =
    visible && delay > 0 ? { transitionDelay: `${delay}ms` } : undefined;

  return (
    <div
      ref={ref}
      role={label != null ? "region" : undefined}
      aria-label={label}
      style={style}
      className={cn("nm-reveal", VARIANT_CLASS[variant], visible && "is-visible", className)}
    >
      {children}
    </div>
  );
}
