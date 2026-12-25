import { MessagesSquare } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import type { Report } from '@/lib/types';

interface TimelineItem {
  index: number;
  when: string;
  from: string;
  steps: string[];
  fraudProbability: number | null;
  rules: string[];
  text: string;
}

interface Conversation {
  messages: number;
  truncated: boolean;
  people: number;
  stepsFirstSeenAt: Record<string, number>;
  followsScamScript: boolean;
  firstRiskyMessage: number | null;
  askedForMoneyOrCodes: string[];
  timeline: TimelineItem[];
  note: string;
}

const STEP_LABEL: Record<string, string> = {
  trust: 'Building trust',
  opportunity: 'An "opportunity"',
  payment_request: 'Asks for money or codes',
  pressure: 'Pressure',
};

/** Timeline of a WhatsApp chat export: where the conversation turns into a scam. */
export function ConversationTimeline({ report }: { report: Report }) {
  const chats = Object.entries(report.technical.moduleOutputs)
    .filter(([key]) => key.startsWith('chat.conversation'))
    .map(([, value]) => value as Conversation);
  if (chats.length === 0) return null;
  return (
    <>
      {chats.map((c, n) => (
        <Card key={n}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessagesSquare aria-hidden="true" className="h-4 w-4 text-primary" />
              Conversation analysis
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {c.messages} messages between {c.people} people
              {c.truncated && ' (only the first 500 were analysed)'}. {c.note}
            </p>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {c.followsScamScript ? (
              <p role="status" className="font-medium text-red-700">
                This chat follows a known scam script: trust, then an opportunity, then a request
                for money or codes
                {c.askedForMoneyOrCodes.length > 0 &&
                  ` (asked by ${c.askedForMoneyOrCodes.join(', ')})`}
                .
              </p>
            ) : (
              <p role="status">
                The chat does not follow the trust, opportunity, payment pattern. This is not proof
                that it is safe.
              </p>
            )}
            {Object.keys(c.stepsFirstSeenAt).length > 0 && (
              <ol
                className="flex flex-wrap gap-2"
                aria-label="Scam steps in the order they appeared"
              >
                {Object.entries(c.stepsFirstSeenAt).map(([step, at]) => (
                  <li key={step} className="rounded border px-2 py-1 text-xs">
                    {STEP_LABEL[step] ?? step} · message {at}
                  </li>
                ))}
              </ol>
            )}
            {c.timeline.length > 0 && (
              <ol className="space-y-2 border-l-2 border-primary/30 pl-4">
                {c.timeline.map((t) => (
                  <li key={t.index} className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Message {t.index} · {t.from} · {t.when}
                      {t.fraudProbability !== null &&
                        ` · fraud probability ${Math.round(t.fraudProbability * 100)}%`}
                    </p>
                    <p className="whitespace-pre-wrap">{t.text}</p>
                    {(t.steps.length > 0 || t.rules.length > 0) && (
                      <p className="text-xs">
                        {[...t.steps.map((s) => STEP_LABEL[s] ?? s), ...t.rules].join(' · ')}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      ))}
    </>
  );
}
