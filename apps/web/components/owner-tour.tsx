"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GuidedTour } from "@/components/guided-tour";
import {
  markOwnerTourSeen,
  ownerTourSteps,
  useOwnerTour,
} from "@/lib/owner-tour";
import { getProfile } from "@/lib/profile";

/**
 * The store owner walkthrough. It opens by itself the first time an owner
 * reaches the dashboard summary, walks through the main owner pages, and
 * is saved as seen in the API when finished or closed, so it doesn't show on
 * other devices. `useOwnerTour().start()` replays it.
 */
export function OwnerTour() {
  const pathname = usePathname();
  const requests = useOwnerTour((state) => state.requests);
  const setRunning = useOwnerTour((state) => state.setRunning);
  const [autoStart, setAutoStart] = useState(false);
  const checkedRef = useRef(false);

  // First visit: open by itself on the summary until the owner has seen it.
  useEffect(() => {
    if (checkedRef.current || pathname !== "/dashboard") {
      return;
    }
    checkedRef.current = true;
    void getProfile()
      .then((profile) => {
        if (!profile.ownerTourSeenAt) {
          setAutoStart(true);
        }
      })
      .catch(() => {
        // Without the profile we can't tell; better not to interrupt.
      });
  }, [pathname]);

  const onFinish = useCallback(() => {
    void markOwnerTourSeen().catch(() => {
      // If saving fails the tour simply shows again next time.
    });
  }, []);

  return (
    <GuidedTour
      steps={ownerTourSteps}
      requests={requests}
      setRunning={setRunning}
      onFinish={onFinish}
      autoStart={autoStart}
    />
  );
}
