"use client";

import { useEffect, useState } from "react";
import {
  getSiteContent,
  isExternalLink,
  type SiteNotice as Notice,
} from "@/lib/site-content";

const storageKey = "chatel:site-notice";

/** Reads the notice kept from an earlier page, so it shows without waiting. */
function remembered(): Notice | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as Notice | null) : null;
  } catch {
    return null;
  }
}

/** The bar above the header, with the notice an admin publishes. */
export function SiteNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    setNotice(remembered());
    let cancelled = false;
    getSiteContent()
      .then((content) => {
        if (cancelled) {
          return;
        }
        setNotice(content.notice);
        try {
          window.sessionStorage.setItem(
            storageKey,
            JSON.stringify(content.notice),
          );
        } catch {
          // Storage can be full or blocked; the bar still shows.
        }
      })
      .catch(() => {
        // Without the API the page shows no notice.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!notice) {
    return null;
  }

  const external = notice.linkUrl ? isExternalLink(notice.linkUrl) : false;

  return (
    <p className="bg-brand-ink px-4 py-2 text-center text-sm font-medium text-brand-peach">
      {notice.message}
      {notice.linkUrl ? (
        <>
          {" "}
          <a
            href={notice.linkUrl}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className="whitespace-nowrap text-white underline underline-offset-2"
          >
            {notice.linkLabel || "Ver más"}
          </a>
        </>
      ) : null}
    </p>
  );
}
