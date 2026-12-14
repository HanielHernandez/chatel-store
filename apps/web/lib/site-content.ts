import { apiRequest } from "@/lib/api";

export type SiteNotice = {
  message: string;
  linkUrl: string | null;
  linkLabel: string | null;
};

export type SiteBanner = {
  id: string;
  kicker: string | null;
  title: string | null;
  text: string | null;
  linkUrl: string | null;
  linkLabel: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
};

export type PublicSiteContent = {
  notice: SiteNotice | null;
  banners: SiteBanner[];
};

export type AdminNotice = SiteNotice & {
  visible: boolean;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
};

export type AdminBanner = SiteBanner & {
  sortOrder: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

export type NoticeInput = Omit<AdminNotice, "updatedAt">;
export type BannerInput = Omit<AdminBanner, "id" | "sortOrder">;

/** What the site shows now: only the visible notice and active banners. */
export function getSiteContent() {
  return apiRequest<PublicSiteContent>("/api/site-content");
}

/** Everything, hidden and scheduled items too, for an admin. */
export function getAdminSiteContent() {
  return apiRequest<{ notice: AdminNotice | null; banners: AdminBanner[] }>(
    "/api/site-content/admin",
  );
}

export function saveNotice(input: NoticeInput) {
  return apiRequest<AdminNotice>("/api/site-content/notice", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function createBanner(input: BannerInput) {
  return apiRequest<AdminBanner>("/api/site-content/banners", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateBanner(id: string, input: BannerInput) {
  return apiRequest<AdminBanner>(`/api/site-content/banners/${id}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function deleteBanner(id: string) {
  return apiRequest<{ id: string }>(`/api/site-content/banners/${id}`, {
    method: "DELETE",
  });
}

export function reorderBanners(ids: string[]) {
  return apiRequest<AdminBanner[]>("/api/site-content/banners/order", {
    method: "PUT",
    body: JSON.stringify({ ids }),
  });
}

/** Whether a link leaves the site, to open it in a new tab. */
export function isExternalLink(url: string): boolean {
  return /^https?:\/\//i.test(url);
}
