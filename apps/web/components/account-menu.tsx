"use client";

import {
  LayoutDashboard,
  LogOut,
  ShoppingBag,
  ShoppingCart,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { avatarUrl } from "@/lib/avatar";
import {
  canUseDashboard,
  customerOrdersPath,
  isCustomerOnly,
} from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

export function AccountMenu() {
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const signOut = useSessionStore((state) => state.signOut);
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
        <DropdownMenuTrigger
          aria-label={`Cuenta de ${user.name}`}
          className="size-10 overflow-hidden rounded-full bg-brand outline-none focus-visible:ring-3 focus-visible:ring-brand/30"
        >
          <Image
            src={avatarUrl(user.name)}
            alt=""
            width={40}
            height={40}
            className="size-10 object-cover"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {isCustomerOnly(user.role) ? (
            <DropdownMenuItem render={<Link href={customerOrdersPath} />}>
              <ShoppingBag />
              Mis pedidos
            </DropdownMenuItem>
          ) : canUseDashboard(user.role) ? (
            <DropdownMenuItem render={<Link href="/dashboard" />}>
              <LayoutDashboard />
              Panel
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem render={<Link href="/cart" />}>
            <ShoppingCart />
            Mi carrito
          </DropdownMenuItem>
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
