"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CartDrawer } from "@/components/cart-drawer";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cartItemCount, useCartStore } from "@/lib/cart";
import { cn } from "@/lib/utils";

export function CartButton() {
  const items = useCartStore((state) => state.items);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(useCartStore.persist.hasHydrated());
    return useCartStore.persist.onFinishHydration(() => setReady(true));
  }, []);

  const count = ready ? cartItemCount(items) : 0;
  const label =
    count === 0
      ? "Carrito vacío"
      : `Carrito, ${count} ${count === 1 ? "producto" : "productos"}`;

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Link
              href="/cart"
              aria-label={label}
              className={cn(
                buttonVariants({ size: "icon-lg" }),
                "relative size-10 rounded-full",
              )}
            />
          }
        >
          <ShoppingCart className="size-5" />
          {count > 0 ? (
            <Badge className="absolute -top-1.5 -right-1.5 h-5 min-w-5 border-2 border-white px-1">
              {count}
            </Badge>
          ) : null}
        </TooltipTrigger>
        <TooltipContent side="bottom">Mi carrito</TooltipContent>
      </Tooltip>
      <CartDrawer />
    </>
  );
}
