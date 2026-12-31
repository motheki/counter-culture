import type { CloudContext } from "void";

/** Exercise the handler against the request, path parameters and Worker bindings it reads. */
export function route(handler: (c: CloudContext) => unknown) {
  return async (raw: Request, path?: { params: Promise<{ id: string }> }): Promise<Response> => {
    const params = await path?.params;
    const response = await handler({
      req: { raw, param: () => params?.id },
      env: { CRON_SECRET: process.env.CRON_SECRET },
    } as unknown as CloudContext);
    if (!(response instanceof Response)) throw new Error("Missing API response");
    return response;
  };
}
