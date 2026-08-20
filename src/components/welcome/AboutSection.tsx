const FONT_DISPLAY = "var(--font-display, 'Fraunces', serif)";

export function AboutSection() {
  return (
    <section id="about" className="border-t border-border">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 sm:py-24 lg:px-12">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            About
          </p>
          <h2
            style={{ fontFamily: FONT_DISPLAY }}
            className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl"
          >
            Built for how BNI chapters actually run
          </h2>
          <p className="mt-5 text-lg text-muted-foreground">
            BNI Chapter Management is the operating system for weekly meetings:
            member scores, seating, attendance, visitor tracking, and meeting
            slide decks — coordinated in one place so leadership spends less
            time on admin and more time growing referrals.
          </p>
          <p className="mt-4 text-muted-foreground">
            Designed for chapter admins and leadership teams who need a
            reliable, professional workflow every meeting week — not a generic
            spreadsheet stack.
          </p>
        </div>
      </div>
    </section>
  );
}
