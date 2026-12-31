import { handleAdminRequest } from "../server/admin/router.js";

export default {
  async fetch(request: Request): Promise<Response> {
    return handleAdminRequest(request);
  },
};
