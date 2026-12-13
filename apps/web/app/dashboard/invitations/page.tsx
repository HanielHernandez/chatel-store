import type { Metadata } from "next";
import { OwnerInvitations } from "@/components/owner-invitations";

export const metadata: Metadata = {
  title: "Invitaciones · Chatel",
};

export default function InvitationsPage() {
  return <OwnerInvitations />;
}
