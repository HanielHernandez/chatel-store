import { Search } from "lucide-react";
import Link from "next/link";

export function SiteHeader() {
  return (
    <header>
      <p className="bg-brand-ink px-4 py-2 text-center text-sm font-medium text-brand-peach">
        Lanzamiento: publicá tu tienda gratis. Después, C$50 al mes y sin
        comisión por pedido.
      </p>
      <div className="border-b border-brand-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
          <Link
            href="/"
            className="font-serif text-3xl tracking-tight text-brand"
          >
            chatel.
          </Link>
          <search className="relative min-w-0 flex-1">
            <form action="/" className="relative">
              <label htmlFor="search" className="sr-only">
                Buscar
              </label>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="search"
                name="q"
                type="search"
                placeholder="Buscá productos, tiendas o categorías"
                className="h-11 w-full rounded-full border border-brand-line bg-brand-cream pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/30"
              />
            </form>
          </search>
          <nav className="flex items-center gap-4 text-sm">
            <span>Managua</span>
            <Link href="/login" className="font-medium hover:text-brand">
              Ingresar
            </Link>
            <span className="rounded-full bg-brand px-4 py-2 font-semibold text-white">
              Carrito · 2
            </span>
          </nav>
        </div>
      </div>
    </header>
  );
}
