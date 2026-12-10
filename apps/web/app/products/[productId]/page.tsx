import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import {
  ProductDetails,
  ProductDetailsSkeleton,
} from "@/components/product-details";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ApiRequestError } from "@/lib/api";
import { getPublicProduct, type PublicProduct } from "@/lib/products";

type Props = { params: Promise<{ productId: string }> };

/**
 * The product, or null when it is not public: a draft, archived, deleted,
 * or a malformed id. Cached per request so the metadata and the page share
 * one API call.
 */
const loadProduct = cache(
  async (productId: string): Promise<PublicProduct | null> => {
    try {
      return await getPublicProduct(productId);
    } catch (error) {
      if (
        error instanceof ApiRequestError &&
        (error.status === 404 || error.status === 400)
      ) {
        return null;
      }
      throw error;
    }
  },
);

function summary(product: PublicProduct): string {
  const text = product.description?.replace(/\s+/g, " ").trim();
  if (text) {
    return text.length > 160 ? `${text.slice(0, 157)}…` : text;
  }
  return `${product.name} en ${product.store.name}, en Chatel.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { productId } = await params;
  const product = await loadProduct(productId);
  if (!product) {
    return { title: "Producto no encontrado · Chatel" };
  }
  const title = `${product.name} · ${product.store.name} · Chatel`;
  const description = summary(product);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: product.images.slice(0, 1),
    },
  };
}

export default function ProductPage({ params }: Props) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 pt-6 pb-40 sm:pt-8 md:pb-16">
        <Suspense fallback={<ProductDetailsSkeleton />}>
          <ProductRoute params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

async function ProductRoute({ params }: Props) {
  const { productId } = await params;
  const product = await loadProduct(productId);
  if (!product) {
    notFound();
  }
  return <ProductDetails product={product} />;
}
