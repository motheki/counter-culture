import { describe, expect, test } from "vite-plus/test";
import { allowedImage } from "../../convex/search/model";
import { EntityAvatar } from "../../src/components/nfl-shared";
import { ENTITY_IMAGE_SIZES } from "../../src/components/data/entity-image";
import { imageSources, resizedImageUrl } from "../../src/components/data/image-url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

describe("entity images", () => {
  test.each([
    // Both URL forms occur in the imported NFL player headshots.
    [
      "https://static.www.nfl.com/image/upload/f_auto,q_auto/league/qfhvjyssf0lwsh0kienp",
      "https://static.www.nfl.com/image/upload/w_192/f_auto,q_auto/league/qfhvjyssf0lwsh0kienp",
    ],
    [
      "https://static.www.nfl.com/image/private/f_auto,q_auto/league/pjux0et0ewdenby6vwgu",
      "https://static.www.nfl.com/image/private/w_192/f_auto,q_auto/league/pjux0et0ewdenby6vwgu",
    ],
    [
      "https://a.espncdn.com/i/headshots/nfl/players/full/4047646.png",
      "https://a.espncdn.com/combiner/i?img=%2Fi%2Fheadshots%2Fnfl%2Fplayers%2Ffull%2F4047646.png&w=192",
    ],
    [
      "https://a.espncdn.com/i/teamlogos/nfl/500/tb.png",
      "https://a.espncdn.com/combiner/i?img=%2Fi%2Fteamlogos%2Fnfl%2F500%2Ftb.png&w=192",
    ],
    // College football logos and headshots as imported from sportsdataverse.
    [
      "https://a.espncdn.com/i/teamlogos/ncaa/500/84.png",
      "https://a.espncdn.com/combiner/i?img=%2Fi%2Fteamlogos%2Fncaa%2F500%2F84.png&w=192",
    ],
    [
      "https://a.espncdn.com/i/headshots/college-football/players/full/4837248.png",
      "https://a.espncdn.com/combiner/i?img=%2Fi%2Fheadshots%2Fcollege-football%2Fplayers%2Ffull%2F4837248.png&w=192",
    ],
  ])("resizes the imported image URL %s on its publisher's CDN", (src, resized) => {
    expect(resizedImageUrl(src, 192)).toBe(resized);
    // Search stores exactly the images the site can render.
    expect(allowedImage(src)).toBe(src);
  });

  test.each([
    "http://static.www.nfl.com/image/upload/league/photo",
    "https://static.www.nfl.com/unrelated/photo",
    "https://example.com/image/upload/league/photo",
    "https://a.espncdn.com/i/unrelated/photo.png",
    "https://a.espncdn.com/guid/9840c56b-7307-362b-9947-6ce6f5161ebd/logos/default.png",
    "https://a.espncdn.com:8443/i/teamlogos/nfl/500/tb.png",
    "https://user@a.espncdn.com/i/teamlogos/nfl/500/tb.png",
    "https://cdn.collegefootballdata.com/logos/500/130.png",
  ])("renders nothing for an image outside the supported sources: %s", (src) => {
    expect(resizedImageUrl(src, 96)).toBeUndefined();
    expect(imageSources(src, 96)).toBeUndefined();
    expect(allowedImage(src)).toBeNull();
    expect(renderToStaticMarkup(h(EntityAvatar, { src, name: "Test" }))).not.toContain("<img");
  });

  test("no image depends on the metered optimizer", () => {
    // Past its quota the optimizer answers 402 for every image it has not cached.
    for (const src of [
      "https://a.espncdn.com/i/headshots/college-football/players/full/5122157.png",
      "https://static.www.nfl.com/image/upload/f_auto,q_auto/league/qfhvjyssf0lwsh0kienp",
    ]) {
      const html = renderToStaticMarkup(h(EntityAvatar, { src, name: "Test", large: true }));
      expect(html).toContain("<img");
      expect(html).toContain(`src="${resizedImageUrl(src, 96)?.replaceAll("&", "&amp;")}"`);
    }
  });

  test("offers each box at 1x, 2x and 3x, deferring thumbnails and loading portraits eagerly", () => {
    const src = "https://a.espncdn.com/i/teamlogos/nfl/500/tb.png";
    const img = "https://a.espncdn.com/combiner/i?img=%2Fi%2Fteamlogos%2Fnfl%2F500%2Ftb.png";
    for (const px of Object.values(ENTITY_IMAGE_SIZES))
      expect(imageSources(src, px)).toEqual({
        src: `${img}&w=${px}`,
        srcSet: `${img}&w=${px} 1x, ${img}&w=${px * 2} 2x, ${img}&w=${px * 3} 3x`,
      });
    for (const large of [false, true]) {
      const px = large ? 96 : 40;
      const html = renderToStaticMarkup(h(EntityAvatar, { src, name: "Test", large }));
      expect(html).toContain(`loading="${large ? "eager" : "lazy"}"`);
      expect(html).toContain(`width="${px}"`);
      expect(html).toContain(`height="${px}"`);
      expect(html).toContain(`${img}&amp;w=${px * 3} 3x`);
    }
  });
});
