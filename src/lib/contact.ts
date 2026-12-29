import { site } from "@/site.config";

export interface Enquiry { name: string; email: string; message: string }

/**
 * Backend hook. Set VITE_CONTACT_ENDPOINT in a .env file and the form will POST
 * JSON { name, email, message } to it. Until then the form prepares an email.
 */
export const endpoint: string | undefined = import.meta.env.VITE_CONTACT_ENDPOINT;

export async function postEnquiry(values: Enquiry) {
  const response = await fetch(endpoint!, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  if (!response.ok) throw new Error(`Contact endpoint returned ${response.status}`);
}

export const asText = (v: Enquiry) => `Hi Inlay,\n\n${v.message}\n\n${v.name}\n${v.email}`;
export const asMailto = (v: Enquiry) =>
  `mailto:${site.email}?subject=${encodeURIComponent(`Project enquiry from ${v.name}`)}&body=${encodeURIComponent(asText(v))}`;
