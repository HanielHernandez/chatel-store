"use client";

import {
  ChartColumn,
  CircleUser,
  ImageIcon,
  type LucideIcon,
  Package,
  Route,
  ShoppingBag,
  Store,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/dashboard/page-header";
import { OwnerStoreNotices } from "@/components/store-status-notice";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useOwnerTour } from "@/lib/owner-tour";
import { isAdminRole, isSuperAdminRole } from "@/lib/roles";
import { useSessionStore } from "@/lib/session";

const adminSections: {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    href: "/dashboard/stores",
    title: "Tiendas",
    description: "Crear y revisar las tiendas del marketplace.",
    icon: Store,
  },
  {
    href: "/dashboard/products",
    title: "Productos",
    description: "Revisar los productos de todas las tiendas.",
    icon: Package,
  },
  {
    href: "/dashboard/stats",
    title: "Estadísticas",
    description: "Visitas y pedidos de cada tienda.",
    icon: ChartColumn,
  },
  {
    href: "/dashboard/banners",
    title: "Contenido del sitio",
    description: "Editar el aviso de arriba y los banners del inicio.",
    icon: ImageIcon,
  },
  {
    href: "/dashboard/users",
    title: "Usuarios",
    description: "Administrar las cuentas de clientes y comercios.",
    icon: Users,
  },
  {
    href: "/dashboard/orders",
    title: "Pedidos",
    description: "Seguir los pedidos que confirman las tiendas.",
    icon: ShoppingBag,
  },
];

const ownerSections: {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    href: "/dashboard/store",
    title: "Mi tienda",
    description: "Revisá los datos de tu tienda.",
    icon: Store,
  },
  {
    href: "/dashboard/orders",
    title: "Pedidos",
    description: "Los pedidos que llegan a tu tienda.",
    icon: ShoppingBag,
  },
  {
    href: "/dashboard/stats",
    title: "Estadísticas",
    description: "Visitas a tu tienda y pedidos por día.",
    icon: ChartColumn,
  },
  {
    href: "/dashboard/products",
    title: "Productos",
    description: "El catálogo de tu tienda.",
    icon: Package,
  },
  {
    href: "/dashboard/profile",
    title: "Mi perfil",
    description: "Tu cuenta de dueño.",
    icon: CircleUser,
  },
];

export function DashboardHome() {
  const created = useSearchParams().get("created") === "1";
  const user = useSessionStore((state) => state.user);
  const admin = user ? isAdminRole(user.role) : false;
  const superAdmin = user ? isSuperAdminRole(user.role) : false;
  const startTour = useOwnerTour((state) => state.start);
  const sections = admin
    ? adminSections.filter(
        (section) => superAdmin || section.href !== "/dashboard/users",
      )
    : ownerSections;

  return (
    <section className="space-y-6">
      <PageHeader
        title="Resumen"
        description={
          admin ? "Administración del marketplace." : "Tu tienda en Chatel."
        }
        actions={
          user && !admin ? (
            <Button
              type="button"
              variant="outline"
              data-tour="replay"
              className="h-11 rounded-full px-5"
              onClick={startTour}
            >
              <Route aria-hidden="true" />
              Ver guía otra vez
            </Button>
          ) : null
        }
      />
      {created ? (
        <p
          role="status"
          className="rounded-xl border border-brand-line bg-brand-cream px-4 py-3 text-sm text-brand-ink"
        >
          Tu tienda quedó creada y guardada como borrador.
        </p>
      ) : null}
      {user && !admin ? <OwnerStoreNotices /> : null}
      <ul className="grid gap-4 sm:grid-cols-2">
        {sections.map((section) => {
          const Icon = section.icon;
          return (
            <li key={section.href}>
              <Link href={section.href} className="block h-full">
                <Card className="h-full border-brand-line transition-colors hover:border-brand">
                  <CardHeader>
                    <Icon aria-hidden="true" className="size-5 text-brand" />
                    <CardTitle>{section.title}</CardTitle>
                    <CardDescription>{section.description}</CardDescription>
                  </CardHeader>
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
