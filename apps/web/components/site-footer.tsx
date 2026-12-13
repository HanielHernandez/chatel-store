import Link from "next/link";
import { privacyPath, termsPath } from "@/lib/legal";

export function SiteFooter() {
  return (
    <footer className="bg-brand-ink px-4 py-10 text-white">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-serif text-2xl">chatel.</p>
          <p className="mt-2 text-sm text-brand-peach">
            Descubrí. Elegí. Comprá. El comercio confirma disponibilidad y la
            entrega.
          </p>
        </div>
        <nav
          aria-label="Legal"
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80"
        >
          <Link href={termsPath} className="hover:text-white hover:underline">
            Términos y condiciones
          </Link>
          <Link href={privacyPath} className="hover:text-white hover:underline">
            Política de privacidad
          </Link>
        </nav>
      </div>
    </footer>
  );
}
