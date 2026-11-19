import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RiskBadge, SeverityBadge, StatusBadge } from './Badges';

describe('StatusBadge', () => {
  it.each([
    [{ status: 'queued', attempts: 0, error: null }, 'Queued'],
    [{ status: 'processing', attempts: 1, error: null }, 'Reviewing'],
    [{ status: 'completed', attempts: 1, error: null }, 'Reviewed'],
    [{ status: 'failed', attempts: 3, error: 'boom' }, 'Failed'],
    [{ status: 'skipped', attempts: 1, error: null }, 'Skipped'],
  ] as const)('shows %o as "%s"', (item, label) => {
    render(<StatusBadge item={item} />);

    expect(screen.getByText(label)).toBeTruthy();
  });

  it('shows a queued review that is waiting for another attempt as "Retrying"', () => {
    render(<StatusBadge item={{ status: 'queued', attempts: 2, error: 'LLM request failed' }} />);

    expect(screen.getByText('Retrying')).toBeTruthy();
  });
});

describe('RiskBadge', () => {
  it.each(['low', 'medium', 'high'] as const)('writes out "%s risk"', (risk) => {
    render(<RiskBadge risk={risk} />);

    expect(screen.getByText(`${risk} risk`)).toBeTruthy();
  });

  it('shows a dash, with a spoken explanation, before there is a rating', () => {
    render(<RiskBadge risk={null} />);

    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('No risk rating yet')).toBeTruthy();
  });
});

describe('SeverityBadge', () => {
  it('shows the severity', () => {
    render(<SeverityBadge severity="high" />);

    expect(screen.getByText('high')).toBeTruthy();
  });
});
