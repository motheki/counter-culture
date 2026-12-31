"use client";
import { IntentLink as Link } from "@/components/intent-link";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
export default function ErrorPage() {
  return (
    <section data-testid="nfl-route-error" className="mx-auto flex max-w-xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">A pause in play.</h1>
      <Alert>
        <AlertTitle>This page is temporarily unavailable</AlertTitle>
        <AlertDescription>Please try again in a moment.</AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => location.reload()}>Try again</Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          Go home
        </Link>
      </div>
    </section>
  );
}
