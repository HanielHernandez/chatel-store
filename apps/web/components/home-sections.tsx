import {
  Apple,
  CakeSlice,
  ChevronRight,
  Lamp,
  LocateFixed,
  type LucideIcon,
  Package,
  PenLine,
  Scissors,
  Shirt,
  Smartphone,
  Sparkles,
  Store,
} from "lucide-react";
import Link from "next/link";
import { HeroCarousel } from "@/components/hero-carousel";
import { ProductCarousel } from "@/components/product-carousel";
import { SoldOutBadge } from "@/components/sold-out-badge";
import { StarRating } from "@/components/star-rating";
import { Skeleton } from "@/components/ui/skeleton";
import { type CategoryRecord, listCategories } from "@/lib/catalog";
import {
  type FeaturedProduct,
  type FeaturedStore,
  listBestSellers,
  listFeaturedProducts,
  listFeaturedStores,
} from "@/lib/featured";
import { formatProductPrice } from "@/lib/products";
import { getSiteContent } from "@/lib/site-content";
import { cn } from "@/lib/utils";

const categoryIcons: Record<string, LucideIcon> = {
  moda: Shirt,
  belleza: Sparkles,
  hogar: Lamp,
  papeleria: PenLine,
  alimentos: CakeSlice,
  tecnologia: Smartphone,
  servicios: Scissors,
  supermercado: Apple,
};

/** The icon for a category name, ignoring case and accents. */
function iconFor(name: string): LucideIcon {
  const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return categoryIcons[key] ?? Store;
}

