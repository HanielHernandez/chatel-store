"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const arrowClass =
  "absolute top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-brand-line bg-white text-brand-ink shadow-md transition-colors hover:text-brand focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * A row of cards that scrolls sideways: swipe on touch screens, or the arrows,
 * which show only when there is more to see on that side.
 */
export function ProductCarousel({
  label,
  children,
}: {
  label: string;
  /** The cards, as `li` elements. */
  children: ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ before: false, after: false });

  const measure = useCallback(() => {
    const element = list.current;
    if (!element) {
      return;
    }
    const before = element.scrollLeft > 1;
    const after =
      element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
    setMore((current) =>
      current.before === before && current.after === after
        ? current
        : { before, after },
    );
  }, []);

  useEffect(() => {
    const element = list.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  /** Moves one screenful; snapping lines it up with a card. */
  function scroll(direction: 1 | -1) {
    const element = list.current;
    element?.scrollBy({
      left: direction * element.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }

  return (
    <section
      aria-roledescription="carrusel"
      aria-label={label}
      className="relative mt-4"
    >
      {/* The padding keeps card shadows from being clipped by the scroll. */}
      <ul
        ref={list}
        onScroll={measure}
        className="-mx-1 flex snap-x snap-mandatory scroll-px-1 gap-4 overflow-x-auto px-1 pt-1 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </ul>
      {more.before ? (
        <button
          type="button"
          aria-label="Anterior"
          className={`${arrowClass} -left-2`}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
      ) : null}
      {more.after ? (
        <button
          type="button"
          aria-label="Siguiente"
          className={`${arrowClass} -right-2`}
          onClick={() => scroll(1)}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      ) : null}
    </section>
  );
}
