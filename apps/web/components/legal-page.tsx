import Link from "next/link";
import type { ReactNode } from "react";
import {
  legalContactEmail,
  legalUpdatedAt,
  privacyPath,
  termsPath,
} from "@/lib/legal";

/** A readable long-form page for the terms and the privacy policy. */
export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-10 pb-20 sm:pt-14">
      <h1 className="font-serif text-4xl sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Última actualización: {legalUpdatedAt}
      </p>
      <div className="mt-6 text-lg leading-relaxed">{intro}</div>
      <div className="mt-10 space-y-10">{children}</div>
    </main>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="font-serif text-2xl">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-foreground/90 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  );
}

export function LegalContactLink() {
  return (
    <a
      href={`mailto:${legalContactEmail}`}
      className="font-medium underline underline-offset-4"
    >
      {legalContactEmail}
    </a>
  );
}

export function LegalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className="font-medium underline underline-offset-4">
      {children}
    </Link>
  );
}

/** "By continuing you accept…" under a signup or order button. */
export function LegalConsentNote({
  action,
  className,
}: {
  action: string;
  className?: string;
}) {
  return (
    <p className={className ?? "text-center text-xs text-muted-foreground"}>
      Al {action} aceptás los{" "}
      <Link
        href={termsPath}
        target="_blank"
        className="underline underline-offset-4"
      >
        Términos y condiciones
      </Link>{" "}
      y la{" "}
      <Link
        href={privacyPath}
        target="_blank"
        className="underline underline-offset-4"
      >
        Política de privacidad
      </Link>{" "}
      de Chatel.
    </p>
  );
}
