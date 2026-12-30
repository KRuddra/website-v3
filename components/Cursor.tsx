"use client";

import { useEffect, useRef } from "react";
import { isCursorHoverTarget, isLeavingDocument } from "@/lib/cursorHover";

export default function Cursor() {
  const dotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dot = dotRef.current;
    if (!dot) return;

    if (window.matchMedia("(hover: none)").matches) {
      dot.style.display = "none";
      return;
    }

    let mouseX = 0;
    let mouseY = 0;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };

    const tick = () => {
      dot.style.left = `${mouseX}px`;
      dot.style.top = `${mouseY}px`;
      rafId = requestAnimationFrame(tick);
    };

    // Delegated at the document so elements mounted later (dialogs, in-phone screens,
    // pages reached by client navigation) grow the dot without re-binding.
    const onOver = (e: MouseEvent) => {
      dot.classList.toggle("is-hovering", isCursorHoverTarget(e.target));
    };

    // Nothing fires `mouseover` when the pointer leaves the window, so shrink the dot here.
    const onOut = (e: MouseEvent) => {
      if (isLeavingDocument(e.relatedTarget)) dot.classList.remove("is-hovering");
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseover", onOver);
    document.addEventListener("mouseout", onOut);
    rafId = requestAnimationFrame(tick);

    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseover", onOver);
      document.removeEventListener("mouseout", onOut);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={dotRef}
      aria-hidden="true"
      className="cursor-dot pointer-events-none fixed z-[99999] rounded-full bg-white"
      style={{
        width: 8,
        height: 8,
        transform: "translate(-50%, -50%)",
        willChange: "left, top",
      }}
    />
  );
}
