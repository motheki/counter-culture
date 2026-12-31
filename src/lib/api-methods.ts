import { defineHandler } from "void";

/** Void routes HEAD through GET and otherwise skips unregistered verbs. */
function methods(allow: string) {
  return defineHandler(
    (c) =>
      new Response(null, {
        status: c.req.method === "OPTIONS" ? 204 : 405,
        headers: { Allow: allow },
      }),
  );
}

const readOnly = methods("GET, HEAD, OPTIONS");
export {
  readOnly as OPTIONS,
  readOnly as POST,
  readOnly as PUT,
  readOnly as PATCH,
  readOnly as DELETE,
};
export const postOnly = methods("OPTIONS, POST");
