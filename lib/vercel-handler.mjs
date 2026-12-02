import { openVercelStore } from "./vercel-store.mjs";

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
    return handle(request, { params, openStore: openVercelStore });
  },
});
