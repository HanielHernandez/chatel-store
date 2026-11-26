import {
  ImageIcon,
  type LucideIcon,
  ShoppingBag,
  Store,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Resumen · Chatel",
};

const sections: {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    href: "/dashboard/stores",
    title: "Agregar tienda",
    description: "Crear y revisar las tiendas del marketplace.",
    icon: Store,
  },
  {
    href: "/dashboard/banners",
    title: "Banners",
    description: "Publicar los banners del inicio.",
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

export default function DashboardPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl">Resumen</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Administración del marketplace.
        </p>
      </div>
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
