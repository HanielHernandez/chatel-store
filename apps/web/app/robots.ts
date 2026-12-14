import type { MetadataRoute } from "next";
import { isStaging } from "@/lib/app-env";

/** Staging is never indexed; production lets every crawler in. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: isStaging
      ? { userAgent: "*", disallow: "/" }
      : { userAgent: "*", allow: "/" },
  };
}
