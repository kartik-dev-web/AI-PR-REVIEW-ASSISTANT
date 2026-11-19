import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StageStrip } from './StageStrip';

const base = { attempts: 1, error: null };

describe('StageStrip', () => {
  it('describes a review that is being worked on and where it is', () => {
    render(<StageStrip item={{ ...base, status: 'processing', stage: 'analyzing' }} />);

    expect(
      screen.getByRole('img', { name: 'The model is reading the diff. Step 5 of 6: Model.' }),
    ).toBeTruthy();
  });

  it('describes a review that is waiting its turn', () => {
    render(<StageStrip item={{ ...base, attempts: 0, status: 'queued', stage: null }} />);

    expect(
      screen.getByRole('img', { name: 'Waiting in the queue. Step 2 of 6: Queue.' }),
    ).toBeTruthy();
  });

  it('says where a failed review stopped', () => {
    render(
      <StageStrip
        item={{ ...base, status: 'failed', stage: 'redacting', error: 'Out of memory' }}
      />,
    );

    expect(
      screen.getByRole('img', { name: 'Failed at the redact step. Step 4 of 6: Redact.' }),
    ).toBeTruthy();
  });
});
