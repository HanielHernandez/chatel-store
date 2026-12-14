"use client";

import {
  Compass,
  LayoutDashboard,
  LogOut,
  ShoppingBag,
  ShoppingCart,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { UserAvatar } from "@/components/avatar-editor";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCustomerTour } from "@/lib/customer-tour";
import {
  canUseDashboard,
  isCustomerOnly,
  myOrdersPath,
  myProfilePath,
} from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

export function AccountMenu() {
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const signOut = useSessionStore((state) => state.signOut);
  const startTour = useCustomerTour((state) => state.start);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (useSessionStore.getState().status === "unknown") {
      void loadSession();
    }
  }, [loadSession]);

  if (status === "unknown") {
    return (
      <span
        aria-hidden="true"
        className="size-10 animate-pulse rounded-full bg-muted"
      />
    );
  }

  if (!user) {
    return (
      <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
        Ingresar
      </Link>
    );
  }

  async function logout() {
    setPending(true);
    setError(null);
    try {
      await signOut();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo cerrar la sesión.",
      );
      setPending(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                aria-label={`Cuenta de ${user.name}`}
                data-tour="account"
                className="size-10 overflow-hidden rounded-full bg-brand outline-none focus-visible:ring-3 focus-visible:ring-brand/30"
              />
            }
          >
            <UserAvatar
              name={user.name}
              image={user.image ?? null}
              size={40}
              className="size-10"
            />
          </TooltipTrigger>
          <TooltipContent side="bottom">Mi cuenta</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="w-44">
          {!isCustomerOnly(user.role) && canUseDashboard(user.role) ? (
            <DropdownMenuItem render={<Link href="/dashboard" />}>
              <LayoutDashboard />
              Panel
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem render={<Link href={myProfilePath} />}>
            <UserRound />
            Mi perfil
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href={myOrdersPath} />}>
            <ShoppingBag />
            Mis pedidos
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/cart" />}>
            <ShoppingCart />
            Mi carrito
          </DropdownMenuItem>
          {isCustomerOnly(user.role) ? (
            <DropdownMenuItem onClick={startTour}>
              <Compass />
              Ver guía
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            variant="destructive"
            disabled={pending}
            onClick={() => {
              void logout();
            }}
          >
            <LogOut />
            {pending ? "Cerrando sesión…" : "Cerrar sesión"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}
