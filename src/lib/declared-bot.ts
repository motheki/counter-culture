/** Clients that say they are a crawler, a script or an automated browser.
 * Nearly every request the site received came from such clients walking one
 * unique page at a time, each a render and a database read nobody looked at.
 * Link previews are refused with the rest: they name themselves as bots.
 * The zone's firewall holds the same words in a rule of its own and turns
 * these clients away before the Worker starts: change one, change the other. */
const DECLARED =
  /bot|crawl|spider|slurp|scrap|python|curl|wget|httpclient|go-http|okhttp|axios|node-fetch|headless/i;

/** A phone brand whose name a browser on its handsets reports. */
const DEVICE = /\bcubot\b/gi;

export const declaredBot = (userAgent: string | null): boolean =>
  userAgent !== null && DECLARED.test(userAgent.replace(DEVICE, ""));

/** The December crawl claimed to be mobile Chrome but requested one detail
 * page after another without the headers Chrome sends on navigation. Check
 * the original Worker request, where Cloudflare supplies the HTTP version. */
export function footballCrawler(request: Request): boolean {
  const { headers } = request;
  return (
    request.method === "GET" &&
    request.cf?.httpProtocol === "HTTP/1.1" &&
    headers.get("accept") === "*/*" &&
    !headers.has("accept-language") &&
    !headers.has("sec-fetch-mode") &&
    !headers.has("x-voidpages") &&
    /Chrome\/\d+[.\d]* Mobile Safari\//.test(headers.get("user-agent") ?? "") &&
    /^\/(college|nfl)\/(teams|players|games)\/[^/]+$/.test(new URL(request.url).pathname)
  );
}

export function refuseBot() {
  return new Response("Automated clients are not served. See /robots.txt.\n", {
    status: 403,
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}
