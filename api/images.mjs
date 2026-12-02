import handle from "../lib/handlers/images.mjs";
import { vercelHandler } from "../lib/vercel-handler.mjs";

export default vercelHandler(handle);
