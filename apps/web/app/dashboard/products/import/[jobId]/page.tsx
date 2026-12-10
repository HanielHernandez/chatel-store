import type { Metadata } from "next";
import { ImportJobView } from "@/components/import-job";

export const metadata: Metadata = {
  title: "Revisar importación · Chatel",
};

export default async function ImportJobPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  return <ImportJobView jobId={jobId} />;
}
