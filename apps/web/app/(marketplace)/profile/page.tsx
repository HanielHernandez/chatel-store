import type { Metadata } from "next";
import { MyProfile } from "@/components/my-profile";

export const metadata: Metadata = {
  title: "Mi perfil · Chatel",
  robots: { index: false },
};

export default function ProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pt-6 pb-16 sm:pt-8">
      <MyProfile />
    </main>
  );
}
