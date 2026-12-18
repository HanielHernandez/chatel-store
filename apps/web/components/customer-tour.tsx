"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GuidedTour } from "@/components/guided-tour";
import {
  customerTourHome,
  customerTourSteps,
  markCustomerTourSeen,
  useCustomerTour,
} from "@/lib/customer-tour";
import { getProfile } from "@/lib/profile";
import { isCustomerOnly } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

/**
 * The buyer walkthrough: search, stores, cart, notifications and their
 * orders. It opens by itself the first time a signed-in customer reaches the
 * home page and is saved as seen in the API when finished or closed.
 * "Ver guía" in the account menu replays it from any page.
 */
export function CustomerTour() {
  const pathname = usePathname();
  const user = useSessionStore((state) => state.user);
  const requests = useCustomerTour((state) => state.requests);
  const setRunning = useCustomerTour((state) => state.setRunning);
  const [autoStart, setAutoStart] = useState(false);
  const checkedFor = useRef<string | null>(null);
  const customer = user ? isCustomerOnly(user.role) : false;

  // First visit: open by itself on the home page until they have seen it.
  useEffect(() => {
    if (
      !user ||
      !customer ||
      pathname !== customerTourHome ||
      checkedFor.current === user.id
    ) {
      return;
    }
    checkedFor.current = user.id;
    void getProfile()
      .then((profile) => {
        if (!profile.customerTourSeenAt) {
          setAutoStart(true);
        }
      })
      .catch(() => {
        // Without the profile we can't tell; better not to interrupt.
      });
  }, [customer, pathname, user]);

  const onFinish = useCallback(() => {
    void markCustomerTourSeen().catch(() => {
      // If saving fails the tour simply shows again next time.
    });
  }, []);

  if (!customer) {
    return null;
  }
  return (
    <GuidedTour
      steps={customerTourSteps}
      requests={requests}
      setRunning={setRunning}
      onFinish={onFinish}
      autoStart={autoStart}
    />
  );
}
