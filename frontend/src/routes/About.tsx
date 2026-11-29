import { Link } from 'react-router-dom';

export function About() {
  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">About Detecto</h1>
      <p className="text-muted-foreground">
        Detecto is a free, open-source fraud and scam analysis system built as a final-year B.Tech
        project. It explains what is suspicious about a message, link, screenshot, QR code, document
        or email; shows the evidence behind every finding; and keeps externally verified facts
        separate from model predictions.
      </p>
      <h2 className="pt-2 text-lg font-semibold">How it works</h2>
      <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
        <li>Content recognition by file signature (magic bytes), not file extension.</li>
        <li>Extraction: text, OCR for images, QR decoding, links, document and email structure.</li>
        <li>
          Detection: a transparent rule layer, a trained text classifier, URL and domain checks, and
          threat-intelligence feeds.
        </li>
        <li>
          Fusion of all signals into a heuristic risk score, with hard evidence (e.g. a
          phishing-feed listing) setting a minimum.
        </li>
        <li>
          An explained report: findings, evidence, highlighted text, limitations and next steps.
        </li>
      </ol>
      <h2 className="pt-2 text-lg font-semibold">Honest about its limits</h2>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <li>
          Detecto never calls content “safe” without evidence. Unreadable or unsupported files are
          reported as “could not analyze”.
        </li>
        <li>
          The risk score is a heuristic, not a probability. Fraud probability is left empty because
          no model here is calibrated on real fraud outcomes.
        </li>
        <li>
          The text model was trained on a public English SMS spam dataset; its performance on other
          languages and regional scams has not been measured.
        </li>
        <li>Detecto does not do deepfake detection, voice analysis or language detection.</li>
      </ul>
      <p className="text-muted-foreground">
        Model metrics and dataset licences are documented in the repository (
        <code>docs/datasets-and-models.md</code>). See also the{' '}
        <Link to="/privacy" className="underline underline-offset-4">
          privacy notice
        </Link>
        .
      </p>
    </article>
  );
}
