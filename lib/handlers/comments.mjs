import { json, newKey, readOnlyResponse } from "../common.mjs";
import { flagComment } from "../moderation.mjs";
import { flaggedIds, showFlagged, setFlag } from "../flags.mjs";

const MAX_NAME = 40;
const MAX_COMMENT = 500;
const LIST_LIMIT = 50;

// Remove control characters but keep tabs/newlines.
const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();

export default async (req, { openStore }) => {
  const store = () => openStore("comments");
  if (req.method === "GET") {
    const s = store();
    const { blobs } = await s.list();
    const flags = showFlagged(req) ? new Set() : await flaggedIds(openStore, "comment");
    const keys = blobs.map((b) => b.key).sort().filter(id => !flags.has(id)).slice(0, LIST_LIMIT);
    // Comments are created under new keys. Discover visibility before reading a cached body.
    const items = await Promise.all(keys.map((k) => s.get(k, { type: "json", useCache: true })));
    return json(items.filter(Boolean));
  }

  if (req.method === "POST") {
    const readOnly = readOnlyResponse();
    if (readOnly) return readOnly;
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid request." }, 400);
    }
    if (!body || typeof body !== "object") return json({ error: "Invalid request." }, 400);

    // Honeypot: real visitors never fill this hidden field.
    if (typeof body.website === "string" && body.website !== "") {
      return json({ ok: true });
    }

    const name = typeof body.name === "string" ? clean(body.name) : "";
    const comment = typeof body.comment === "string" ? clean(body.comment) : "";

    if (!name) return json({ error: "Enter your name." }, 400);
    if (!comment) return json({ error: "Enter a comment." }, 400);
    if (name.length > MAX_NAME) return json({ error: `Name must be ${MAX_NAME} characters or fewer.` }, 400);
    if (comment.length > MAX_COMMENT) return json({ error: `Comment must be ${MAX_COMMENT} characters or fewer.` }, 400);

    const id = newKey();
    if (await flagComment(name, comment)) await setFlag(openStore, "comment", id, true);
    await store().setJSON(id, {
      name,
      comment,
      createdAt: new Date().toISOString(),
    });
    return json({ ok: true }, 201);
  }

  return json({ error: "Method not allowed." }, 405);
};
