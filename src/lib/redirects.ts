/** Keep old bookmarks and their season, search terms and other filters. */
export function movedPage(url: URL): Response | undefined {
  const path = url.pathname.replace(/\/$/, "");
  if (/^\/(players|teams|games)(\/[^/]+)?$/.test(path)) {
    url.pathname = "/nfl" + path;
  } else if (path === "/college/search") {
    url.pathname = "/college/players";
    const search = url.searchParams.get("query");
    if (search !== null) {
      url.searchParams.delete("query");
      url.searchParams.set("q", search);
    }
  } else if (path === "/methodology") {
    url.pathname = "/sources";
    url.hash = "methodology";
  } else return;
  return Response.redirect(url, 308);
}
