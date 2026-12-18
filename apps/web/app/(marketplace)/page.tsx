import { Suspense } from "react";
import {
  BestSellers,
  FeaturedProducts,
  FeaturedStores,
  HomeBanners,
  HomeCategories,
  SectionSkeleton,
} from "@/components/home-sections";
import { Skeleton } from "@/components/ui/skeleton";

// Rendered on each request, so the featured lists are never frozen at build time.
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-12 px-4 py-8">
      <Suspense
        fallback={<Skeleton className="h-80 w-full rounded-3xl sm:h-96" />}
      >
        <HomeBanners />
      </Suspense>
      <Suspense fallback={<SectionSkeleton cards={7} />}>
        <HomeCategories />
      </Suspense>
      <Suspense fallback={<SectionSkeleton cards={5} />}>
        <FeaturedStores />
      </Suspense>
      <Suspense fallback={<SectionSkeleton cards={5} />}>
        <BestSellers />
      </Suspense>
      <Suspense fallback={<SectionSkeleton cards={10} />}>
        <FeaturedProducts />
      </Suspense>
    </main>
  );
}
