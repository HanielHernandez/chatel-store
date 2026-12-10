"use client";

import { ShoppingCart } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cartItemCount, useCartStore } from "@/lib/cart";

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
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-lg"
            aria-label={label}
            className="relative rounded-full"
          />
        }
      >
        <ShoppingCart />
        {count > 0 ? (
          <Badge className="absolute -top-1.5 -right-1.5 h-5 min-w-5 border-2 border-white px-1">
            {count}
          </Badge>
        ) : null}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
