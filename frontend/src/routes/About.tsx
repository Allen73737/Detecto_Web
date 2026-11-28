export function About() {
  return (
    <article className="prose-sm mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">About Detecto</h1>
      <p className="text-muted-foreground">
        Detecto is a free, open-source fraud and scam analysis system built as a final-year B.Tech
        project. It is designed to explain what is suspicious about a message, link, image or
        document, show the evidence behind each finding, and separate externally verified facts from
        model predictions.
      </p>
      <h2 className="pt-2 text-lg font-semibold">Current status</h2>
      <p className="text-muted-foreground">
        This is the Phase 0 foundation build. The web app, API gateway and AI service run and talk
        to each other, but no detection features exist yet. Detection arrives in Phase 1.
      </p>
      <h2 className="pt-2 text-lg font-semibold">What Detecto will never claim</h2>
      <p className="text-muted-foreground">
        Detecto will not call content &ldquo;safe&rdquo; without evidence. If something cannot be
        analysed, the result is &ldquo;could not analyze&rdquo; or &ldquo;inconclusive&rdquo;. A
        risk score is not a probability.
      </p>
    </article>
  );
}
