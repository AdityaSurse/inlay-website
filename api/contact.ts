import { handleContactRequest } from "../server/contact-handler.js";

export default {
  async fetch(request: Request): Promise<Response> {
    return handleContactRequest(request);
  },
};
