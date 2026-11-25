import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-24">
      <div className="flex max-w-md flex-col items-center gap-3 text-center">
        <h1 className="text-4xl font-semibold tracking-tight">Chatel</h1>
        <p className="text-muted-foreground">
          Next.js, TypeScript, Tailwind CSS, and shadcn/ui.
        </p>
      </div>
      <div className="flex gap-3">
        <Button>Get started</Button>
        <Button variant="outline">Learn more</Button>
      </div>
    </main>
  );
}
