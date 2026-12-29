import { useState } from "react";
import { MailIcon, MapPinIcon } from "lucide-react";
import { ContactForm } from "@/components/ui/contact-form";
import { asMailto, asText, endpoint, postEnquiry, type Enquiry } from "@/lib/contact";
import { site } from "@/site.config";

export default function Contact() {
  const [draft, setDraft] = useState<Enquiry | null>(null);
  const [copied, setCopied] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(asText(draft!)); setCopied("Copied"); } catch { setCopied("Select the text above to copy it"); }
  };
  return (
    <div className="on-white relative min-h-svh overflow-hidden bg-background pb-16 pt-24 text-foreground">
      <ContactForm
        className="relative py-10 sm:py-16"
        eyebrow={null}
        title={<span className="d-xl block max-w-[7em]">What wastes your time?</span>}
        description="Describe the task in your own words. Rough is fine. We will come back with how we would tackle it."
        details={
          <ul className="m-0 flex list-none flex-col gap-4 p-0 text-lg">
            <li className="flex items-center gap-3"><MailIcon aria-hidden className="size-5 shrink-0" /><a className="link break-all" href={`mailto:${site.email}`}>{site.email}</a></li>
            <li className="flex items-center gap-3"><MapPinIcon aria-hidden className="size-5 shrink-0" />{site.city}, India</li>
          </ul>
        }
        labels={{
          message: "What should we take off your plate?",
          submit: endpoint ? "Send message" : "Prepare my message",
          success: endpoint ? "Thanks, we have your message." : "Your message is ready. It has not been sent yet: use one of the two options below.",
        }}
        onSubmit={async (values) => { if (endpoint) await postEnquiry(values); else { setDraft(values); setCopied(""); } }}
      />
      {draft && (
        <section aria-label="Your message" className="px-4 md:px-8">
          <div className="on-black bg-background p-6 text-foreground md:p-10" style={{ borderRadius: "0 90px 0 0" }}>
            <p className="max-w-[60ch] whitespace-pre-wrap break-words pr-10 text-lg">{asText(draft)}</p>
            <div className="mt-8 flex flex-wrap gap-3"><a className="btn btn-solid" href={asMailto(draft)}>Open in email</a><button type="button" className="btn btn-line" onClick={copy}>{copied || "Copy message"}</button></div>
          </div>
        </section>
      )}
    </div>
  );
}
