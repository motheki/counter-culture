import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
} from "@/components/ui/empty";
export default function NotFound() {
  return (
    <section data-testid="nfl-not-found" className="py-12">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            <h1>Not in the playbook.</h1>
          </EmptyTitle>
          <EmptyDescription>No page or season matches this address.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <a href="/" className={buttonVariants()}>
            Go home
          </a>
        </EmptyContent>
      </Empty>
    </section>
  );
}
