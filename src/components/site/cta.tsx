import { Action } from "./action";
import { Stretch } from "./stretch";

export const Cta = () => (
  <section className="on-white gutter overflow-hidden bg-background py-24 text-foreground md:py-36">
    <h2 className="font-black leading-none tracking-[-0.04em]" style={{ fontSize: "min(11.9vw, 15rem)" }}><Stretch text="Got busywork?" /></h2>
    <div className="mt-12 flex flex-wrap items-end justify-between gap-8">
      <p className="lead">Tell us the task your team is tired of. We will show you a demo of it working before you pay for anything.</p>
      <Action href="#contact">Start a project</Action>
    </div>
  </section>
);
