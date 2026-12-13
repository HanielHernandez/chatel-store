import { Suspense } from "react";
import { HeroCarousel } from "@/components/hero-carousel";
import {
  FeaturedProducts,
  FeaturedStores,
  HomeCategories,
  SectionSkeleton,
} from "@/components/home-sections";

// Rendered on each request, so the featured lists are never frozen at build time.
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-12 px-4 py-8">
      <HeroCarousel />
      <Suspense fallback={<SectionSkeleton cards={7} />}>
        <HomeCategories />
      </Suspense>
      <Suspense fallback={<SectionSkeleton cards={5} />}>
        <FeaturedStores />
      </Suspense>
      <Suspense fallback={<SectionSkeleton cards={10} />}>
        <FeaturedProducts />
      </Suspense>
    </main>
  );
}
