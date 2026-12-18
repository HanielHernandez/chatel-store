"use client";

import { Clock, Eye, MapPin, Pencil } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { StoreCatalog, StoreCatalogSearch } from "@/components/store-catalog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { avatarUrl } from "@/lib/avatar";
import type { OpeningHours, StoreRecord, Weekday } from "@/lib/catalog";
import {
  closedDays,
  formatClock,
  formatDays,
  formatTimeRange,
  groupForDay,
  isOvernight,
  weekdays,
} from "@/lib/opening-hours";
import { cn } from "@/lib/utils";

const statusLabels: Record<string, string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activa",
  SUSPENDED: "Suspendida",
  CLOSED: "Cerrada",
};

const storeTimeZone = "America/Managua";

function nowInStore() {
  const parts = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: storeTimeZone,
  }).formatToParts(new Date());
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    day: read("weekday").toLowerCase() as Weekday,
    time: `${read("hour")}:${read("minute")}`,
  };
}

function todayHours(hours: OpeningHours | null) {
  if (!hours) {
    return null;
  }
  const now = nowInStore();
  const yesterday =
    weekdays[
      (weekdays.indexOf(now.day) + weekdays.length - 1) % weekdays.length
    ];
  const lateNight = groupForDay(hours, yesterday);
  if (lateNight && isOvernight(lateNight) && now.time < lateNight.close) {
    return `Abierto ahora · cierra a las ${formatClock(lateNight.close)}`;
  }
  const today = groupForDay(hours, now.day);
  if (!today) {
    return "Cerrado hoy";
  }
  return `Abierto hoy · ${formatTimeRange(today)}`;
}

function contactHref(store: StoreRecord) {
  const whatsapp = store.whatsapp?.replace(/\D/g, "");
  if (whatsapp) {
    return `https://wa.me/${whatsapp}`;
  }
  if (store.phone?.trim()) {
    return `tel:${store.phone.replace(/\s/g, "")}`;
  }
  if (store.email.trim()) {
    return `mailto:${store.email}`;
  }
  return null;
}

/** The address with the city after it, unless the address already says it. */
function placeLine(store: StoreRecord): string {
  const address = store.address?.trim() ?? "";
  const city = store.city?.trim() ?? "";
  if (!city || address.toLowerCase().includes(city.toLowerCase())) {
    return address || city;
  }
  return address ? `${address}, ${city}` : city;
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-brand-ink">{value?.trim() || "Sin dato"}</dd>
    </div>
  );
}

function OpeningHoursList({ hours }: { hours: OpeningHours }) {
  const closed = closedDays(hours);
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {hours.map((group) => (
        <Detail
          key={group.days.join("-")}
          label={formatDays(group.days)}
          value={formatTimeRange(group)}
        />
      ))}
      {closed.length > 0 ? (
        <Detail label={formatDays(closed)} value="Cerrado" />
      ) : null}
    </dl>
  );
}

function StoreBanner({
  name,
  coverImageUrl,
}: {
  name: string;
  coverImageUrl: string | null;
}) {
  if (coverImageUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: the banner is an external upload URL
      <img
        src={coverImageUrl}
        alt={`Banner de ${name}`}
        className="h-56 w-full object-cover sm:h-72"
      />
    );
  }

  return (
    <div
      aria-label={`Banner de ${name}`}
      className="relative h-56 w-full overflow-hidden bg-linear-to-br from-brand-peach via-brand to-[#e08a45] sm:h-72"
      role="img"
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 h-full w-full text-white/25"
        viewBox="0 0 800 280"
        preserveAspectRatio="none"
      >
        <path
          d="M0 190 C 140 140, 220 250, 360 200 S 560 120, 800 180"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        <path
          d="M40 70 C 180 20, 260 120, 420 70 S 640 10, 800 80"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
        <circle cx="680" cy="70" r="46" fill="currentColor" opacity="0.35" />
      </svg>
    </div>
  );
}

function StoreLogo({
  name,
  logoUrl,
}: {
  name: string;
  logoUrl: string | null;
}) {
  const className =
    "size-24 rounded-full border-4 border-white object-cover shadow-md sm:size-28";

  if (logoUrl) {
    return (
      // biome-ignore lint/performance/noImgElement: the logo is an external upload URL
      <img src={logoUrl} alt={`Logo de ${name}`} className={className} />
    );
  }

  return (
    <Image
      src={avatarUrl(name)}
      alt={`Logo de ${name}`}
      width={112}
      height={112}
      className={className}
    />
  );
}

function ImageEditButton({
  label,
  className,
  onClick,
}: {
  label: string;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-100 transition-opacity focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
        className,
      )}
    >
      <Pencil aria-hidden="true" className="size-5" />
    </button>
  );
}

/** The store's description, contact details and opening hours. */
function StoreInfo({ store }: { store: StoreRecord }) {
  const description = store.description?.trim() || "";
  return (
    <>
      {description ? (
        <p className="max-w-3xl text-sm text-brand-ink">{description}</p>
      ) : (
        <p className="text-sm text-muted-foreground">Sin descripción.</p>
      )}
      <dl className="grid gap-4 sm:grid-cols-2">
        <Detail label="Ciudad" value={store.city} />
        <Detail label="Dirección" value={store.address} />
        <Detail
          label="Ubicación"
          value={
            store.latitude != null && store.longitude != null
              ? `${store.latitude}, ${store.longitude}`
              : null
          }
        />
        <Detail label="Teléfono" value={store.phone} />
        <Detail label="WhatsApp" value={store.whatsapp} />
        <Detail label="Correo" value={store.email} />
      </dl>
      {store.openingHours ? (
        <OpeningHoursList hours={store.openingHours} />
      ) : null}
    </>
  );
}

