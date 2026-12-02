import { getStore } from "@netlify/blobs";

const openStore = (name) => getStore({ name, consistency: "strong" });

export const netlifyHandler = (handle) => (request, context) =>
  handle(request, { params: context.params, openStore });
