import { declaredBot, refuseBot } from "@/lib/declared-bot";

/** Turn declared bots away before a page renders. robots.txt stays readable so
 * a crawler that asks first is told to stay out. */
export function proxy(request: Request): Response | undefined {
  if (!declaredBot(request.headers.get("user-agent"))) return;
  return refuseBot();
}

export const config = {
  matcher: ["/((?!robots\\.txt$|_next/static/).*)"],
};
