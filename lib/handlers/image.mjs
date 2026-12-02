import { isFlagged, showFlagged } from "../flags.mjs";
import { ID_PATTERN } from "../common.mjs";

export default async (req, { params, openStore }) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });

  const id = params.id;
  if (!ID_PATTERN.test(id)) return new Response("Not found", { status: 404 });

  if (!showFlagged(req) && await isFlagged(openStore, "image", id)) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const entry = await openStore("images").getWithMetadata(id, { type: "stream" });
  if (!entry) return new Response("Not found", { status: 404 });

  return new Response(entry.data, {
    headers: {
      "Content-Type": entry.metadata.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
