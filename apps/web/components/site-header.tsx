import { MapPin, Search, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const cartCount = 2;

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
              <Label htmlFor="search" className="sr-only">
                Buscar
              </Label>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="search"
                name="q"
                type="search"
                placeholder="Buscá productos, tiendas o categorías"
                className="h-11 rounded-full border-brand-line bg-brand-cream pr-4 pl-10"
              />
            </form>
          </search>
          <nav className="flex items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 px-2">
              <MapPin aria-hidden="true" className="size-4 text-brand" />
              Managua
            </span>
            <AccountMenu />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-lg"
                    aria-label={`Carrito, ${cartCount} productos`}
                    className="relative rounded-full"
                  />
                }
              >
                <ShoppingCart />
                <Badge className="absolute -top-1.5 -right-1.5 h-5 min-w-5 border-2 border-white px-1">
                  {cartCount}
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Carrito · {cartCount}
              </TooltipContent>
            </Tooltip>
          </nav>
        </div>
      </div>
    </header>
  );
}
