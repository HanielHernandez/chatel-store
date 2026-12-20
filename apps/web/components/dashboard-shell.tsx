"use client";

import {
  ArrowLeft,
  CalendarClock,
  ChartColumn,
  CircleUser,
  Gauge,
  ImageIcon,
  Images,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  MailPlus,
  Menu,
  MessageCircle,
  Package,
  Route,
  ShoppingBag,
  Store,
  Tags,
  ToggleRight,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { NotificationBell } from "@/components/notifications";
import { OwnerTour } from "@/components/owner-tour";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { avatarUrl } from "@/lib/avatar";
import { type FeatureFlagKey, getMyFeatures } from "@/lib/feature-flags";
import { useOwnerTour } from "@/lib/owner-tour";
import {
  canUseDashboard,
  customerOrdersPath,
  isAdminRole,
  isCustomerOnly,
  isSuperAdminRole,
} from "@/lib/roles";
import { useSessionStore } from "@/lib/session";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  activePaths?: string[];
  /** Paths under `href` that another item covers, so this one isn't active. */
  excludePaths?: string[];
  /** Shown to an owner only when one of their stores has this flag on. */
  feature?: FeatureFlagKey;
};

const adminItems: NavItem[] = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard, exact: true },
  {
    href: "/dashboard/stores",
    label: "Tiendas",
    icon: Store,
    activePaths: ["/dashboard/stores", "/stores/new"],
  },
  {
    href: "/dashboard/invitations",
    label: "Invitaciones",
    icon: MailPlus,
  },
  {
    href: "/dashboard/subscriptions",
    label: "Suscripciones",
    icon: CalendarClock,
  },
  {
    href: "/dashboard/products",
    label: "Productos",
    icon: Package,
    excludePaths: ["/dashboard/products/categories"],
  },
  {
    href: "/dashboard/products/categories",
    label: "Categorías",
    icon: Tags,
  },
  { href: "/dashboard/stats", label: "Estadísticas", icon: ChartColumn },
  {
    href: "/dashboard/banners",
    label: "Contenido del sitio",
    icon: ImageIcon,
  },
  { href: "/dashboard/store/media", label: "Imágenes", icon: Images },
  { href: "/dashboard/users", label: "Usuarios", icon: Users },
  { href: "/dashboard/orders", label: "Pedidos", icon: ShoppingBag },
  { href: "/dashboard/whatsapp", label: "WhatsApp", icon: MessageCircle },
  { href: "/dashboard/features", label: "Funciones", icon: ToggleRight },
];

