import handle from "../../lib/handlers/image.mjs";
import { netlifyHandler } from "../../lib/netlify-handler.mjs";

export default netlifyHandler(handle);
export const config = { path: "/api/image/:id" };
