import {
  CakeSlice,
  Lamp,
  type LucideIcon,
  PenLine,
  Scissors,
  Shirt,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { HeroCarousel } from "@/components/hero-carousel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { categories, products, stores } from "@/lib/marketplace";

const categoryIcons: Record<(typeof categories)[number]["name"], LucideIcon> = {
  Moda: Shirt,
  Belleza: Sparkles,
  Hogar: Lamp,
  Papelería: PenLine,
  Alimentos: CakeSlice,
  Tecnología: Smartphone,
  Servicios: Scissors,
};

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-12 px-4 py-8">
      <HeroCarousel />
      <section aria-labelledby="categories-heading">
        <h2 id="categories-heading" className="font-serif text-3xl">
          Categorías
        </h2>
        <ul className="mt-4 flex gap-3 overflow-x-auto pb-2">
          {categories.map((category) => {
            const Icon = categoryIcons[category.name];
            return (
              <li key={category.name} className="min-w-36">
                <Card className="h-24 items-center justify-center gap-2 rounded-2xl border border-brand-line py-3">
                  <Icon aria-hidden="true" className="size-5 text-brand" />
                  <CardTitle className="text-sm font-normal">
                    {category.name}
                  </CardTitle>
                </Card>
              </li>
            );
          })}
        </ul>
      </section>
      <section id="tiendas" aria-labelledby="stores-heading">
        <div className="flex items-end justify-between gap-4">
          <h2 id="stores-heading" className="font-serif text-3xl">
            Tiendas destacadas
          </h2>
          <p className="text-sm font-semibold text-brand">Ver todas</p>
        </div>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stores.map((store) => (
            <li key={store.name}>
              <Card className="h-full gap-0 overflow-hidden rounded-2xl border border-brand-line py-0">
                <div className={`h-32 ${store.cover}`} />
                <CardHeader>
                  <CardTitle>
                    <h3 className="text-lg font-semibold">{store.name}</h3>
                  </CardTitle>
                  <CardDescription>{store.detail}</CardDescription>
                </CardHeader>
                <CardContent className="pb-4">
                  <p>{store.fulfillment}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="products-heading">
        <h2 id="products-heading" className="font-serif text-3xl">
          Productos para descubrir
        </h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {products.map((product) => (
            <li key={product.name}>
              <Card className="h-full rounded-2xl border border-brand-line">
                <CardContent className="space-y-3">
                  <div className={`h-36 rounded-xl ${product.swatch}`} />
                  <CardTitle>
                    <h3 className="font-semibold">{product.name}</h3>
                  </CardTitle>
                  <CardDescription>{product.store}</CardDescription>
                  <p className="font-semibold text-brand">{product.price}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
