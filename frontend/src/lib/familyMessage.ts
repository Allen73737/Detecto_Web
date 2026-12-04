import { categoryLabel } from './format';
import type { Report } from './types';

const HEADLINE: Record<Report['verdict'], string> = {
  critical: '🚨 This looks like a SCAM',
  high: '⚠️ This looks like a scam',
  moderate: '⚠️ This has warning signs of a scam',
  limited: 'ℹ️ A few warning signs were found',
  low: 'ℹ️ Few warning signs were found',
  inconclusive: 'ℹ️ This could not be fully checked',
};

const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;

/**
 * A short, plain-language warning to forward to family on WhatsApp/SMS. It contains only the
 * verdict, the main reasons and one action: no report link, no submitted text, no scores
 * presented as probabilities, and it never calls anything "safe".
 */
export function familyMessage(report: Report): string {
  const lines: string[] = [];
  const category =
    report.category.primary !== 'unknown' ? ` (${categoryLabel(report.category.primary)})` : '';
  lines.push(`${HEADLINE[report.verdict]}${report.verdict === 'inconclusive' ? '' : category}.`);

  const reasons = [...report.findings]
    .filter((f) => f.severity !== 'info')
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
    .slice(0, 3)
    .map((f) => `• ${f.title}`);
  if (reasons.length) lines.push('', 'Why:', ...reasons);

  if (report.verdict === 'low' || report.verdict === 'limited') {
    lines.push(
      '',
      'That does not prove it is safe. Check with the company using a number you find yourself.',
    );
  } else if (report.verdict === 'inconclusive') {
    lines.push('', 'Treat it with caution until you can check it another way.');
  }

  const action =
    report.recommendedActions.find((a) => a.priority === 'immediate') ??
    report.recommendedActions[0];
  if (action) lines.push('', `What to do: ${action.action}`);

  lines.push(
    '',
    'Never share an OTP, PIN or password. Lost money? Call 1930 or report at cybercrime.gov.in.',
    '— Checked with Detecto',
  );
  return lines.join('\n');
}

export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
