import type { FocusEvent } from "react";

export function keepFocusAboveNavigation(event: FocusEvent<HTMLElement>) {
  const element = event.target;
  if (!element.matches(":focus-visible") || element.closest("dialog")) return;
  const nav = element.closest(".fl-shell")?.querySelector(".fl-mobile-nav");
  if (!nav) return;
  requestAnimationFrame(()=>{
    if (document.activeElement !== element) return;
    const bar = nav.getBoundingClientRect();
    if (bar.height === 0) return;
    const control = element.getBoundingClientRect();
    const gap = 8;
    if (control.bottom > bar.top - gap) {
      window.scrollBy({top:control.bottom - bar.top + gap,behavior:"instant"});
    }
  });
}
