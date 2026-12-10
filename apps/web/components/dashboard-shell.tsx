"use client";

import {
  CircleUser,
  ImageIcon,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  Package,
  ShoppingBag,
  Store,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { avatarUrl } from "@/lib/avatar";
import {
  canUseDashboard,
  customerOrdersPath,
  isAdminRole,
  isCustomerOnly,
} from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  activePaths?: string[];
};

const adminItems: NavItem[] = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard, exact: true },
  {
    href: "/dashboard/stores",
    label: "Tiendas",
    icon: Store,
    activePaths: ["/dashboard/stores", "/stores/new"],
  },
  { href: "/dashboard/banners", label: "Banners", icon: ImageIcon },
  { href: "/dashboard/users", label: "Usuarios", icon: Users },
  { href: "/dashboard/orders", label: "Pedidos", icon: ShoppingBag },
];

const ownerItems: NavItem[] = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/store", label: "Mi tienda", icon: Store, exact: true },
  { href: "/dashboard/orders", label: "Pedidos", icon: ShoppingBag },
  { href: "/dashboard/products", label: "Productos", icon: Package },
  { href: "/dashboard/profile", label: "Mi perfil", icon: CircleUser },
];

const customerItems: NavItem[] = [
  { href: customerOrdersPath, label: "Mis pedidos", icon: ShoppingBag },
];

const adminOnlyPaths = [
  "/dashboard/stores",
  "/dashboard/banners",
  "/dashboard/users",
  "/stores/new",
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const signOut = useSessionStore((state) => state.signOut);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowed =
    status === "authenticated" && user && canUseDashboard(user.role);
  const admin = user ? isAdminRole(user.role) : false;
  const customer = user ? isCustomerOnly(user.role) : false;
  const onCustomerPage = pathname.startsWith(customerOrdersPath);
  const items = admin ? adminItems : customer ? customerItems : ownerItems;
  const areaLabel = admin
    ? "Administración"
    : customer
      ? "Tu cuenta"
      : "Tu tienda";

  useEffect(() => {
    if (status === "unknown") {
      void loadSession();
      return;
    }
    if (status === "anonymous") {
      router.replace("/login");
      return;
    }
    if (user && !canUseDashboard(user.role)) {
      router.replace("/");
      return;
    }
    if (user && isCustomerOnly(user.role) && !onCustomerPage) {
      router.replace(customerOrdersPath);
      return;
    }
    if (
      user &&
      !isAdminRole(user.role) &&
      adminOnlyPaths.some((path) => pathname.startsWith(path))
    ) {
      router.replace("/dashboard");
    }
  }, [loadSession, onCustomerPage, pathname, router, status, user]);

  async function logout() {
    setPending(true);
    setError(null);
    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo cerrar la sesión.",
      );
      setPending(false);
    }
  }

  if (!allowed || !user || (customer && !onCustomerPage)) {
    return (
      <>
        <main className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
          Cargando…
        </main>
        <div hidden>{children}</div>
      </>
    );
  }

  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col bg-brand-ink text-white md:w-60">
        <div className="px-5 py-5">
          <Link
            href={customer ? "/" : "/dashboard"}
            className="font-serif text-3xl text-brand"
          >
            chatel.
          </Link>
          <p className="text-xs text-brand-peach">{areaLabel}</p>
        </div>
        <nav
          aria-label={areaLabel}
          className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col"
        >
          {items.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : (item.activePaths ?? [item.href]).some((path) =>
                  pathname.startsWith(path),
                );
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  "h-10 justify-start gap-2 px-3",
                  active
                    ? "bg-brand text-white hover:bg-brand hover:text-white"
                    : "text-brand-cream hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto flex items-center gap-3 border-t border-white/10 px-4 py-4">
          <Image
            src={avatarUrl(user.name)}
            alt=""
            width={36}
            height={36}
            className="size-9 rounded-full"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              className="h-7 px-0 text-brand-peach hover:bg-transparent hover:text-white"
              onClick={() => {
                void logout();
              }}
            >
              <LogOut />
              {pending ? "Cerrando sesión…" : "Cerrar sesión"}
            </Button>
          </div>
        </div>
        {error ? (
          <p role="alert" className="px-4 pb-4 text-sm text-brand-peach">
            {error}
          </p>
        ) : null}
      </aside>
      <div className="flex-1 px-4 py-6 sm:px-8">{children}</div>
    </div>
  );
}
