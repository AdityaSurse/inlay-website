import aditya from "@/assets/aditya.jpg";
import shravan from "@/assets/shravan.jpg";
import amey from "@/assets/amey.jpg";
import aarav from "@/assets/aarav.jpg";

/** Everything you are likely to change lives in this file. */
export const site = {
  name: "Inlay",
  city: "Pune",
  /** Public contact address. Swap for hello@yourdomain once you have the domain. */
  email: "adityasurse42@gmail.com",
  status: "Taking on our first projects",
};

export const pages = [
  { label: "Home", href: "#home" },
  { label: "Work", href: "#work" },
  { label: "About", href: "#about" },
  { label: "Contact", href: "#contact" },
];

export const team = [
  { name: "Aditya Surse", role: "Co-founder, CEO and CTO", photo: aditya, does: "Leads the company, picks the technology and builds every project. The person to ask whether something is possible." },
  { name: "Shravan Khedkar", role: "Co-founder, Chief Business Officer", photo: shravan, does: "Runs clients and partnerships. Your first call and your main contact from start to finish." },
  { name: "Amey Chatane", role: "Co-founder, Chief Design Officer", photo: amey, does: "Designs the brand and every screen you use, so the tools feel obvious from day one." },
  { name: "Aarav Patil", role: "Co-founder, Chief Product Officer", photo: aarav, does: "Finds the real problem behind the request, plans the project and tests it before you see it." },
];
