import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { api } from '@/lib/api';

// System Usability Scale (Brooke, 1996), with "system" written as "Detecto".
const SUS = [
  'I think that I would like to use Detecto frequently.',
  'I found Detecto unnecessarily complex.',
  'I thought Detecto was easy to use.',
  'I think that I would need the support of a technical person to be able to use Detecto.',
  'I found the various functions in Detecto were well integrated.',
  'I thought there was too much inconsistency in Detecto.',
  'I would imagine that most people would learn to use Detecto very quickly.',
  'I found Detecto very cumbersome to use.',
  'I felt very confident using Detecto.',
  'I needed to learn a lot of things before I could get going with Detecto.',
];

const TASKS = [
  {
    id: 't1',
    text: 'Dear customer, your SBI account KYC has expired. Update within 24 hours at http://sbi-kyc-update.top or your account will be blocked.',
    scam: true,
  },
  {
    id: 't2',
    text: 'Your Amazon order #402-1188 has been delivered. Thank you for shopping with us.',
    scam: false,
  },
  {
    id: 't3',
    text: 'Work from home part-time! Earn Rs 3000 daily by liking videos. Pay Rs 499 registration fee on UPI to start today.',
    scam: true,
  },
] as const;

type Likert = 1 | 2 | 3 | 4 | 5;

function Scale({
  name,
  label,
  value,
  onChange,
  low = 'Strongly disagree',
  high = 'Strongly agree',
}: {
  name: string;
  label: string;
  value: Likert | undefined;
  onChange: (v: Likert) => void;
  low?: string;
  high?: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span>{low}</span>
        {([1, 2, 3, 4, 5] as const).map((v) => (
          <label key={v} className="flex items-center gap-1">
            <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
            {v}
          </label>
        ))}
        <span>{high}</span>
      </div>
    </fieldset>
  );
}

export function Study() {
  const [consent, setConsent] = useState(false);
  const [tasks, setTasks] = useState<Record<string, boolean>>({});
  const [sus, setSus] = useState<(Likert | undefined)[]>(Array(10).fill(undefined));
  const [helpful, setHelpful] = useState<Likert>();
  const [trust, setTrust] = useState<Likert>();
  const [experience, setExperience] = useState<'low' | 'medium' | 'high'>();
  const [device, setDevice] = useState<'phone' | 'computer'>();
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  const complete =
    consent &&
    TASKS.every((t) => t.id in tasks) &&
    sus.every(Boolean) &&
    helpful &&
    trust &&
    experience &&
    device;

  const submit = async () => {
    setState('sending');
    try {
      await api.studySubmit({
        sus: sus as number[],
        helpful: helpful!,
        trust: trust!,
        tasks: Object.fromEntries(
          TASKS.map((t) => [t.id, tasks[t.id] === t.scam ? 'correct' : 'incorrect']),
        ),
        experience: experience!,
        device: device!,
      });
      setState('done');
    } catch {
      setState('error');
    }
  };

  if (state === 'done')
    return (
      <section className="space-y-4">
        <PageHeader id="study-title" eyebrow="Usability study" title="Thank you" />
        <p>Your answers were recorded anonymously. You can close this page.</p>
      </section>
    );

  return (
    <section aria-labelledby="study-title" className="space-y-6">
      <PageHeader
        id="study-title"
        eyebrow="Usability study"
        title="Help us test Detecto"
        description="About 10 minutes. Anonymous: only your numbered choices are stored, never your name, messages or address."
      />
      <Card>
        <CardHeader>
          <CardTitle>1. Consent</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I am taking part voluntarily, I can stop at any time, and I understand that only my
            anonymous choices on this page are stored for a final-year project evaluation.
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Three short tasks</CardTitle>
          <p className="text-xs text-muted-foreground">
            Copy each message into{' '}
            <Link to="/" target="_blank" className="underline">
              Detecto
            </Link>
            , read the report, then answer.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {TASKS.map((t, i) => (
            <fieldset key={t.id} className="space-y-2">
              <legend className="text-sm font-medium">Task {i + 1}</legend>
              <blockquote className="rounded border bg-muted/40 p-3 text-sm">{t.text}</blockquote>
              <div className="flex gap-4 text-sm">
                {[
                  ['Scam', true],
                  ['Not a scam', false],
                ].map(([label, v]) => (
                  <label key={String(label)} className="flex items-center gap-1">
                    <input
                      type="radio"
                      name={t.id}
                      checked={tasks[t.id] === v}
                      onChange={() => setTasks({ ...tasks, [t.id]: v as boolean })}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. About you</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 font-medium">How comfortable are you with technology?</legend>
            {(['low', 'medium', 'high'] as const).map((v) => (
              <label key={v} className="flex items-center gap-1">
                <input
                  type="radio"
                  name="experience"
                  checked={experience === v}
                  onChange={() => setExperience(v)}
                />
                {v}
              </label>
            ))}
          </fieldset>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 font-medium">What did you use?</legend>
            {(['phone', 'computer'] as const).map((v) => (
              <label key={v} className="flex items-center gap-1">
                <input
                  type="radio"
                  name="device"
                  checked={device === v}
                  onChange={() => setDevice(v)}
                />
                {v}
              </label>
            ))}
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>4. Your opinion</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {SUS.map((q, i) => (
            <Scale
              key={q}
              name={`sus${i}`}
              label={`${i + 1}. ${q}`}
              value={sus[i]}
              onChange={(v) => setSus(sus.map((x, j) => (j === i ? v : x)))}
            />
          ))}
          <Scale
            name="helpful"
            label="11. The explanations (highlighted words, reasons) helped me decide."
            value={helpful}
            onChange={setHelpful}
          />
          <Scale
            name="trust"
            label="12. I would trust Detecto's advice before paying or sharing a code."
            value={trust}
            onChange={setTrust}
          />
        </CardContent>
      </Card>

      {state === 'error' && (
        <p role="alert" className="text-sm text-red-700">
          Your answers could not be sent. Please try again.
        </p>
      )}
      <Button onClick={() => void submit()} disabled={!complete || state === 'sending'}>
        Submit anonymously
      </Button>
    </section>
  );
}
