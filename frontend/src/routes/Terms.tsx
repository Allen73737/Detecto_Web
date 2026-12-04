import { Ban, FileCheck2, Info, Scale } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DocLayout, DocSection } from '@/components/layout/DocLayout';

export function Terms() {
  return (
    <DocLayout
      eyebrow="Terms"
      title="Terms of use"
      intro={
        <p>
          Plain-language terms for using Detecto, a free and open-source final-year B.Tech project.
          By using the site, the API or the browser extension you agree to them.
        </p>
      }
    >
      <DocSection n={1} Icon={Info} title="What Detecto is, and is not">
        <ul>
          <li>
            Detecto gives an automated, explained opinion about whether content shows signs of fraud
            or scams. It is decision support, not a guarantee, and not legal, financial or law-
            enforcement advice.
          </li>
          <li>
            A low risk score does not mean content is safe. Always verify through an official
            channel you found yourself before paying, sharing an OTP or entering a password.
          </li>
          <li>
            Detecto does not decide whether any person or organisation committed fraud. Report
            suspected crime to 1930 or cybercrime.gov.in.
          </li>
        </ul>
      </DocSection>
      <DocSection n={2} Icon={FileCheck2} title="Your content">
        <ul>
          <li>
            Only submit content you are allowed to share. Avoid uploading other people&apos;s
            personal documents unless you need to check them.
          </li>
          <li>
            Content is processed and retained as described in the{' '}
            <Link to="/privacy" className="link-underline text-foreground">
              privacy notice
            </Link>
            . Feedback and community reports are reviewed by a person before any reuse.
          </li>
        </ul>
      </DocSection>
      <DocSection n={3} Icon={Ban} title="Acceptable use">
        <ul>
          <li>Do not use Detecto to test or refine scams, phishing pages or malware.</li>
          <li>
            Do not attempt to overload the service, bypass rate limits, or use the link checker to
            reach internal networks.
          </li>
          <li>Keep API keys secret. Keys that are abused may be revoked without notice.</li>
        </ul>
      </DocSection>
      <DocSection n={4} Icon={Scale} title="No warranty">
        <p>
          The service is provided “as is”, without warranty of any kind, and may be unavailable or
          change at any time. To the extent permitted by law, the authors are not liable for losses
          arising from reliance on its results. The source code is available under its open-source
          licence.
        </p>
      </DocSection>
    </DocLayout>
  );
}
