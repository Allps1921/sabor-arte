import { useEffect, type RefObject } from "react";

/** Arrastar o painel lateral (ou o fundo) para a esquerda fecha. O painel acompanha o dedo. */
export function useArrasteParaFechar(panel: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    const node = panel.current;
    if (!open || !node) return;
    let start: { x: number; y: number } | null = null, offset = 0;
    const reset = () => { start = null; offset = 0; node.style.transform = node.style.transition = ""; };
    const begin = (event: TouchEvent) => {
      reset();
      const target = event.target as Element;
      if (event.touches.length === 1 && (node.contains(target) || target.matches(".scrim, .tech-menu"))) {
        start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      }
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const dx = event.touches[0].clientX - start.x;
      // Gesto vertical é rolagem do menu, não fechamento.
      if (!offset && Math.abs(event.touches[0].clientY - start.y) > Math.abs(dx)) { start = null; return; }
      offset = Math.min(0, dx);
      node.style.transition = "none";
      node.style.transform = `translateX(${offset}px)`;
    };
    const end = () => {
      const dismiss = offset < -60;
      reset();
      if (dismiss) close();
    };
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", reset);
    return () => {
      document.removeEventListener("touchstart", begin);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", reset);
      reset();
    };
  }, [panel, open, close]);
}