const ownerItems: NavItem[] = [
  { href: "/dashboard", label: "Resumen", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/store", label: "Mi tienda", icon: Store, exact: true },
  { href: "/dashboard/orders", label: "Pedidos", icon: ShoppingBag },
  {
    href: "/dashboard/whatsapp",
    label: "WhatsApp",
    icon: MessageCircle,
    feature: "whatsapp",
  },
  { href: "/dashboard/stats", label: "Estadísticas", icon: ChartColumn },
  {
    href: "/dashboard/products",
    label: "Productos",
    icon: Package,
    excludePaths: ["/dashboard/products/categories"],
  },
  {
    href: "/dashboard/products/categories",
    label: "Categorías",
    icon: Tags,
  },
  { href: "/dashboard/store/media", label: "Imágenes", icon: Images },
  { href: "/dashboard/usage", label: "Uso del plan", icon: Gauge },
  { href: "/dashboard/profile", label: "Mi perfil", icon: CircleUser },
];

const customerItems: NavItem[] = [
  { href: customerOrdersPath, label: "Mis pedidos", icon: ShoppingBag },
];

const adminOnlyPaths = [
  "/dashboard/stores",
  "/dashboard/banners",
  "/dashboard/invitations",
  "/dashboard/users",
  "/dashboard/features",
  "/stores/new",
];

/** Product pages that act on the signed-in owner's own store. */
const ownerProductPaths = [
  "/dashboard/products/new",
  "/dashboard/products/import",
  "/dashboard/usage",
];

const superAdminPath = "/dashboard/users";

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const loadSession = useSessionStore((state) => state.loadSession);
  const signOut = useSessionStore((state) => state.signOut);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const startTour = useOwnerTour((state) => state.start);
  const allowed =
    status === "authenticated" && user && canUseDashboard(user.role);
  const admin = user ? isAdminRole(user.role) : false;
  const customer = user ? isCustomerOnly(user.role) : false;
  const onCustomerPage = pathname.startsWith(customerOrdersPath);
  const superAdmin = user ? isSuperAdminRole(user.role) : false;
  const owner = !admin && !customer;
  // The flags on for any of the owner's stores; null until loaded.
  const [ownerFeatures, setOwnerFeatures] = useState<Set<string> | null>(null);
  const items = admin
    ? adminItems.filter((item) => superAdmin || item.href !== superAdminPath)
    : customer
      ? customerItems
      : ownerItems.filter(
          (item) => !item.feature || ownerFeatures?.has(item.feature),
        );
  const areaLabel = admin
    ? "Administración"
    : customer
      ? "Tu cuenta"
      : "Tu tienda";
  const userId = user?.id;

  useEffect(() => {
    if (!owner || !userId) return;
    let active = true;
    getMyFeatures()
      .then((stores) => {
        if (active) {
          setOwnerFeatures(new Set(stores.flatMap((store) => store.features)));
        }
      })
      .catch(() => {
        if (active) setOwnerFeatures(new Set());
      });
    return () => {
      active = false;
    };
  }, [owner, userId]);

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
      return;
    }
    if (
      user &&
      !isSuperAdminRole(user.role) &&
      pathname.startsWith(superAdminPath)
    ) {
      router.replace("/dashboard");
      return;
    }
    if (
      user &&
      isAdminRole(user.role) &&
      ownerProductPaths.some((path) => pathname.startsWith(path))
    ) {
      router.replace("/dashboard/products");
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

  const homeHref = customer ? "/" : "/dashboard";
  const userName = user.name;

  function sidebarBody(onNavigate?: () => void) {
    return (
      <>
        <nav
          aria-label={areaLabel}
          className="flex flex-1 flex-col gap-1 px-3 pb-3"
        >
          {items.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : (item.activePaths ?? [item.href]).some((path) =>
                  pathname.startsWith(path),
                ) &&
                !(item.excludePaths ?? []).some((path) =>
                  pathname.startsWith(path),
                );
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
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
        <div className="mt-auto space-y-1 px-3 pb-3">
          {owner ? (
            <Button
              type="button"
              variant="ghost"
              className="h-10 w-full justify-start gap-2 px-3 text-brand-cream hover:bg-white/10 hover:text-white"
              onClick={() => {
                onNavigate?.();
                startTour();
              }}
            >
              <Route aria-hidden="true" />
              Ver guía otra vez
            </Button>
          ) : null}
          <Link
            href="/"
            onClick={onNavigate}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-10 w-full justify-start gap-2 border-white/20 bg-transparent px-3 text-brand-cream hover:bg-white/10 hover:text-white",
            )}
          >
            <ArrowLeft aria-hidden="true" />
            Volver a la tienda
          </Link>
        </div>
        <div className="flex items-center gap-3 border-t border-white/10 px-4 py-4">
          <Image
            src={avatarUrl(userName)}
            alt=""
            width={36}
            height={36}
            className="size-9 rounded-full"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{userName}</p>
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
      </>
    );
  }

  const brand = (
    <div>
      <Link href={homeHref} className="font-serif text-3xl text-brand">
        chatel.
      </Link>
      <p className="text-xs text-brand-peach">{areaLabel}</p>
    </div>
  );

  const shell = (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <header className="flex items-center gap-3 bg-brand-ink px-4 py-3 text-white md:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Abrir menú"
                data-tour="menu"
                className="size-10 text-white hover:bg-white/10 hover:text-white"
              />
            }
          >
            <Menu className="size-6" />
          </SheetTrigger>
          <SheetContent
            side="left"
            showCloseButton={false}
            className="w-72 gap-0 border-white/10 bg-brand-ink text-white"
          >
            <div className="flex items-start justify-between px-5 py-5">
              <div>
                <SheetTitle className="font-serif text-3xl font-normal text-brand">
                  chatel.
                </SheetTitle>
                <SheetDescription className="text-xs text-brand-peach">
                  {areaLabel}
                </SheetDescription>
              </div>
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Cerrar menú"
                    className="size-10 text-white hover:bg-white/10 hover:text-white"
                  />
                }
              >
                <X className="size-6" />
              </SheetClose>
            </div>
            {sidebarBody(() => setMenuOpen(false))}
          </SheetContent>
        </Sheet>
        {brand}
        <div data-tour="bell" className="ml-auto">
          <NotificationBell />
        </div>
      </header>
      <aside className="hidden w-60 shrink-0 flex-col bg-brand-ink text-white md:sticky md:top-0 md:flex md:h-dvh md:self-start md:overflow-y-auto">
        <div className="flex items-start justify-between gap-2 py-5 pr-3 pl-5">
          {brand}
          <div data-tour="bell">
            <NotificationBell />
          </div>
        </div>
        <div data-tour="nav" className="flex flex-1 flex-col">
          {sidebarBody()}
        </div>
      </aside>
      {/* min-w-0 keeps wide content (the order board) inside what is left of the viewport, so it scrolls on its own instead of widening the page. */}
      <div className="min-w-0 flex-1 px-4 py-6 sm:px-8">{children}</div>
      {owner ? <OwnerTour /> : null}
    </div>
  );

  // The notifications themselves come from the provider in the root layout.
  return shell;
}
