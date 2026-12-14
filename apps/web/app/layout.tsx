import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { CustomerTour } from "@/components/customer-tour";
import { NotificationsProvider } from "@/components/notifications";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isStaging } from "@/lib/app-env";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: isStaging ? "[Staging] Chatel" : "Chatel",
  description: "Descubrí. Elegí. Comprá. El comercio local de Nicaragua.",
  ...(isStaging ? { robots: { index: false, follow: false } } : {}),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <TooltipProvider>
          {/* One notification stream for every page, the buyer's and the dashboard's. */}
          <NotificationsProvider>
            {children}
            <CustomerTour />
          </NotificationsProvider>
        </TooltipProvider>
      </body>
    </html>
  );
}
