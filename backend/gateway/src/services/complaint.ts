import type { CaseDoc } from '../types/domain.js';

/**
 * Complaint pack for India's National Cyber Crime Reporting Portal (cybercrime.gov.in).
 *
 * Detecto does not file anything. It drafts the text a victim needs, suggests the closest portal
 * category, lists the suspect identifiers and the evidence to attach, and marks every field only
 * the victim can fill in (amounts, transaction IDs, dates). Category names on the portal can
 * change, so the suggestion is labelled as a suggestion.
 */

const PORTAL = 'https://cybercrime.gov.in';
const HELPLINE = '1930';
const FILL = '[fill in]';

const CATEGORY_MAP: Record<string, [string, string]> = {
  'financial.upi': ['Online Financial Fraud', 'UPI related fraud'],
  'financial.banking': ['Online Financial Fraud', 'Internet banking related fraud'],
  'financial.loan': ['Online Financial Fraud', 'Choose the closest option (loan app fraud)'],
  'financial.investment': ['Online Financial Fraud', 'Choose the closest option (investment)'],
  'financial.advance_fee': ['Online Financial Fraud', 'Choose the closest option (advance fee)'],
  'financial.lottery': ['Online Financial Fraud', 'Choose the closest option (lottery / prize)'],
  'financial.money_mule': ['Online Financial Fraud', 'Choose the closest option'],
  'financial.crypto': ['Cryptocurrency crime', 'Choose the closest option'],
  'communication.credential_theft': ['Online Financial Fraud', 'Fraud call / vishing'],
  'communication.bec': ['Online Financial Fraud', 'Business email compromise / email takeover'],
  'communication.phishing': ['Online and Social Media Related Crime', 'Email phishing'],
  'other.fake_website': ['Online and Social Media Related Crime', 'Email phishing'],
  'recruitment.job_offer': ['Online and Social Media Related Crime', 'Online job fraud'],
  'recruitment.task_scam': ['Online and Social Media Related Crime', 'Online job fraud'],
  'recruitment.training_fee': ['Online and Social Media Related Crime', 'Online job fraud'],
  'other.romance': ['Online and Social Media Related Crime', 'Online matrimonial fraud'],
  'other.extortion': [
    'Online and Social Media Related Crime',
    'Cyber bullying / stalking / sexting',
  ],
  'other.impersonation': ['Online and Social Media Related Crime', 'Cheating by impersonation'],
  'other.identity_theft': [
    'Online and Social Media Related Crime',
    'Profile hacking / identity theft',
  ],
  'other.malware': ['Hacking / Compromise of computer', 'Choose the closest option'],
  'other.tech_support': ['Online Financial Fraud', 'Choose the closest option (tech support)'],
};

const ENTITY_LABEL: Record<string, string> = {
  phone: 'Phone number',
  upi: 'UPI ID',
  url: 'Website / link',
  domain: 'Website domain',
  email: 'Email address',
  crypto_wallet: 'Crypto wallet',
  ip: 'IP address',
  org: 'Organisation named',
};

export interface ComplaintField {
  label: string;
  value: string;
  /** True when only the victim can supply the value. */
  needsInput: boolean;
}

export interface ComplaintPack {
  portal: string;
  helpline: string;
  suggestedCategory: { category: string; subCategory: string; basis: string };
  fields: ComplaintField[];
  suspects: { type: string; label: string; value: string; masked: boolean; evidence: string[] }[];
  evidence: { ref: string; label: string; verdict: string; summary: string; addedAt: string }[];
  checklist: string[];
  notes: string[];
  text: string;
}

