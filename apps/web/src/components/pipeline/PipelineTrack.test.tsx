import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { STATIONS, stationStates } from '@/lib/pipeline';
import { PipelineTrack } from './PipelineTrack';

const AT_MODEL = stationStates({ status: 'processing', stage: 'analyzing' });

function stations(): HTMLElement[] {
  return within(screen.getByRole('list', { name: 'Pipeline stations' })).getAllByRole('listitem');
}

describe('PipelineTrack', () => {
  it('lists every station, in the order a pull request reaches them', () => {
    render(<PipelineTrack states={AT_MODEL} position={4} />);

    const items = stations();

    expect(items).toHaveLength(STATIONS.length);
    STATIONS.forEach((station, index) => {
      expect(within(items[index] as HTMLElement).getByText(station.label)).toBeTruthy();
      expect(within(items[index] as HTMLElement).getByText(station.detail)).toBeTruthy();
    });
  });

  it('marks the station being worked on as the current step', () => {
    render(<PipelineTrack states={AT_MODEL} position={4} />);

    const current = stations().filter((item) => item.getAttribute('aria-current') === 'step');

    expect(current).toHaveLength(1);
    expect(within(current[0] as HTMLElement).getByText('Model')).toBeTruthy();
  });

  it('says in words what state each station is in, not only in colour', () => {
    render(<PipelineTrack states={AT_MODEL} position={4} />);

    const items = stations();

    expect(within(items[0] as HTMLElement).getByText('complete')).toBeTruthy();
    expect(within(items[4] as HTMLElement).getByText('in progress')).toBeTruthy();
    expect(within(items[5] as HTMLElement).getByText('not reached yet')).toBeTruthy();
  });

  it('says which station failed', () => {
    const failed = stationStates({ status: 'failed', stage: 'redacting' });
    render(<PipelineTrack states={failed} position={3} />);

    expect(within(stations()[3] as HTMLElement).getByText('failed')).toBeTruthy();
    expect(stations().some((item) => item.getAttribute('aria-current') === 'step')).toBe(false);
  });

  it('shows how many reviews wait, only when some do', () => {
    const { rerender } = render(<PipelineTrack states={AT_MODEL} position={4} queued={3} />);
    expect(within(stations()[1] as HTMLElement).getByText('3')).toBeTruthy();

    rerender(<PipelineTrack states={AT_MODEL} position={4} queued={0} />);
    expect(within(stations()[1] as HTMLElement).queryByText('0')).toBeNull();
  });

  it('shows the note under the active station and nowhere else', () => {
    render(<PipelineTrack states={AT_MODEL} position={4} note={<span>14s</span>} />);

    expect(within(stations()[4] as HTMLElement).getByText('14s')).toBeTruthy();
    expect(screen.getAllByText('14s')).toHaveLength(1);
  });

  it('has no note to show when no station is active', () => {
    const done = stationStates({ status: 'completed', stage: null });
    render(<PipelineTrack states={done} position={5} note={<span>14s</span>} />);

    expect(screen.queryByText('14s')).toBeNull();
  });

  it('presses the seal on the last station only for a completed review', () => {
    const done = stationStates({ status: 'completed', stage: null });
    const plain = render(<PipelineTrack states={done} position={5} />);
    const without = plain.container.querySelectorAll('svg').length;
    plain.unmount();

    const stamped = render(<PipelineTrack states={done} position={5} stamp />);

    expect(stamped.container.querySelectorAll('svg').length).toBe(without + 1);
  });
});
