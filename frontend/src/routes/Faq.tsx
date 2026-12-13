import { CircleHelp, Gauge, Lock, ScanSearch } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DocLayout, DocSection } from '@/components/layout/DocLayout';

type QA = { q: string; a: ReactNode };

const GROUPS: { title: string; Icon: LucideIcon; items: QA[] }[] = [
  {
    title: 'Using Detecto',
    Icon: ScanSearch,
    items: [
      {
        q: 'What can I check?',
        a: 'Paste a message or link, or upload screenshots, photos of QR codes, PDFs, Word documents, saved emails (.eml) and ZIP archives. You never pick a type: Detecto recognises the content itself.',
      },
      {
        q: 'Do I need an account?',
        a: 'No. Scans, history and investigation cases work without signing in; they are tied to this browser. An account is only needed for API keys, the browser extension and the staff console.',
      },
      {
        q: 'Why does an image or scanned PDF take longer?',
        a: 'Text in images is read with OCR on the server, which takes several seconds per page on modest hardware. Scanned PDFs are read page by page up to a limit; any pages that were not read are listed in the report.',
      },
      {
        q: 'Can I group several checks together?',
        a: (
          <>
            Yes. Create a case under{' '}
            <Link to="/cases" className="link-underline text-foreground">
              Investigations
            </Link>{' '}
            and attach reports to it. Detecto links shared phone numbers, UPI IDs, domains and
            wallets across the evidence. Members of the same organisation see each other&apos;s
            cases.
          </>
        ),
      },
    ],
  },
  {
    title: 'Understanding the result',
    Icon: Gauge,
    items: [
      {
        q: 'Is the risk score a probability?',
        a: 'No. It is a heuristic 0–100 score built from the evidence found. Model confidence, risk score and external evidence strength are shown separately. Fraud probability is a separate, calibrated estimate for short messages, based on the wording alone; it is left empty for links, images without text and long documents.',
      },
      {
        q: 'Does “low risk” mean it is safe?',
        a: 'No. It means Detecto found little evidence of fraud. New scams can look clean. If anything could not be read, the report says “could not analyze” or “inconclusive” instead of calling it safe.',
      },
      {
        q: 'Why is a young domain not flagged as fraud?',
        a: 'Many legitimate sites are new. Domain age is only a weak signal and is never treated as proof. The same goes for missing SPF, DKIM or DMARC records.',
      },
      {
        q: 'What if the verdict is wrong?',
        a: 'Use the feedback form at the bottom of the report. Feedback is reviewed by a person before it is used for training or added to the scam database.',
      },
    ],
  },
  {
    title: 'Privacy',
    Icon: Lock,
    items: [
      {
        q: 'Is what I upload kept?',
        a: (
          <>
            Uploaded files are deleted as soon as analysis finishes. Reports are kept for 24 hours
            with personal details masked. Full details are in the{' '}
            <Link to="/privacy" className="link-underline text-foreground">
              privacy notice
            </Link>
            .
          </>
        ),
      },
      {
        q: 'Does anything leave the server?',
        a: 'Only what a check needs, such as a DNS lookup or fetching a linked page without cookies or JavaScript. Every report lists exactly which external services were contacted and what was sent.',
      },
      {
        q: 'How does the breached-password check work?',
        a: 'Your browser hashes the password and sends only the first 5 characters of the hash. The full password and full hash never leave your device.',
      },
    ],
  },
];

export function Faq() {
  return (
    <DocLayout
      eyebrow="Help"
      title={
        <>
          Questions, <span className="accent-word">answered</span>
        </>
      }
      intro={
        <p>
          Short answers about what Detecto checks, how to read a report and what happens to your
          data. Lost money already? Call 1930 or report at cybercrime.gov.in.
        </p>
      }
    >
      {GROUPS.map((g, i) => (
        <DocSection key={g.title} n={i + 1} Icon={g.Icon} title={g.title}>
          <div className="space-y-2">
            {g.items.map((item) => (
              <details key={item.q} className="group rounded-lg border px-4 py-3 open:bg-accent/40">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                  {item.q}
                  <CircleHelp
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-12 group-open:text-primary"
                  />
                </summary>
                <div className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                  {item.a}
                </div>
              </details>
            ))}
          </div>
        </DocSection>
      ))}
    </DocLayout>
  );
}
