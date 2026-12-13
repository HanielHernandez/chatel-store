import { type ReactNode, Suspense } from "react";
import { DashboardShell } from "@/components/dashboard-shell";

// DashboardShell reads usePathname(). On routes with dynamic params that are
// unknown at build time (e.g. /dashboard/products/import/[jobId]) the pathname
// can't be resolved while prerendering, so with cacheComponents the shell must
// sit inside a Suspense boundary or `next build` fails.
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Cargando…
        </main>
      }
    >
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
