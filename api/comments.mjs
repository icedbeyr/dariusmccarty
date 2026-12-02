import handle from "../lib/handlers/comments.mjs";
import { vercelHandler } from "../lib/vercel-handler.mjs";

export default vercelHandler(handle);
