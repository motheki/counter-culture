import { Link, type LinkProps } from "@void/react";

/** Prefetch on hover, press, focus or touch. Long tables never prefetch on scroll. */
export function IntentLink(props: LinkProps) {
  return <Link prefetch="hover" cacheFor="5m" {...props} />;
}
