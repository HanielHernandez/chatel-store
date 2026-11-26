export function avatarUrl(name: string): string {
  const params = new URLSearchParams({
    name,
    background: "F47735",
    color: "fff",
    size: "128",
    bold: "true",
    length: "2",
    format: "png",
  });
  return `https://ui-avatars.com/api/?${params.toString()}`;
}
