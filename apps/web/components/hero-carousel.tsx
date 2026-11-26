"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

const slides = [
  {
    kicker: "Comercio local",
    title: "Descubrí. Elegí. Comprá.",
    text: "Tiendas de Nicaragua en un solo lugar. El negocio confirma el pedido.",
  },
  {
    kicker: "Moda",
    title: "Anne & Mona en Altamira.",
    text: "Lino, color y piezas hechas para el clima de Managua.",
  },
  {
    kicker: "Alimentos",
    title: "Repostería de la semana.",
    text: "Dulce Horneado confirma el pedido y coordina el retiro o el envío.",
  },
];

export function HeroCarousel() {
  const [index, setIndex] = useState(0);
  const slide = slides[index] ?? slides[0];

  function show(next: number) {
    setIndex((next + slides.length) % slides.length);
  }

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Destacados"
      className="relative overflow-hidden rounded-3xl bg-brand-ink px-6 py-10 text-white sm:px-10 sm:py-14"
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
        className="pointer-events-none absolute top-10 right-24 hidden h-40 w-28 rounded-2xl bg-brand-cream sm:block"
      />
      <p className="text-sm font-semibold tracking-wide text-brand-peach uppercase">
        {slide.kicker}
      </p>
      <h1 className="mt-4 max-w-xl font-serif text-5xl leading-tight sm:text-6xl">
        {slide.title}
      </h1>
      <p className="mt-4 max-w-xl text-lg text-brand-cream">{slide.text}</p>
      <a
        href="#tiendas"
        className={buttonVariants({
          className: "mt-8 h-11 rounded-full px-5",
        })}
      >
        Explorar tiendas
      </a>
      <div className="mt-8 flex items-center gap-3">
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
          {slides.map((item, slideIndex) => (
            <button
              key={item.kicker}
              type="button"
              aria-label={`Mostrar ${item.kicker}`}
              aria-current={slideIndex === index ? "true" : undefined}
              className={`size-2.5 rounded-full ${slideIndex === index ? "bg-brand-peach" : "bg-white/50"}`}
              onClick={() => show(slideIndex)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
