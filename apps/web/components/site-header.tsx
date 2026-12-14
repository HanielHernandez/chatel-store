import { Store } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/account-menu";
import { CartButton } from "@/components/cart-button";
import { NotificationBell } from "@/components/notifications";
import { SiteNotice } from "@/components/site-notice";
import { SiteSearch } from "@/components/site-search";
import { Input } from "@/components/ui/input";

export function SiteHeader() {
  return (
    <header>
      <SiteNotice />
      <div className="border-b border-brand-line bg-white">
        <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_auto]">
          <Link
            href="/"
            className="font-serif text-3xl tracking-tight text-brand"
          >
            chatel.
          </Link>
          <nav className="col-start-2 row-start-1 flex items-center gap-2 text-sm md:col-start-3">
            {/* Location is hidden for now. Restore the MapPin import with it.
            <span className="inline-flex items-center gap-1.5 px-2">
              <MapPin aria-hidden="true" className="size-4 text-brand" />
              Managua
            </span>
            */}
            <Link
              href="/stores"
              data-tour="stores"
              className="inline-flex h-10 items-center gap-1.5 rounded-full px-2 font-medium sm:px-3 text-brand-ink transition-colors hover:bg-brand-cream focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Store
                aria-hidden="true"
                className="hidden size-4 text-brand sm:block"
              />
              Tiendas
            </Link>
            <span data-tour="bell" className="inline-flex">
              <NotificationBell tone="light" />
            </span>
            <AccountMenu />
            <CartButton />
          </nav>
          <Suspense
            fallback={
              <Input
                disabled
                aria-label="Buscar"
                placeholder="Buscá productos, tiendas o categorías"
                className="col-span-2 h-11 rounded-full border-brand-line bg-brand-cream md:col-span-1 md:col-start-2"
              />
            }
          >
            <SiteSearch className="col-span-2 md:col-span-1 md:col-start-2 md:row-start-1" />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
