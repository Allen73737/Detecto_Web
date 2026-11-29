import { BookOpen, Cog, Scale } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DocLayout, DocSection } from '@/components/layout/DocLayout';

export function About() {
  return (
    <DocLayout
      eyebrow="About"
      title={
        <>
          About <span className="font-serif font-normal italic text-gradient">Detecto</span>
        </>
      }
      intro={
        <p>
          Detecto is a free, open-source fraud and scam analysis system built as a final-year B.Tech
          project. It explains what is suspicious about a message, link, screenshot, QR code,
          document or email; shows the evidence behind every finding; and keeps externally verified
          facts separate from model predictions.
        </p>
      }
    >
      <DocSection n={1} Icon={Cog} title="How it works">
        <ol>
          <li>Content recognition by file signature (magic bytes), not file extension.</li>
          <li>
            Extraction: text, OCR for images, QR decoding, links, document and email structure.
          </li>
          <li>
            Detection: a transparent rule layer, a trained text classifier, URL and domain checks,
            and threat-intelligence feeds.
          </li>
          <li>
            Fusion of all signals into a heuristic risk score, with hard evidence (e.g. a
            phishing-feed listing) setting a minimum.
          </li>
          <li>
            An explained report: findings, evidence, highlighted text, limitations and next steps.
          </li>
        </ol>
      </DocSection>
      <DocSection n={2} Icon={Scale} title="Honest about its limits">
        <ul>
          <li>
            Detecto never calls content “safe” without evidence. Unreadable or unsupported files are
            reported as “could not analyze”.
          </li>
          <li>
            The risk score is a heuristic, not a probability. Fraud probability is left empty
            because no model here is calibrated on real fraud outcomes.
          </li>
          <li>
            The text model was trained on a public English SMS spam dataset; its performance on
            other languages and regional scams has not been measured.
          </li>
          <li>Detecto does not do deepfake detection, voice analysis or language detection.</li>
        </ul>
      </DocSection>
      <DocSection n={3} Icon={BookOpen} title="Documentation">
        <p>
          Model metrics and dataset licences are documented in the repository (
          <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[13px]">
            docs/datasets-and-models.md
          </code>
          ). See also the{' '}
          <Link to="/privacy" className="link-underline text-foreground">
            privacy notice
          </Link>
          .
        </p>
      </DocSection>
    </DocLayout>
  );
}
