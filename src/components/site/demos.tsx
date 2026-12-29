import { useEffect, useMemo, useState, type ReactNode } from "react";

/* Three working previews. They run on simple rules in the browser, with sample data. */
const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");

const customers = [
  { name: "Kiran Stores", owed: 18400, late: 9 },
  { name: "Om Dairy", owed: 7250, late: 4 },
  { name: "Sai Agencies", owed: 32900, late: 21 },
];
const tones = {
  Friendly: (n: string, a: string, d: number) => `Hi ${n}, hope business is good! A quick reminder that ${a} was due ${d} days ago. Could you send it across this week? Thank you.`,
  Firm: (n: string, a: string, d: number) => `Hello ${n}, your payment of ${a} is now ${d} days overdue. Please clear it by Friday, or reply with the date we can expect it.`,
  Final: (n: string, a: string, d: number) => `${n}, this is our final reminder for ${a}, overdue by ${d} days. We will pause new orders until it is paid. Please call us if there is a problem.`,
};
type Tone = keyof typeof tones;

export function NudgeDemo() {
  const [who, setWho] = useState(0);
  const [tone, setTone] = useState<Tone>("Friendly");
  const [copied, setCopied] = useState("");
  const c = customers[who];
  const text = tones[tone](c.name, rupees(c.owed), c.late);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied("Copied"); } catch { setCopied("Select the text to copy it"); }
    setTimeout(() => setCopied(""), 2200);
  };
  return (
    <div className="flex flex-col gap-6">
      <fieldset><legend className="mb-3 font-semibold">Who is late?</legend>
        <div className="grid gap-2">{customers.map((x, i) => (
          <button key={x.name} type="button" className="chip flex justify-between gap-4" aria-pressed={i === who} onClick={() => setWho(i)}>
            <span>{x.name}</span><span className="tabular-nums">{rupees(x.owed)}, {x.late} days</span>
          </button>))}</div>
      </fieldset>
      <fieldset><legend className="mb-3 font-semibold">How should it sound?</legend>
        <div className="flex flex-wrap gap-2">{(Object.keys(tones) as Tone[]).map((t) => <button key={t} type="button" className="chip" aria-pressed={t === tone} onClick={() => setTone(t)}>{t}</button>)}</div>
      </fieldset>
      <div className="bg-foreground p-6 text-background" style={{ borderRadius: "0 44px 0 0" }}>
        <p key={text} className="min-h-[7.5em] pr-5 text-lg leading-snug" style={{ animation: "pop .35s ease-out" }}>{text}</p>
        <button type="button" onClick={copy} className="link mt-4 min-h-11 cursor-pointer font-bold">{copied || "Copy message"}</button>
      </div>
    </div>
  );
}

const questions = [
  { q: "Are you open on Sunday?", a: "Yes, from 10 am to 2 pm on Sundays. Shall I keep an order ready for you?" },
  { q: "How much is home delivery?", a: "Delivery is free above ₹500. Below that it is ₹30 within 5 km." },
  { q: "My last order was wrong", a: "Sorry about that. I have passed this to the owner with your order details, and they will call you today." },
];
export function RepliesDemo() {
  const [log, setLog] = useState<number[]>([0]);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) return;
    const t = setTimeout(() => setTyping(false), 750);
    return () => clearTimeout(t);
  }, [typing, log]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex min-h-[340px] flex-col justify-end gap-3 border-2 border-foreground p-4 text-lg leading-snug" aria-live="polite">
        {log.slice(-2).map((n, i, shown) => {
          const last = i === shown.length - 1;
          return (
            <div key={`${log.length - shown.length + i}`} className="flex flex-col gap-3">
              <p className="max-w-[85%] self-start border-2 border-foreground px-4 py-3" style={{ borderRadius: "24px 24px 24px 0" }}>{questions[n].q}</p>
              <p className="max-w-[85%] self-end bg-foreground px-4 py-3 text-background" style={{ borderRadius: "24px 24px 0 24px" }}>{last && typing ? "Typing…" : questions[n].a}</p>
            </div>
          );
        })}
      </div>
      <fieldset><legend className="mb-3 font-semibold">Ask as a customer</legend>
        <div className="grid gap-2">{questions.map((x, i) => <button key={x.q} type="button" className="chip" onClick={() => { setLog((l) => [...l, i]); setTyping(true); }}>{x.q}</button>)}</div>
      </fieldset>
    </div>
  );
}

const starter = "milk 20 packets 540\npaneer 3 kg 1020\ncurd cups x 12 300\ndelivery 60";
export function LedgerDemo() {
  const [note, setNote] = useState(starter);
  const entries = useMemo(() => note.split("\n").map((line) => {
    const m = line.trim().match(/^(.*?)[\s:₹-]*([\d,]+(?:\.\d+)?)\s*(?:rs\.?|\/-)?$/i);
    if (!m) return null;
    const what = m[1].trim().replace(/\s+(rs\.?|inr)$/i, "").replace(/\s*x\s*(\d+)/i, ", $1");
    const amount = Number(m[2].replace(/,/g, ""));
    return what && Number.isFinite(amount) ? { what: what[0].toUpperCase() + what.slice(1), amount } : null;
  }).filter((e) => e !== null), [note]);
  return (
    <div className="flex flex-col gap-6">
      <div><label htmlFor="ledger-note" className="mb-3 block font-semibold">A messy note. Edit it.</label>
        <textarea id="ledger-note" rows={5} spellCheck={false} value={note} onChange={(e) => setNote(e.target.value)} className="field py-3 leading-relaxed" /></div>
      <table className="w-full bg-foreground text-lg text-background" style={{ borderRadius: "0 44px 0 0" }}>
        <caption className="sr-only">Clean record made from the note</caption>
        <thead><tr><th className="px-5 pb-2 pt-5 text-left">Item</th><th className="py-2 pl-3 pr-8 pt-5 text-right">Amount</th></tr></thead>
        <tbody>{entries.map((e, i) => <tr key={i} className="border-t border-background/30"><td className="break-words px-5 py-2">{e.what}</td><td className="py-2 pl-3 pr-8 text-right tabular-nums">{rupees(e.amount)}</td></tr>)}</tbody>
        <tfoot><tr className="border-t-2 border-background"><th className="px-5 py-4 text-left">Total</th><td className="py-4 pl-3 pr-8 text-right font-bold tabular-nums">{rupees(entries.reduce((s, e) => s + e.amount, 0))}</td></tr></tfoot>
      </table>
    </div>
  );
}

export const demos: { id: string; name: string; short: string; long: string; real: string; Demo: () => ReactNode }[] = [
  { id: "nudge", name: "Nudge", short: "Chases late payments politely", long: "Pick a customer and a tone. Nudge writes the reminder, so nobody has to have the awkward conversation from scratch.", real: "The full version reads your billing records and lines up reminders for you to approve.", Demo: NudgeDemo },
  { id: "frontdesk", name: "Front Desk", short: "Answers customers at any hour", long: "Everyday questions get an instant answer. Anything sensitive goes straight to a person, with the details attached.", real: "The full version learns from your own prices, timings and policies.", Demo: RepliesDemo },
  { id: "ledger", name: "Ledger", short: "Turns messy notes into records", long: "Type the way you would scribble on paper. Ledger sorts it into a clean table and adds it up.", real: "The full version reads photos of bills and fills in your sheet.", Demo: LedgerDemo },
];
