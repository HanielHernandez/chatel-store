import { PackageX } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/** A product that does not exist, or is no longer for sale. */
export default function ProductNotFound() {
  return (
    <Empty className="my-8 rounded-3xl border border-dashed border-brand-line bg-white px-6 py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <PackageX aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>Este producto no está disponible</EmptyTitle>
        <EmptyDescription>
          Puede que la tienda lo haya retirado o que el enlace esté incompleto.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link
          href="/"
          className={buttonVariants({ className: "h-11 rounded-full px-6" })}
        >
          Explorar tiendas
        </Link>
      </EmptyContent>
    </Empty>
  );
}
