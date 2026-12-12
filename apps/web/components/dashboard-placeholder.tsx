import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function DashboardPlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section className="space-y-4">
      <PageHeader title={title} />
      <Card className="max-w-xl border-brand-line">
        <CardHeader>
          <Badge variant="secondary" className="w-fit">
            Próximamente
          </Badge>
          <CardTitle>Esta sección todavía no está disponible</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
      </Card>
    </section>
  );
}
