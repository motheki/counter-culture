import { expect, test } from "vite-plus/test";
import * as board from "../../routes/api/board";
import * as draft from "../../routes/api/draft";

for (const [name, handlers] of [
  ["board", board],
  ["draft", draft],
] as const) {
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
    test(`${method} /api/${name} is permanently retired without reading a body or opening a connection`, async () => {
      const response = handlers[method]();
      expect(response.status).toBe(410);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(await response.json()).toMatchObject({ code: "GONE" });
    });
  }
}