export function StoreProfile({
  store,
  editable = false,
  editing = false,
  onEditBanner,
  onEditLogo,
  onEditInfo,
  children,
}: {
  store: StoreRecord;
  editable?: boolean;
  editing?: boolean;
  onEditBanner?: () => void;
  onEditLogo?: () => void;
  onEditInfo?: () => void;
  children?: ReactNode;
}) {
  const [hoursToday, setHoursToday] = useState<string | null>(null);
  const [tab, setTab] = useState("products");
  const contact = editable ? null : contactHref(store);
  const description = store.description?.trim() || "";

  useEffect(() => {
    setHoursToday(todayHours(store.openingHours));
  }, [store.openingHours]);

  return (
    <article className="space-y-8">
      <div>
        <div
          data-tour={editable ? "store-images" : undefined}
          className="group relative overflow-hidden rounded-3xl"
        >
          <StoreBanner name={store.name} coverImageUrl={store.coverImageUrl} />
          {editable && onEditBanner ? (
            <ImageEditButton
              label={`Editar banner de ${store.name}`}
              onClick={onEditBanner}
            />
          ) : null}
        </div>
        <div className="relative z-10 -mt-16 px-3 sm:-mt-20 sm:px-8">
          <div className="rounded-3xl border border-brand-line bg-white px-5 py-5 shadow-[0_12px_40px_rgba(38,58,53,0.08)] sm:px-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="group relative -mt-14 size-24 shrink-0 sm:-mt-16 sm:size-28">
                <StoreLogo name={store.name} logoUrl={store.logoUrl} />
                {editable && onEditLogo ? (
                  <ImageEditButton
                    label={`Editar logo de ${store.name}`}
                    className="rounded-full"
                    onClick={onEditLogo}
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-serif text-3xl tracking-tight text-brand-ink sm:text-4xl">
                    {store.name}
                  </h1>
                  {editable ? (
                    <Badge variant="secondary">
                      {statusLabels[store.status] ?? store.status}
                    </Badge>
                  ) : null}
                </div>
                {description ? (
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {description}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-col gap-1.5 text-sm text-brand-ink">
                  {store.address?.trim() || store.city ? (
                    <p className="flex items-center gap-2">
                      <MapPin
                        aria-hidden="true"
                        className="size-4 shrink-0 text-brand"
                      />
                      {placeLine(store)}
                    </p>
                  ) : null}
                  {hoursToday ? (
                    <p className="flex items-center gap-2">
                      <Clock
                        aria-hidden="true"
                        className="size-4 shrink-0 text-brand"
                      />
                      {hoursToday}
                    </p>
                  ) : null}
                </div>
              </div>
              {editable && !editing ? (
                <div data-tour="store-edit" className="flex flex-wrap gap-2">
                  <Link
                    href={`/stores/${encodeURIComponent(store.slug)}`}
                    className={buttonVariants({
                      variant: "outline",
                      className: "h-11 rounded-full px-5",
                    })}
                  >
                    <Eye />
                    Vista previa
                  </Link>
                  {onEditInfo ? (
                    <Button
                      type="button"
                      className="h-11 rounded-full px-5"
                      onClick={onEditInfo}
                    >
                      <Pencil />
                      Editar
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {contact ? (
                <a
                  href={contact}
                  className={buttonVariants({
                    className: "h-11 rounded-full px-5",
                  })}
                >
                  Contactar tienda
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      {children ??
        (editable ? (
          // The owner's dashboard: only the store's details, to edit them.
          <section className="space-y-4 px-1">
            <h2 className="font-serif text-2xl text-brand-ink">Información</h2>
            <StoreInfo store={store} />
          </section>
        ) : (
          <Tabs
            value={tab}
            onValueChange={(value) => setTab(String(value))}
            className="gap-8"
          >
            <div className="flex items-center gap-4  border-brand-line">
              <TabsList
                variant="line"
                aria-label="Secciones de la tienda"
                className="h-11 shrink-0 gap-4"
              >
                <TabsTrigger value="products" className="px-1 text-base">
                  Productos
                </TabsTrigger>
                <TabsTrigger value="info" className="px-1 text-base">
                  Información
                </TabsTrigger>{" "}
              </TabsList>
              {/* Searching from the information tab shows the results. */}
              <StoreCatalogSearch
                className="ml-auto min-w-0 flex-1 mb-4 sm:w-72 sm:flex-none"
                onSearch={() => setTab("products")}
              />
            </div>
            <TabsContent value="products">
              <StoreCatalog storeId={store.id} />
            </TabsContent>
            <TabsContent
              value="info"
              className="flex flex-col gap-5 rounded-3xl border border-brand-line bg-white p-5 shadow-[0_12px_40px_rgba(38,58,53,0.06)] sm:p-8"
            >
              <h2 className="sr-only">Información</h2>
              <StoreInfo store={store} />
            </TabsContent>
          </Tabs>
        ))}
    </article>
  );
}
