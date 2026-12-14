"use client";

import { useEffect, useRef } from "react";
import { isAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { recordView } from "@/lib/stats";

/**
 * Counts one view of a public store page or product page, once the session
 * is known. Admins and the store's own owner aren't counted, so checking
 * your own store doesn't inflate its numbers.
 */
export function ViewTracker({
  storeId,
  productId,
  ownerUserId,
}: {
  storeId: string;
  productId?: string;
  ownerUserId?: string;
}) {
  const status = useSessionStore((state) => state.status);
  const user = useSessionStore((state) => state.user);
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (status === "unknown") {
      return;
    }
    const key = `${storeId}:${productId ?? ""}`;
    if (sent.current === key) {
      return;
    }
    sent.current = key;
    if (user && (isAdminRole(user.role) || user.id === ownerUserId)) {
      return;
    }
    recordView(productId ? { storeId, productId } : { storeId });
  }, [ownerUserId, productId, status, storeId, user]);

  return null;
}