/** Runs a loader; a failing API leaves the section out instead of breaking the home page. */
async function safely<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    console.error(
      "Home section failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}

function SectionHeading({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="font-serif text-3xl">
      {children}
    </h2>
  );
}

/** The home carousel, with the banners an admin publishes. */
export async function HomeBanners() {
  const content = await safely(getSiteContent);
  if (!content || content.banners.length === 0) {
    return null;
  }
  return <HeroCarousel banners={content.banners} />;
}

export async function HomeCategories() {
  const categories: CategoryRecord[] | null = await safely(listCategories);
  if (!categories || categories.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="categories-heading">
      <SectionHeading id="categories-heading">Categorías</SectionHeading>
      <ul className="mt-4 flex gap-3 overflow-x-auto pb-2">
        {categories.map((category) => {
          const Icon = iconFor(category.name);
          return (
            <li key={category.id} className="min-w-36">
              <Link
                href={`/products?storeCategory=${encodeURIComponent(category.id)}`}
                className="flex h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-brand-line bg-white px-3 text-center transition duration-200 hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[0_10px_24px_rgba(38,58,53,0.10)] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <Icon aria-hidden="true" className="size-5 text-brand" />
                <span className="line-clamp-2 text-sm">{category.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function StoreCard({ store }: { store: FeaturedStore }) {
  return (
    <li>
      <Link
        href={`/stores/${encodeURIComponent(store.slug)}`}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_8px_24px_rgba(38,58,53,0.05)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(38,58,53,0.12)] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <div className="relative h-32 bg-gradient-to-br from-brand-peach/60 to-brand-cream">
          {store.coverImageUrl ? (
            // biome-ignore lint/performance/noImgElement: covers come from the storage host
            <img
              src={store.coverImageUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover"
            />
          ) : null}
        </div>
        <div className="relative flex flex-1 flex-col gap-1.5 px-4 pt-8 pb-4">
          <span className="absolute -top-7 left-4 flex size-14 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-brand-cream text-brand shadow-sm">
            {store.logoUrl ? (
              // biome-ignore lint/performance/noImgElement: logos come from the storage host
              <img
                src={store.logoUrl}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            ) : (
              <Store aria-hidden="true" className="size-6" />
            )}
          </span>
          <h3 className="line-clamp-1 text-lg font-semibold text-brand-ink group-hover:text-brand">
            {store.name}
          </h3>
          <p className="text-xs text-muted-foreground">
            {store.city
              ? `${store.category.name} · ${store.city}`
              : store.category.name}
          </p>
          {store.description ? (
            <p className="line-clamp-2 text-sm text-muted-foreground">
              {store.description}
            </p>
          ) : null}
          <StarRating
            value={store.avgRating}
            count={store.reviewCount}
            className="mt-auto pt-2"
          />
        </div>
      </Link>
    </li>
  );
}

export async function FeaturedStores() {
  const stores = await safely(() => listFeaturedStores(10));
  if (!stores || stores.length === 0) {
    return null;
  }
  return (
    <section id="tiendas" aria-labelledby="stores-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <SectionHeading id="stores-heading">
            Tiendas destacadas
          </SectionHeading>
          <p className="mt-1 text-sm text-muted-foreground">
            Las tiendas mejor calificadas por sus clientes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/stores?near=1"
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-medium text-white transition-colors hover:bg-brand/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <LocateFixed aria-hidden="true" className="size-4" />
            Cerca de mí
          </Link>
          <Link
            href="/stores"
            className="inline-flex h-11 items-center gap-1 rounded-full border border-brand-line bg-white px-4 text-sm font-medium text-brand-ink transition-colors hover:border-brand/40 hover:text-brand focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Ver todas
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {stores.map((store) => (
          <StoreCard key={store.id} store={store} />
        ))}
      </ul>
    </section>
  );
}

function ProductCard({ product }: { product: FeaturedProduct }) {
  return (
    <li className="w-[calc((100%-1rem)/2)] shrink-0 snap-start sm:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)] xl:w-[calc((100%-4rem)/5)]">
      <Link
        href={`/products/${encodeURIComponent(product.id)}`}
        className="group flex h-full flex-col overflow-hidden rounded-2xl border border-brand-line bg-white shadow-[0_8px_24px_rgba(38,58,53,0.05)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_rgba(38,58,53,0.12)] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-brand-cream text-brand">
          {product.imageUrl ? (
            // biome-ignore lint/performance/noImgElement: images come from the storage host
            <img
              src={product.imageUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <Package aria-hidden="true" className="size-8 opacity-60" />
          )}
          {product.soldOut ? <SoldOutBadge /> : null}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-3 sm:p-4">
          <h3 className="line-clamp-2 text-sm leading-snug font-medium text-brand-ink group-hover:text-brand">
            {product.name}
          </h3>
          <p className="line-clamp-1 text-xs text-muted-foreground">
            {product.store.name}
          </p>
          <StarRating value={product.avgRating} count={product.reviewCount} />
          <p
            className={cn(
              "mt-auto pt-1 text-base font-semibold tabular-nums",
              product.price === null ? "text-muted-foreground" : "text-brand",
            )}
          >
            {product.price === null
              ? "Consultar precio"
              : formatProductPrice(product.price, product.currency)}
          </p>
        </div>
      </Link>
    </li>
  );
}

function ProductSection({
  id,
  title,
  description,
  products,
}: {
  id: string;
  title: string;
  description: string;
  products: FeaturedProduct[];
}) {
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id}>{title}</SectionHeading>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <ProductCarousel label={title}>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ProductCarousel>
    </section>
  );
}

export async function BestSellers() {
  const products = await safely(() => listBestSellers(10));
  if (!products || products.length === 0) {
    return null;
  }
  return (
    <ProductSection
      id="best-sellers-heading"
      title="Los 10 más vendidos"
      description="Lo que más están comprando en Chatel."
      products={products}
    />
  );
}

export async function FeaturedProducts() {
  const products = await safely(() => listFeaturedProducts(20));
  if (!products || products.length === 0) {
    return null;
  }
  return (
    <ProductSection
      id="products-heading"
      title="Productos para descubrir"
      description="Los productos mejor calificados."
      products={products}
    />
  );
}

/** Placeholder for a home section while its data loads. */
export function SectionSkeleton({ cards }: { cards: number }) {
  return (
    <div aria-hidden="true" className="space-y-4">
      <Skeleton className="h-9 w-56" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: cards }, (_, index) => (
          <Skeleton
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
            key={index}
            className="h-56 rounded-2xl"
          />
        ))}
      </div>
    </div>
  );
}
