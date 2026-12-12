import type { Metadata } from "next";
import { UsersManager } from "@/components/users-manager";

export const metadata: Metadata = {
  title: "Usuarios · Chatel",
};

export default function UsersPage() {
  return <UsersManager />;
}
