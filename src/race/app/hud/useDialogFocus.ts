import { useEffect, useRef } from 'react';
import { focusLap } from './focus';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])';

/** Where Tab can land: visible, not inert, and only the checked radio of a group. */
const tabStops = (node: HTMLElement) =>
  Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0 && !el.closest('[inert]') && !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked),
  );

/**
 * A layer's focus (gdd 11.5): when it opens, focus moves to its [data-autofocus] element or the panel; Tab stays
 * inside; when it closes, focus goes back to whatever held it before, else to the lap, without scrolling the page.
 */
export const useDialogFocus = <T extends HTMLElement>(active = true) => {
  const panel = useRef<T>(null);
  useEffect(() => {
    const node = panel.current;
    if (!active || !node) return;
    const before = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    (node.querySelector<HTMLElement>('[data-autofocus]') ?? node).focus({ preventScroll: true });
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const stops = tabStops(node);
      const first = stops[0];
      const last = stops[stops.length - 1];
      const now = document.activeElement;
      if (!first) return event.preventDefault();
      if (event.shiftKey && (now === first || now === node)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && now === last) {
        event.preventDefault();
        first.focus();
      }
    };
    node.addEventListener('keydown', trap);
    return () => {
      node.removeEventListener('keydown', trap);
      // a click elsewhere already placed focus; only a focus that would fall to the body comes back
      const now = document.activeElement;
      if (now && now !== document.body && !node.contains(now)) return;
      if (before?.isConnected) before.focus({ preventScroll: true });
      else focusLap();
    };
  }, [active]);
  return panel;
};
