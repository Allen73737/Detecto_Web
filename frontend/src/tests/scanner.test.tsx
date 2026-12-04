import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProgressStages } from '@/components/scanner/ProgressStages';
import { clipboardFiles } from '@/components/scanner/clipboard';
import { Scanner } from '@/components/scanner/Scanner';
import { renderWithProviders } from './render';

describe('Scanner', () => {
  it('attaches a pasted screenshot (Ctrl+V) and names it clearly', async () => {
    renderWithProviders(<Scanner />);
    const box = screen.getByLabelText('Text or link to check');
    const shot = new File([new Uint8Array([137, 80, 78, 71])], 'image.png', { type: 'image/png' });
    fireEvent.paste(box, { clipboardData: { files: [shot], getData: () => '' } });
    expect(await screen.findByText(/^pasted-screenshot-\d{6}\.png$/)).toBeInTheDocument();
    expect(box).toHaveValue('');
    expect(screen.getByRole('button', { name: /Analyze Now/ })).toBeEnabled();
  });

  it('keeps real file names and ignores text-only pastes', () => {
    const named = new File(['x'], 'offer-letter.pdf', { type: 'application/pdf' });
    const dt = { files: [named] } as unknown as DataTransfer;
    expect(clipboardFiles(dt)[0]?.name).toBe('offer-letter.pdf');
    expect(clipboardFiles({ files: [] } as unknown as DataTransfer)).toEqual([]);
    expect(clipboardFiles(null)).toEqual([]);
  });

  it('is disabled until something is entered, then submits text to the gateway', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ scanId: 'abc' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      }),
    );
    renderWithProviders(<Scanner />);
    const button = screen.getByRole('button', { name: /Analyze Now/ });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Text or link to check'), 'share your OTP');
    expect(button).toBeEnabled();
    await userEvent.click(button);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/v1\/analyze$/);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ text: 'share your OTP' });
    expect(new Headers((init as RequestInit).headers).get('X-Detecto-Session')).toBeTruthy();
  });

  it('expands to full screen keeping the text, and Escape closes it', async () => {
    renderWithProviders(<Scanner />);
    await userEvent.type(screen.getByLabelText('Text or link to check'), 'pay the fee');
    await userEvent.click(screen.getByRole('button', { name: 'Expand scanner to full screen' }));
    const dialog = screen.getByRole('dialog', { name: 'Scanner, full screen' });
    expect(dialog).toContainElement(screen.getByLabelText('Text or link to check'));
    expect(screen.getByLabelText('Text or link to check')).toHaveValue('pay the fee');
    expect(document.body.style.overflow).toBe('hidden');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Text or link to check')).toHaveValue('pay the fee');
    expect(document.body.style.overflow).toBe('');
  });

  it('blocks text over 10,000 characters', () => {
    renderWithProviders(<Scanner />);
    fireEvent.change(screen.getByLabelText('Text or link to check'), {
      target: { value: 'a'.repeat(10_001) },
    });
    expect(screen.getByText(/too long/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyze Now/ })).toBeDisabled();
  });

  it('lists added files with remove buttons', async () => {
    renderWithProviders(<Scanner />);
    const file = new File(['hello'], 'screenshot.png', { type: 'image/png' });
    await userEvent.upload(screen.getByTestId('file-input'), file);
    expect(await screen.findByText('screenshot.png')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove screenshot.png' }));
    expect(screen.queryByText('screenshot.png')).not.toBeInTheDocument();
  });
});

describe('ProgressStages', () => {
  it('reflects the real stage with accessible progress', () => {
    renderWithProviders(<ProgressStages stage="analyzing" progress={0.4} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByText('Analysing').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText(/Recognising content/).textContent).toContain('complete');
  });

  it('shows what the active step is doing, politely announced', () => {
    renderWithProviders(
      <ProgressStages stage="extracting" progress={0.3} detail="Reading page 2 of 3 with OCR" />,
    );
    const note = screen.getByRole('status');
    expect(note).toHaveTextContent('Reading page 2 of 3 with OCR');
    expect(note).toHaveAttribute('aria-live', 'polite');
    expect(note.closest('li')).toHaveAttribute('aria-current', 'step');
  });
});
