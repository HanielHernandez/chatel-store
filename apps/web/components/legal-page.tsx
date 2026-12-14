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

/**
 * Required "I read and accept" checkbox for creating an account. The form
 * must also send `acceptTerms: true`; the API refuses sign-ups without it.
 */
export function LegalConsentCheckbox({
  id = "accept-terms",
  name = "acceptTerms",
  checked,
  onCheckedChange,
}: {
  id?: string;
  name?: string;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-brand-line bg-brand-cream/60 p-3">
      <input
        id={id}
        name={name}
        type="checkbox"
        required
        checked={checked}
        onChange={
          onCheckedChange
            ? (event) => onCheckedChange(event.target.checked)
            : undefined
        }
        className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand-ink"
      />
      <label htmlFor={id} className="cursor-pointer text-sm leading-snug">
        Leí y acepto los{" "}
        <Link
          href={termsPath}
          target="_blank"
          className="font-medium underline underline-offset-4"
        >
          Términos y condiciones
        </Link>{" "}
        y la{" "}
        <Link
          href={privacyPath}
          target="_blank"
          className="font-medium underline underline-offset-4"
        >
          Política de privacidad
        </Link>{" "}
        de Chatel.
      </label>
    </div>
  );
}
