export const maxImageBytes = 5 * 1024 * 1024;

export const imageKinds = [
  "logo",
  "cover",
  "product",
  "avatar",
  "banner",
] as const;

export type ImageKind = (typeof imageKinds)[number];

export type InspectedImage = {
  contentType: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
};

export function inspectImage(bytes: Uint8Array): InspectedImage | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { contentType: "image/png", extension: "png" };
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }

  return null;
}

export function imageObjectKey(
  kind: ImageKind,
  extension: InspectedImage["extension"],
  id: string,
): string {
  if (kind === "product") {
    return `${productImagePrefix}${id}.${extension}`;
  }
  if (kind === "avatar") {
    return `${avatarImagePrefix}${id}.${extension}`;
  }
  if (kind === "banner") {
    return `site/banners/${id}.${extension}`;
  }
  const folder = kind === "logo" ? "logos" : "covers";
  return `stores/${folder}/${id}.${extension}`;
}

/** Where profile pictures are stored; a profile only accepts URLs under it. */
export const avatarImagePrefix = "avatars/";

/** Where product images are stored; a product only accepts URLs under it. */
export const productImagePrefix = "products/";

/**
 * The uploaded file's name, kept only to show it: without any folder,
 * control characters or extra length. Null when nothing is left.
 */
export function displayName(value: string): string | null {
  const base = value.split(/[\\/]/).pop() ?? "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: strips control characters.
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return clean === "" ? null : clean.slice(0, 255);
}
