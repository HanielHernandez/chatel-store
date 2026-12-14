"use client";

import "driver.js/dist/driver.css";
import { type Driver, type DriveStep, driver } from "driver.js";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

/** One stop of a walkthrough. */
export type TourStep = {
  /** The page the step is shown on. */
  path: string;
  /**
   * `data-tour` values to point at, first visible one wins (the sidebar on a
   * computer, the menu button on a phone). Without one the step is centered.
   */
  targets?: string[];
  title: string;
  description: string;
  side?: "top" | "right" | "bottom" | "left";
};

/** How long to wait for a page to show the element a step points at. */
const waitForTargetMs = 5000;

function isVisible(element: Element): boolean {
  return element.getClientRects().length > 0;
}

/** The first visible element among the step's targets, if any is on screen. */
function findTarget(step: TourStep): Element | undefined {
  for (const target of step.targets ?? []) {
    const found = Array.from(
      document.querySelectorAll(`[data-tour="${target}"]`),
    ).find(isVisible);
    if (found) {
      return found;
    }
  }
  return undefined;
}

function waitForStep(step: TourStep): Promise<void> {
  const started = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const onPage = window.location.pathname === step.path;
      const ready = onPage && (!step.targets || findTarget(step));
      if (ready || Date.now() - started > waitForTargetMs) {
        // One more frame so the page settles before measuring it.
        requestAnimationFrame(() => resolve());
        return;
      }
      window.setTimeout(check, 100);
    };
    check();
  });
}

function toDriveStep(step: TourStep): DriveStep {
  return {
    // A missing element makes driver.js center the popover.
    element: step.targets ? () => findTarget(step) as Element : undefined,
    popover: {
      title: step.title,
      description: step.description,
      side: step.side,
      align: "start",
    },
  };
}

type GuidedTourProps = {
  steps: TourStep[];
  /** Goes up each time someone asks to (re)play the walkthrough. */
  requests: number;
  setRunning: (running: boolean) => void;
  /** Saves that it was finished or closed, so it doesn't open by itself again. */
  onFinish: () => void;
  /** When true the walkthrough opens by itself once. */
  autoStart: boolean;
};

/**
 * A walkthrough over one or more pages with driver.js. Next and Back change
 * page when a step lives on another one, and wait for its element to show.
 * Finishing or closing it calls `onFinish`; leaving (unmounting) ends it
 * without that.
 */
export function GuidedTour({
  steps,
  requests,
  setRunning,
  onFinish,
  autoStart,
}: GuidedTourProps) {
  const router = useRouter();
  const driverRef = useRef<Driver | null>(null);
  /** True while the tour changes page, so closing the overlay isn't the end. */
  const movingRef = useRef(false);
  const autoStartedRef = useRef(false);
  const handledRequestsRef = useRef(0);
  const finishRef = useRef(onFinish);
  finishRef.current = onFinish;

  const finish = useCallback(() => {
    driverRef.current = null;
    setRunning(false);
    finishRef.current();
  }, [setRunning]);

  const goTo = useCallback(
    async (index: number) => {
      const current = driverRef.current;
      if (!current || index < 0) {
        return;
      }
      if (index >= steps.length) {
        current.destroy();
        return;
      }
      const step = steps[index];
      if (window.location.pathname === step.path && current.isActive()) {
        current.moveTo(index);
        return;
      }
      movingRef.current = true;
      if (current.isActive()) {
        current.destroy();
      }
      if (window.location.pathname !== step.path) {
        router.push(step.path);
      }
      await waitForStep(step);
      movingRef.current = false;
      if (driverRef.current === current) {
        current.drive(index);
      }
    },
    [router, steps],
  );

  const begin = useCallback(() => {
    if (driverRef.current) {
      return;
    }
    const instance = driver({
      steps: steps.map(toDriveStep),
      showProgress: true,
      progressText: "{{current}} de {{total}}",
      nextBtnText: "Siguiente",
      prevBtnText: "Atrás",
      doneBtnText: "Terminar",
      popoverClass: "chatel-tour",
      overlayColor: "#263a35",
      overlayOpacity: 0.6,
      stagePadding: 6,
      stageRadius: 12,
      smoothScroll: true,
      // Clicking around would leave the tour behind on another page.
      disableActiveInteraction: true,
      overlayClickBehavior: () => {},
      onNextClick: (_element, _step, { state }) => {
        void goTo((state.activeIndex ?? 0) + 1);
      },
      onPrevClick: (_element, _step, { state }) => {
        void goTo((state.activeIndex ?? 0) - 1);
      },
      onDestroyed: () => {
        if (!movingRef.current) {
          finish();
        }
      },
    });
    driverRef.current = instance;
    setRunning(true);
    movingRef.current = true;
    const first = steps[0];
    if (window.location.pathname !== first.path) {
      router.push(first.path);
    }
    void waitForStep(first).then(() => {
      movingRef.current = false;
      if (driverRef.current === instance) {
        instance.drive(0);
      }
    });
  }, [finish, goTo, router, setRunning, steps]);

  useEffect(() => {
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      begin();
    }
  }, [autoStart, begin]);

  // "Ver guía otra vez".
  useEffect(() => {
    if (requests > handledRequestsRef.current) {
      handledRequestsRef.current = requests;
      begin();
    }
  }, [begin, requests]);

  // Leaving (or signing out) ends the tour without saving.
  useEffect(() => {
    return () => {
      const current = driverRef.current;
      driverRef.current = null;
      movingRef.current = true;
      current?.destroy();
    };
  }, []);

  return null;
}
