import { Container, SectionHeader } from "@ideaven/ui";
import { Reveal } from "@/components/reveal";
import { Block } from "@/components/visuals/block";

type Step = {
  name: string;
  note: string;
  color: string;
  width: number;
  textClassName?: string;
};

const STEPS: Step[] = [
  { name: "Imagine", note: "Sketch the idea", color: "var(--color-ink)", width: 122, textClassName: "text-ink" },
  { name: "Blocks", note: "Snap logic together", color: "var(--color-amber)", width: 112 },
  { name: "Experiment", note: "Try, break, redo", color: "var(--color-sky)", width: 146 },
  { name: "Mix blocks & code", note: "Combine visual and code", color: "var(--color-rose)", width: 134 },
  { name: "TypeScript", note: "Full control", color: "var(--color-violet)", width: 136 },
  { name: "Create", note: "Ship something real", color: "var(--color-mint)", width: 112 },
];

function StepChip({ step }: { step: Step }) {
  return (
    <Block
      color={step.color}
      width={step.width}
      textClassName={step.textClassName}
      className="shadow-[0_10px_24px_-12px_rgb(0_0_0_/_0.7)]"
    >
      {step.name}
    </Block>
  );
}

export function Journey() {
  return (
    <section
      id="journey"
      aria-labelledby="journey-title"
      className="border-y border-line bg-panel/40 py-24 sm:py-32"
    >
      <Container>
        <Reveal>
          <SectionHeader
            index="04"
            kicker="The creator journey"
            title={<span id="journey-title">Start anywhere. Grow without limits.</span>}
            lead="Start visually, understand how things work, and move into real code when you're ready. The path is the product."
          />
        </Reveal>

        <Reveal delay={100} className="mt-16">
          <ol className="flex flex-col gap-4 md:grid md:grid-cols-6 md:gap-2 md:items-end">
            {STEPS.map((step, index) => (
              <li
                key={step.name}
                className="flex flex-col items-center justify-end gap-2.5 md:justify-end"
                style={{ marginBottom: index * 34 }}
              >
                <span className="font-mono text-[10px] tracking-[0.2em] text-mist">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <StepChip step={step} />
                <span className="whitespace-nowrap text-[11.5px] text-mist text-center">
                  {step.note}
                </span>
              </li>
            ))}
          </ol>
        </Reveal>
      </Container>
    </section>
  );
}
