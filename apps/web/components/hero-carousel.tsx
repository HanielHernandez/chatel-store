"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { isExternalLink, type SiteBanner } from "@/lib/site-content";
import { cn } from "@/lib/utils";

const autoplayMs = 7000;

/** The link of a slide, when it has one. */
function SlideLink({
  banner,
  className,
}: {
  banner: SiteBanner;
  className?: string;
}) {
  if (!banner.linkUrl) {
    return null;
  }
  const external = isExternalLink(banner.linkUrl);
  return (
    <a
      href={banner.linkUrl}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={buttonVariants({
        className: cn("h-11 rounded-full px-5", className),
      })}
    >
      {banner.linkLabel || "Ver más"}
    </a>
  );
}

/**
 * One slide. With an image, the image is the slide and its texts, if any,
 * go over it; without one, the texts show on the brand colors.
 */
export function BannerSlide({
  banner,
  forceMobile = false,
  children,
}: {
  banner: SiteBanner;
  /** Shows the phone layout and image whatever the screen, for a preview. */
  forceMobile?: boolean;
  /** The carousel controls, under the texts. */
  children?: React.ReactNode;
}) {
  const image = forceMobile
    ? (banner.mobileImageUrl ?? banner.imageUrl)
    : banner.imageUrl;
  const hasText = Boolean(banner.kicker || banner.title || banner.text);

  if (banner.imageUrl) {
    return (
      <div
        className={cn(
          "relative overflow-hidden rounded-3xl bg-brand-ink text-white",
          forceMobile ? "aspect-square" : "aspect-square sm:aspect-[8/3]",
        )}
      >
        <picture>
          {!forceMobile && banner.mobileImageUrl ? (
            <source media="(max-width: 639px)" srcSet={banner.mobileImageUrl} />
          ) : null}
          {/* biome-ignore lint/performance/noImgElement: banners are served from public storage */}
          <img
            src={image ?? banner.imageUrl}
            alt={banner.title ?? ""}
            className="absolute inset-0 size-full object-cover"
          />
        </picture>
        {hasText || banner.linkUrl || children ? (
          <div
            className={cn(
              "absolute inset-0 flex flex-col justify-end p-6",
              !forceMobile && "sm:p-10",
              (hasText || children) &&
                "bg-gradient-to-t from-black/70 via-black/25 to-transparent",
            )}
          >
            {banner.kicker ? (
              <p className="text-sm font-semibold tracking-wide text-brand-peach uppercase">
                {banner.kicker}
              </p>
            ) : null}
            {banner.title ? (
              <h1
                className={cn(
                  "mt-2 max-w-xl font-serif text-3xl leading-tight",
                  !forceMobile && "sm:text-5xl",
                )}
              >
                {banner.title}
              </h1>
            ) : null}
            {banner.text ? (
              <p className="mt-2 max-w-xl text-brand-cream">{banner.text}</p>
            ) : null}
            <SlideLink banner={banner} className="mt-5 w-fit" />
            {children}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl bg-brand-ink px-6 py-10 text-white",
        !forceMobile && "sm:px-10 sm:py-14",
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 right-10 size-40 rounded-full bg-brand"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-6 bottom-6 size-24 rounded-full bg-brand-peach"
      />
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-10 right-24 hidden h-40 w-28 rounded-2xl bg-brand-cream",
          !forceMobile && "sm:block",
        )}
      />
      <div className="relative">
        {banner.kicker ? (
          <p className="text-sm font-semibold tracking-wide text-brand-peach uppercase">
            {banner.kicker}
          </p>
        ) : null}
        <h1
          className={cn(
            "mt-4 max-w-xl font-serif text-5xl leading-tight",
            !forceMobile && "sm:text-6xl",
          )}
        >
          {banner.title}
        </h1>
        {banner.text ? (
          <p className="mt-4 max-w-xl text-lg text-brand-cream">
            {banner.text}
          </p>
        ) : null}
        <SlideLink banner={banner} className="mt-8" />
        {children}
      </div>
    </div>
  );
}

/** The home carousel. One banner shows alone; none shows nothing. */
export function HeroCarousel({ banners }: { banners: SiteBanner[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = banners.length;

  // `index` restarts the timer after a manual change of slide.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (count < 2 || paused) {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setTimeout(
      () => setIndex((current) => (current + 1) % count),
      autoplayMs,
    );
    return () => window.clearTimeout(timer);
  }, [count, paused, index]);

  if (count === 0) {
    return null;
  }

  const banner = banners[index % count] ?? banners[0];
  if (!banner) {
    return null;
  }

  function show(next: number) {
    setIndex((next + count) % count);
  }

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Destacados"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <BannerSlide banner={banner}>
        {count > 1 ? (
          <div className="mt-6 flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rounded-full border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
              aria-label="Anterior"
              onClick={() => show(index - 1)}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rounded-full border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
              aria-label="Siguiente"
              onClick={() => show(index + 1)}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
            <div className="flex gap-2">
              {banners.map((item, slideIndex) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`Mostrar banner ${slideIndex + 1}`}
                  aria-current={slideIndex === index ? "true" : undefined}
                  className={`size-2.5 rounded-full ${slideIndex === index ? "bg-brand-peach" : "bg-white/50"}`}
                  onClick={() => show(slideIndex)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </BannerSlide>
    </section>
  );
}
