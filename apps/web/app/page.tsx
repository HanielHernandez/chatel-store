import { HeroCarousel } from "@/components/hero-carousel";
import { categories, products, stores } from "@/lib/marketplace";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 py-8">
      <HeroCarousel />
      <section aria-labelledby="categories-heading">
        <h2 id="categories-heading" className="font-serif text-3xl">
          Categorías
        </h2>
        <ul className="mt-4 flex gap-3 overflow-x-auto pb-2">
          {categories.map((category) => (
            <li key={category.name} className="min-w-36">
              <div className="flex h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-brand-line bg-white">
                <span className={`size-6 rounded-full ${category.tone}`} />
                <span className="text-sm">{category.name}</span>
              </div>
            </li>
          ))}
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
            <li
              key={store.name}
              className="overflow-hidden rounded-2xl border border-brand-line bg-white"
            >
              <div className={`h-32 ${store.cover}`} />
              <div className="space-y-2 p-4">
                <h3 className="text-lg font-semibold">{store.name}</h3>
                <p className="text-sm text-muted-foreground">{store.detail}</p>
                <p className="pt-4 text-sm">{store.fulfillment}</p>
              </div>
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
            <li
              key={product.name}
              className="rounded-2xl border border-brand-line bg-white p-3"
            >
              <div className={`h-36 rounded-xl ${product.swatch}`} />
              <h3 className="mt-3 font-semibold">{product.name}</h3>
              <p className="text-sm text-muted-foreground">{product.store}</p>
              <p className="mt-3 font-semibold text-brand">{product.price}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
