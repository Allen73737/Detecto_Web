import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConversationTimeline } from '@/components/report/ConversationTimeline';
import type { Report } from '@/lib/types';
import fixture from './fixtures/report.json';

const base = fixture as unknown as Report;

function withChat(chat: Record<string, unknown> | null): Report {
  const moduleOutputs = { ...base.technical.moduleOutputs };
  if (chat) moduleOutputs['chat.conversation:in-1'] = chat;
  return { ...base, technical: { ...base.technical, moduleOutputs } };
}

describe('conversation timeline', () => {
  it('shows the scam script, who asked for money and the risky messages', () => {
    render(
      <ConversationTimeline
        report={withChat({
          messages: 6,
          truncated: false,
          people: 2,
          stepsFirstSeenAt: { trust: 1, opportunity: 3, payment_request: 6 },
          followsScamScript: true,
          firstRiskyMessage: 6,
          askedForMoneyOrCodes: ['Person A'],
          timeline: [
            {
              index: 6,
              when: '14/03/2026 11:45 am',
              from: 'Person A',
              steps: ['payment_request', 'pressure'],
              fraudProbability: 0.93,
              rules: ['Upfront fee'],
              text: 'Pay the registration fee today',
            },
          ],
          note: 'Names are replaced.',
        })}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/known scam script.*Person A/);
    expect(screen.getByText(/fraud probability 93%/)).toBeInTheDocument();
    expect(screen.getByText('Asks for money or codes · message 6')).toBeInTheDocument();
  });

  it('renders nothing for reports without a chat', () => {
    const { container } = render(<ConversationTimeline report={withChat(null)} />);
    expect(container).toBeEmptyDOMElement();
  });
});
