import handle from "../../lib/handlers/admin.mjs";
import { vercelHandler } from "../../lib/vercel-handler.mjs";

export default vercelHandler(handle, "action");
