"use client";

import "driver.js/dist/driver.css";
import { type Driver, type DriveStep, driver } from "driver.js";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import {
  markOwnerTourSeen,
  type OwnerTourStep,
  ownerTourSteps,
  useOwnerTour,
} from "@/lib/owner-tour";
import { getProfile } from "@/lib/profile";

/** How long to wait for a page to show the element a step points at. */
const waitForTargetMs = 5000;

function isVisible(element: Element): boolean {
  return element.getClientRects().length > 0;
}

/** The first visible element among the step's targets, if any is on screen. */
function findTarget(step: OwnerTourStep): Element | undefined {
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

function waitForStep(step: OwnerTourStep): Promise<void> {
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

function toDriveStep(step: OwnerTourStep): DriveStep {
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

/**
 * The store owner walkthrough. It opens by itself the first time an owner
 * reaches the dashboard summary, walks through the main owner pages, and
 * is saved as seen in the API when finished or closed, so it doesn't show on
 * other devices. `useOwnerTour().start()` replays it.
 */
export function OwnerTour() {
  const router = useRouter();
  const pathname = usePathname();
  const requests = useOwnerTour((state) => state.requests);
  const setRunning = useOwnerTour((state) => state.setRunning);
  const driverRef = useRef<Driver | null>(null);
  /** True while the tour changes page, so closing the overlay isn't the end. */
  const movingRef = useRef(false);
  const checkedRef = useRef(false);
  const handledRequestsRef = useRef(0);

  const finish = useCallback(() => {
    driverRef.current = null;
    setRunning(false);
    void markOwnerTourSeen().catch(() => {
      // If saving fails the tour simply shows again next time.
    });
  }, [setRunning]);

  const goTo = useCallback(
    async (index: number) => {
      const current = driverRef.current;
      if (!current) {
        return;
      }
      if (index < 0) {
        return;
      }
      if (index >= ownerTourSteps.length) {
        current.destroy();
        return;
      }
      const step = ownerTourSteps[index];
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
    [router],
  );

  const begin = useCallback(() => {
    if (driverRef.current) {
      return;
    }
    const instance = driver({
      steps: ownerTourSteps.map(toDriveStep),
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
    const first = ownerTourSteps[0];
    if (window.location.pathname !== first.path) {
      router.push(first.path);
    }
    void waitForStep(first).then(() => {
      movingRef.current = false;
      if (driverRef.current === instance) {
        instance.drive(0);
      }
    });
  }, [finish, goTo, router, setRunning]);

  // First visit: open by itself on the summary until the owner has seen it.
  useEffect(() => {
    if (checkedRef.current || pathname !== "/dashboard") {
      return;
    }
    checkedRef.current = true;
    void getProfile()
      .then((profile) => {
        if (!profile.ownerTourSeenAt) {
          begin();
        }
      })
      .catch(() => {
        // Without the profile we can't tell; better not to interrupt.
      });
  }, [begin, pathname]);

  // "Ver guía otra vez".
  useEffect(() => {
    if (requests > handledRequestsRef.current) {
      handledRequestsRef.current = requests;
      begin();
    }
  }, [begin, requests]);

  // Leaving the dashboard (or signing out) ends the tour without saving.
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
