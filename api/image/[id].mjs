import handle from "../../lib/handlers/image.mjs";
import { vercelHandler } from "../../lib/vercel-handler.mjs";

export default vercelHandler(handle, "id");
