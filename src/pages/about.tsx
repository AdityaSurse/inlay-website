import { Cta } from "@/components/site/cta";
import { Heading } from "@/components/site/heading";
import { team } from "@/site.config";

const beliefs = [
  { title: "Show, then sell", text: "You see a demo of your own process before you pay." },
  { title: "Small and clear", text: "One scope, one price, one date. No surprises halfway." },
  { title: "Your data is yours", text: "We ask before we touch real records, and use only what the job needs." },
];

export default function About() {
  return (
    <>
      <section className="gutter on-black flex min-h-[88svh] flex-col justify-end gap-8 bg-background pb-14 pt-32 text-foreground">
        <Heading as="h1" className="d-xl max-w-[9em]">Four friends, one missing piece</Heading>
        <p className="lead">We started Inlay in Pune because small businesses lose hours to work a computer should be doing. We are new, we are hands-on, and the people you meet are the people who build it.</p>
      </section>
      <section className="gutter on-black grid gap-x-8 gap-y-20 bg-background pb-28 pt-10 text-foreground sm:grid-cols-2 lg:gap-x-14" aria-label="Team">
        {team.map((t, i) => (
          <figure key={t.name} className={`m-0 flex flex-col gap-6 ${i % 2 ? "sm:mt-40" : ""}`}>
            <div className="cut-frame"><img src={t.photo} width={720} height={900} alt={`Portrait of ${t.name}`} className="cut block h-auto w-full" /></div>
            <figcaption className="flex flex-col gap-3">
              <h2 className="display d-md">{t.name}</h2>
              <p className="text-lg font-semibold">{t.role}</p>
              <p className="max-w-[30em] text-muted-foreground">{t.does}</p>
            </figcaption>
          </figure>
        ))}
      </section>
      <section className="gutter on-white border-b-2 border-foreground bg-background py-24 text-foreground md:py-36">
        <Heading className="d-xl mb-14">How we work</Heading>
        <dl className="m-0">
          {beliefs.map((b) => <div key={b.title} className="grid gap-3 border-t-2 border-foreground py-8 md:grid-cols-2 md:items-baseline"><dt className="display d-lg">{b.title}</dt><dd className="lead m-0">{b.text}</dd></div>)}
        </dl>
      </section>
      <Cta />
    </>
  );
}
