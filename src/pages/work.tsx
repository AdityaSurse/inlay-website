import { Cta } from "@/components/site/cta";
import { demos } from "@/components/site/demos";
import { Heading } from "@/components/site/heading";

const steps = [
  { name: "Talk", text: "A short call about what your team repeats every week." },
  { name: "See it", text: "We build a small demo around your own process. You watch it work first." },
  { name: "Build", text: "Agreed scope, price and date. Then we make the real thing." },
  { name: "Look after", text: "We host it, fix it and adjust it as your business changes." },
];

/** A circle filled one quarter-round piece at a time. */
const Quarters = ({ n }: { n: number }) => (
  <svg viewBox="0 0 208 208" className="h-20 w-20 md:h-32 md:w-32" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => <path key={i} d="M108 100 V0 A100 100 0 0 1 208 100 Z" transform={`rotate(${i * 90} 104 104)`} fill={i < n ? "currentColor" : "none"} stroke="currentColor" strokeWidth="3" />)}
  </svg>
);

export default function Work() {
  return (
    <>
      <section className="gutter on-black flex min-h-[78svh] flex-col justify-end gap-8 bg-background pb-14 pt-32 text-foreground">
        <Heading as="h1" className="d-xl max-w-[9em]">Press the buttons. They work.</Heading>
        <p className="lead">These are demos we made ourselves, not client projects. They use sample data and simple rules, to show how each tool would feel in your day.</p>
      </section>
      {demos.map(({ id, name, long, real, Demo }, i) => (
        <section key={id} aria-label={name} className={`${i % 2 ? "on-black" : "on-white"} gutter bg-background py-20 text-foreground md:py-32`}>
          <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
            <div className="flex flex-col justify-between gap-10 lg:sticky lg:top-28 lg:self-start">
              <Heading className="d-xl">{name}</Heading>
              <div className="flex flex-col gap-5"><p className="lead">{long}</p><p className="lead text-muted-foreground">{real}</p></div>
            </div>
            <Demo />
          </div>
        </section>
      ))}
      <section className="gutter on-black bg-background py-24 text-foreground md:py-36">
        <Heading className="d-xl mb-14 max-w-[10em]">How a project runs</Heading>
        <ol className="grid list-none gap-x-8 gap-y-14 p-0 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((s, i) => <li key={s.name} className="flex flex-col gap-5"><Quarters n={i + 1} /><h3 className="display d-md">{s.name}</h3><p className="max-w-[24em]">{s.text}</p></li>)}
        </ol>
      </section>
      <Cta />
    </>
  );
}
