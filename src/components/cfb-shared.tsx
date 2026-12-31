import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/layout/page-header";
export function CfbUnavailable({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-4" data-testid="cfb-data-error">
      <PageHeader title={title} />
      <Alert>
        <AlertTitle>Data is temporarily unavailable</AlertTitle>
        <AlertDescription>Please try again shortly.</AlertDescription>
      </Alert>
    </section>
  );
}

export function CfbEmpty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** A page's caveats as one quiet line. Sources are credited on /sources only. */
export function CfbNote({ children }: { children: ReactNode }) {
  return (
    <p data-testid="cfb-note" className="text-xs text-muted-foreground">
      {children}
    </p>
  );
}
