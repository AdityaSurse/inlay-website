import { useState } from "react";
import { ApertureScroll } from "@/components/ui/aperture-scroll-hero";
import { FluidCursor } from "@/components/ui/fancy-fluid-cursor";
import { HoverImageReveal } from "@/components/ui/hover-image-reveal";
import { ScrollHorizontal } from "@/components/ui/motion-scroll-horizontal";
import { ReadingTextReveal } from "@/components/ui/reading-text-reveal";
import { ScrollVelocityContainer, ScrollVelocityRow } from "@/components/ui/scroll-velocity-text";
import { StackingCards } from "@/components/ui/stacking-cards";
import { Action } from "@/components/site/action";
import { CustomArt, DataArt, PaymentsArt, RepliesArt } from "@/components/site/art";
import { Cta } from "@/components/site/cta";
import { demos } from "@/components/site/demos";
import { Heading } from "@/components/site/heading";
import { Piece } from "@/components/site/mark";
import { team } from "@/site.config";

const services = [
  { title: "Payment follow-ups", text: "We track who owes you, how late they are, and draft the reminder. You approve it and get back to work.", Art: PaymentsArt },
  { title: "Customer replies", text: "Timings, prices, order status. The same ten questions get answered at once, and the tricky ones come to you.", Art: RepliesArt },
  { title: "Data entry and reports", text: "Bills, forms and scribbled notes become clean records, with the monthly report already added up.", Art: DataArt },
  { title: "Something only you need", text: "Every business has one odd job that eats a day a week. Show us yours and we will build the piece that fits.", Art: CustomArt },
];

const Words = ({ words }: { words: string[] }) => (
  <>{words.map((w) => <span key={w} className="marquee-type inline-flex items-center">{w}<Piece className="mx-[0.32em] h-[0.5em] w-[0.5em]" /></span>)}</>
);

export default function Home() {
  const [small] = useState(() => matchMedia("(max-width: 900px), (pointer: coarse)").matches);
  return (
    <>
      <ApertureScroll
        titleStart="AI that fits"
        titleEnd="right in."
        scrollScreens={2.4}
        backdrop={<FluidCursor fluidColors={["#ffffff", "#9a9a9a", "#5c5c5c"]} colorIntensity={0.34} densityDissipation={2.4} curl={8} splatRadius={0.28} splatOnMount autoSplat autoSplatInterval={2600} simResolution={small ? 64 : 128} dyeResolution={small ? 512 : 1024} />}
      >
        <Piece className="absolute right-0 top-0 h-[min(62svh,78vw)] w-[min(62svh,78vw)]" />
        <div className="gutter absolute inset-x-0 bottom-0 flex flex-col gap-7 pb-10 md:pb-14">
          <p className="display d-lg max-w-[15em]">We build the tools that do your repetitive work.</p>
          <div className="flex flex-wrap gap-3"><Action href="#contact">Start a project</Action><Action href="#work" line>Try a demo</Action></div>
        </div>
      </ApertureScroll>

      <section aria-label="What we automate" className="on-white overflow-hidden border-t-2 border-foreground bg-background py-10 text-foreground md:py-14">
        <ScrollVelocityContainer>
          <ScrollVelocityRow baseVelocity={3} direction={1}><Words words={["Late payments", "Data entry", "Order updates"]} /></ScrollVelocityRow>
          <ScrollVelocityRow baseVelocity={3} direction={-1}><Words words={["Monthly reports", "Missed calls", "Same ten questions"]} /></ScrollVelocityRow>
        </ScrollVelocityContainer>
      </section>

      <section className="gutter on-black bg-background py-28 text-foreground md:py-48">
        <ReadingTextReveal className="display d-lg max-w-[19em] space-y-[0.7em] !leading-[1.08] ![text-wrap:wrap]" segments={[
          "An inlay is a piece cut to fit perfectly into something else.",
          "That is how AI should arrive in a business. No new habits. No ten-tab dashboard. No training week.",
          "Just the dull part of the day, quietly done.",
        ]} />
      </section>

      <section className="gutter on-black bg-background pb-16 text-foreground">
        <Heading className="d-xl mb-14 max-w-[9em]">What we take off your plate</Heading>
        <StackingCards top={84} peek={14} shrink={0.03} dim={0.16}>
          {services.map(({ title, text, Art }) => (
            <article key={title} className="on-white grid overflow-hidden bg-background text-foreground md:h-[74svh] md:min-h-[520px] md:grid-cols-2">
              <div className="flex flex-col justify-between gap-10 p-6 md:p-12">
                <h3 className="display d-lg">{title}</h3>
                <p className="lead">{text}</p>
              </div>
              <div className="on-black m-2 flex items-center justify-center overflow-hidden bg-background p-6 text-foreground md:m-3 md:p-12" style={{ borderRadius: "0 clamp(70px, 12vw, 190px) 0 0" }}><Art /></div>
            </article>
          ))}
        </StackingCards>
        <p className="mt-2 text-base text-muted-foreground">Names and amounts in the drawings are sample data.</p>
      </section>

      <section className="on-white bg-background py-16 text-foreground min-[900px]:py-0">
        <ScrollHorizontal label="Demos you can try">
          <div className="panel gutter flex h-[74svh] min-h-[480px] w-[86vw] flex-col justify-between py-4 md:w-[56vw]">
            <Heading className="d-xl">Don’t take our word for it</Heading>
            <p className="lead">Three small tools we built ourselves. Open one and press the buttons.</p>
          </div>
          {demos.map((d, i) => (
            <a key={d.id} href="#work" className="panel group cut-frame mr-4 block h-[74svh] min-h-[480px] w-[80vw] md:mr-6 md:w-[42vw]">
              <span className="cut flex h-full flex-col justify-between bg-black p-6 text-white transition-[--r] md:p-10" style={{ "--r": `${[29, 40, 52][i]}cqw` } as React.CSSProperties}>
                <span className="text-base font-semibold">Demo</span>
                <span className="flex flex-col gap-4">
                  <span className="display d-xl transition-transform duration-500 group-hover:translate-x-2">{d.name}</span>
                  <span className="lead">{d.short}</span>
                  <span className="link font-bold">Try it</span>
                </span>
              </span>
            </a>
          ))}
          <div className="panel flex h-[74svh] min-h-[480px] w-[80vw] flex-col justify-end gap-8 pl-4 pr-8 md:w-[38vw] md:pl-10">
            <p className="display d-lg">The next one could be yours.</p>
            <div><Action href="#contact">Tell us the task</Action></div>
          </div>
        </ScrollHorizontal>
      </section>

      <section className="gutter on-black bg-background py-24 text-foreground md:py-36">
        <Heading className="d-xl mb-12">Meet the four</Heading>
        <HoverImageReveal items={team.map((t) => ({ text: t.name, note: t.role.replace("Co-founder, ", ""), image: t.photo, alt: `Portrait of ${t.name}` }))} />
        <div className="mt-12"><Action href="#about" line>More about us</Action></div>
      </section>

      <Cta />
    </>
  );
}
