import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SignIn } from './SignIn';

describe('SignIn', () => {
  it('says what the service does', () => {
    render(<SignIn denied={false} />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'A second pair of eyes on every pull request',
    );
  });

  it('leads to GitHub to sign in', () => {
    render(<SignIn denied={false} />);

    const link = screen.getByRole('link', { name: 'Sign in with GitHub' });

    expect(link.getAttribute('href')).toBe('/api/auth/github/login');
  });

  it('gives three reasons to use it', () => {
    render(<SignIn denied={false} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('has nothing to say about sign-in unless it was cancelled', () => {
    render(<SignIn denied={false} />);

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when sign-in was cancelled', () => {
    render(<SignIn denied />);

    expect(screen.getByRole('alert').textContent).toContain('Sign-in was cancelled');
  });

  it('keeps the animated pipeline away from screen readers', () => {
    render(<SignIn denied={false} />);

    // The animation only decorates; announcing six stations as "not reached
    // yet" would be wrong, and the text above it already lists the steps.
    expect(screen.queryByRole('list', { name: 'Pipeline stations' })).toBeNull();
    expect(screen.queryByRole('listitem', { name: /Webhook/ })).toBeNull();
  });
});
