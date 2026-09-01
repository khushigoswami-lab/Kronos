interface Faq {
  question: string;
  answer: string;
}

const FAQS: Faq[] = [
  {
    question: "How much does it cost?",
    answer:
      "Traffic Light Scoring is ₹20/member per 6 months, Presentation Suite is ₹25/member per 6 months, and Reports is ₹5/member per 6 months.",
  },
  {
    question: "How long does setup take?",
    answer:
      "Setup typically takes a few days, not same-day — most chapters finish between Monday and Thursday, ahead of their weekly meeting.",
  },
  {
    question: "Do members need to install anything?",
    answer:
      "No — members fill in their profile and photo through a link, no app or account required for them.",
  },
  {
    question: "Can we start with just one module and add more later?",
    answer:
      "Yes — each module is independent, so you can start with what you need and add the others anytime.",
  },
  {
    question: "Is our chapter's data private to us?",
    answer:
      "Yes — each chapter's members, scores, and reports are isolated from other chapters. The platform's super admin can access any chapter's data for support purposes.",
  },
];

const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export function FaqSection() {
  return (
    <section id="faq" className="border-t border-border">
      <div className="w-full px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            FAQ&apos;s
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Questions chapters ask before signing up
          </h2>
        </div>

        <div className="mx-auto mt-12 max-w-2xl divide-y divide-border">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group py-5">
              <summary className="cursor-pointer list-none text-base font-semibold marker:content-none">
                {faq.question}
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{faq.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
