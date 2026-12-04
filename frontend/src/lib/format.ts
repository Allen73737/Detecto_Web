import type { Report } from './types';

export const VERDICT_LABEL: Record<Report['verdict'], string> = {
  low: 'Low risk',
  limited: 'Limited risk',
  moderate: 'Moderate risk',
  high: 'High risk',
  critical: 'Critical risk',
  inconclusive: 'Inconclusive',
};

export const CATEGORY_LABEL: Record<string, string> = {
  'financial.banking': 'Banking / KYC fraud',
  'financial.upi': 'UPI payment fraud',
  'financial.investment': 'Investment fraud',
  'financial.crypto': 'Crypto fraud',
  'financial.loan': 'Loan fraud',
  'financial.lottery': 'Lottery / prize scam',
  'financial.advance_fee': 'Advance-fee scam',
  'financial.money_mule': 'Money-mule / account rental',
  'recruitment.job_offer': 'Fake job offer',
  'recruitment.task_scam': 'Task / part-time job scam',
  'recruitment.training_fee': 'Job registration or training-fee scam',
  'communication.phishing': 'Phishing message',
  'communication.bec': 'Payment redirection (BEC)',
  'communication.credential_theft': 'Credential / OTP theft',
  'other.impersonation': 'Authority or brand impersonation',
  'other.romance': 'Romance scam',
  'other.identity_theft': 'Identity theft',
  'other.marketplace': 'Marketplace scam',
  'other.tech_support': 'Tech-support scam',
  'other.fake_website': 'Fake or phishing website',
  'other.malicious_qr': 'Malicious QR code',
  'other.delivery': 'Fake delivery scam',
  'other.utility': 'Fake utility notice',
  'other.malware': 'Malicious file',
  'other.extortion': 'Sextortion / blackmail',
  unknown: 'No specific category',
};

export const categoryLabel = (id: string) => CATEGORY_LABEL[id] ?? id;

export function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const EVIDENCE_KIND_LABEL: Record<string, string> = {
  verified_external: 'Verified (external)',
  model_inference: 'AI model inference',
  rule_match: 'Rule match',
};
