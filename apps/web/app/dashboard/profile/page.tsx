import type { Metadata } from "next";
import { OwnerProfile } from "@/components/owner-profile";

export const metadata: Metadata = {
  title: "Mi perfil · Chatel",
};

export default function ProfilePage() {
  return <OwnerProfile />;
}
