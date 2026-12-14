import { z } from "zod";

/** A path on the site ("/terms", "#tiendas") or an https URL. */
const linkUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) =>
      (value.startsWith("/") && !value.startsWith("//")) ||
      value.startsWith("#") ||
      /^https:\/\/[^\s/]+\.[^\s]+$/i.test(value),
    { error: "Usá una ruta del sitio (/...) o un enlace https://." },
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const optionalDate = z.iso
  .datetime({ offset: true })
  .nullable()
  .optional()
  .transform((value) => (value ? new Date(value) : null));

function datesInOrder(value: { startsAt?: Date | null; endsAt?: Date | null }) {
  return !value.startsAt || !value.endsAt || value.startsAt < value.endsAt;
}

const datesError = {
  error: "La fecha de fin debe ser después de la de inicio.",
  path: ["endsAt"],
};

export const noticeSchema = z
  .object({
    message: z.string().trim().min(1).max(200),
    linkUrl: linkUrl
      .nullable()
      .optional()
      .transform((v) => v || null),
    linkLabel: optionalText(40),
    visible: z.boolean(),
    startsAt: optionalDate,
    endsAt: optionalDate,
  })
  .refine(datesInOrder, datesError);

const bannerFields = z.object({
  kicker: optionalText(40),
  title: optionalText(80),
  text: optionalText(200),
  linkUrl: linkUrl
    .nullable()
    .optional()
    .transform((v) => v || null),
  linkLabel: optionalText(30),
  imageUrl: z.url().max(1000).nullable().optional(),
  mobileImageUrl: z.url().max(1000).nullable().optional(),
  active: z.boolean().optional(),
  startsAt: optionalDate,
  endsAt: optionalDate,
});

const contentError = {
  error: "Un banner necesita una imagen o un título.",
  path: ["title"],
};

export const createBannerSchema = bannerFields
  .refine(datesInOrder, datesError)
  .refine((value) => Boolean(value.imageUrl || value.title), contentError);

/** A banner is saved whole: the form always sends every field. */
export const updateBannerSchema = createBannerSchema;

export const reorderBannersSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(100),
});

export type NoticeInput = z.infer<typeof noticeSchema>;
export type BannerInput = z.infer<typeof createBannerSchema>;

export type NoticeResponse = {
  message: string;
  linkUrl: string | null;
  linkLabel: string | null;
  visible: boolean;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
};

export type BannerResponse = {
  id: string;
  kicker: string | null;
  title: string | null;
  text: string | null;
  linkUrl: string | null;
  linkLabel: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  sortOrder: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

/** What the public site shows now. */
export type PublicSiteContent = {
  notice: Pick<NoticeResponse, "message" | "linkUrl" | "linkLabel"> | null;
  banners: Omit<
    BannerResponse,
    "sortOrder" | "active" | "startsAt" | "endsAt"
  >[];
};

/** Everything, for the admin screen. */
export type AdminSiteContent = {
  notice: NoticeResponse | null;
  banners: BannerResponse[];
};
