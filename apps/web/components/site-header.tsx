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
        <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-3 md:grid-cols-[auto_auto_minmax(0,1fr)_auto]">
          <Link
            href="/"
            className="font-serif text-3xl tracking-tight text-brand"
          >
            chatel.
          </Link>
          <nav className="col-start-2 row-start-1 flex items-center gap-2 text-sm md:col-start-4">
            {/* Location is hidden for now. Restore the MapPin import with it.
            <span className="inline-flex items-center gap-1.5 px-2">
              <MapPin aria-hidden="true" className="size-4 text-brand" />
              Managua
            </span>
            */}
            <span data-tour="bell" className="inline-flex">
              <NotificationBell tone="light" />
            </span>
            <AccountMenu />
            <CartButton />
          </nav>
          <div className="col-span-2 row-start-2 flex items-center gap-2 md:contents">
            <Link
              href="/stores"
              data-tour="stores"
              aria-label="Tiendas"
              className="inline-flex size-10 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-medium text-brand-ink transition-colors hover:bg-brand-cream focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:col-start-2 md:row-start-1 md:w-auto md:px-3"
            >
              <Store
                aria-hidden="true"
                className="size-5 text-brand md:size-4"
              />
              <span className="hidden md:inline">Tiendas</span>
            </Link>
            <Suspense
              fallback={
                <Input
                  disabled
                  aria-label="Buscar"
                  placeholder="Buscá productos, tiendas o categorías"
                  className="h-11 min-w-0 flex-1 rounded-full border-brand-line bg-brand-cream md:col-start-3 md:row-start-1"
                />
              }
            >
              <SiteSearch className="min-w-0 flex-1 md:col-start-3 md:row-start-1" />
            </Suspense>
          </div>
        </div>
      </div>
    </header>
  );
}
