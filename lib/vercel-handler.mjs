import { openVercelStore } from "./vercel-store.mjs";
import { getR2Storage } from "./r2-store.mjs";

export const vercelHandler = (handle, param) => ({
  fetch(request) {
    const params = {};
    if (param) {
      const url = new URL(request.url);
      const segment = url.pathname.split("/").filter(Boolean).at(-1);
      const route = `[${param}]`;
      // Vercel's generated dynamic route can pass the value as a query parameter.
      params[param] = segment === route || segment === encodeURIComponent(route)
        ? url.searchParams.get(param)
        : segment;
    }
    const openStore = process.env.APP_BLOB_PROVIDER === "r2"
      ? (name) => getR2Storage().openStore(name)
      : openVercelStore;
    return handle(request, { params, openStore });
  },
});