function dominantCategory(c: CaseDoc): string {
  const score = new Map<string, number>();
  for (const ev of c.evidence) {
    const cat = ev.report.category.primary;
    if (cat === 'unknown') continue;
    score.set(cat, (score.get(cat) ?? 0) + (ev.report.riskScore ?? 0) + 1);
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'unknown';
}

export function buildComplaint(c: CaseDoc): ComplaintPack {
  const cat = dominantCategory(c);
  const [category, subCategory] = CATEGORY_MAP[cat] ?? ['Any other cyber crime', 'Describe it'];

  const findings = new Map<string, number>();
  for (const ev of c.evidence)
    for (const f of ev.report.findings)
      if (f.severity !== 'info') findings.set(f.title, (findings.get(f.title) ?? 0) + 1);
  const topFindings = [...findings.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([t]) => t);

  const suspectMap = new Map<string, ComplaintPack['suspects'][number]>();
  c.evidence.forEach((ev, i) => {
    for (const e of ev.report.entities) {
      if (!ENTITY_LABEL[e.type]) continue;
      const key = `${e.type}:${e.value.toLowerCase()}`;
      const entry = suspectMap.get(key) ?? {
        type: e.type,
        label: ENTITY_LABEL[e.type]!,
        value: e.value,
        masked: /[•*]/.test(e.value),
        evidence: [],
      };
      if (!entry.evidence.includes(`E${i + 1}`)) entry.evidence.push(`E${i + 1}`);
      suspectMap.set(key, entry);
    }
  });
  const order = ['phone', 'upi', 'email', 'url', 'domain', 'crypto_wallet', 'ip', 'org'];
  const suspects = [...suspectMap.values()].sort(
    (a, b) => order.indexOf(a.type) - order.indexOf(b.type),
  );

  const evidence = c.evidence.map((ev, i) => ({
    ref: `E${i + 1}`,
    label: ev.label,
    verdict: ev.report.verdict,
    summary: ev.report.executiveSummary,
    addedAt: ev.addedAt,
  }));

  const first = c.evidence.map((e) => e.addedAt).sort()[0] ?? c.createdAt;
  const description = [
    `I received ${c.evidence.length || 'the'} suspicious message(s)/item(s) that I believe are part of a scam.`,
    topFindings.length
      ? `An automated check (Detecto) found these warning signs: ${topFindings.join('; ')}.`
      : '',
    suspects.length
      ? `The sender used: ${suspects
          .slice(0, 6)
          .map((s) => `${s.label.toLowerCase()} ${s.value}`)
          .join(', ')}.`
      : '',
    `What happened, in my own words: ${FILL}`,
    `Money lost (if any): ${FILL} — paid via ${FILL} on ${FILL}, transaction/UTR ID ${FILL}.`,
  ]
    .filter(Boolean)
    .join(' ');

  const fields: ComplaintField[] = [
    { label: 'Category (suggested)', value: category, needsInput: false },
    { label: 'Sub-category (suggested)', value: subCategory, needsInput: false },
    {
      label: 'Approximate date and time of incident',
      value: `${FILL} (first evidence added to Detecto: ${first.slice(0, 16).replace('T', ' ')} UTC)`,
      needsInput: true,
    },
    {
      label: 'Where it happened (WhatsApp, SMS, call, website, email…)',
      value: FILL,
      needsInput: true,
    },
    { label: 'Amount lost (₹)', value: FILL, needsInput: true },
    { label: 'Bank / wallet and transaction (UTR) ID', value: FILL, needsInput: true },
    { label: 'Description of the incident', value: description, needsInput: true },
  ];

  const checklist = [
    'Screenshots of every message, call log and payment (keep the originals on your phone).',
    'Bank or UPI statement showing the transaction, with the transaction / UTR ID.',
    'Full phone numbers, UPI IDs and links copied from the original messages.',
    'A government ID for the portal sign-in (it uses your mobile number for OTP).',
    'If money was lost: call 1930 first. Reporting within the first hours gives the best chance of freezing it.',
  ];
  const notes = [
    'Detecto does not file the complaint for you; submit it yourself on cybercrime.gov.in.',
    'Portal category names can change. The category above is a suggestion: pick the closest option.',
    ...(suspects.some((s) => s.masked)
      ? [
          'Some identifiers are partly masked (•) because Detecto never stores full phone numbers. Copy the full values from your original messages.',
        ]
      : []),
  ];

  const text = [
    'COMPLAINT DRAFT — National Cyber Crime Reporting Portal (cybercrime.gov.in)',
    `Helpline: ${HELPLINE} (call immediately if money was lost)`,
    '',
    ...fields.map((f) => `${f.label}:\n${f.value}\n`),
    'SUSPECT DETAILS',
    ...(suspects.length
      ? suspects.map((s) => `- ${s.label}: ${s.value} (seen in ${s.evidence.join(', ')})`)
      : ['- none extracted; add any numbers, IDs or links you have']),
    '',
    'EVIDENCE TO ATTACH',
    ...evidence.map((e) => `- ${e.ref} ${e.label}: ${e.verdict} — ${e.summary}`),
    '',
    'CHECKLIST',
    ...checklist.map((x) => `- ${x}`),
    '',
    'NOTES',
    ...notes.map((x) => `- ${x}`),
    '',
    `Prepared with Detecto from case "${c.title}". Detecto does not determine whether any person committed fraud.`,
  ].join('\n');

  return {
    portal: PORTAL,
    helpline: HELPLINE,
    suggestedCategory: {
      category,
      subCategory,
      basis: cat === 'unknown' ? 'No scam category was identified' : `Detecto category ${cat}`,
    },
    fields,
    suspects,
    evidence,
    checklist,
    notes,
    text,
  };
}
