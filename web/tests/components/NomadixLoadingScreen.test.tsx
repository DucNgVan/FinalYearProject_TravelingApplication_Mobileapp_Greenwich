import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import NomadixLoadingScreen from '../../src/components/common/NomadixLoadingScreen';

describe('TD-144 Web RED: Midnight Minimal Editorial Loading Screen (Zero Heavy SVG)', () => {
  it('RED-TD144-WEB-01: Renders Midnight Navy brand emblem, NOMADIX name, tagline, 3 core criteria, thin progress bar, and zero legacy plane/mascot SVGs', () => {
    render(
      <NomadixLoadingScreen
        progress={48}
        message="Preparing your journeys..."
      />
    );

    const root = screen.getByTestId('nomadix-loading-screen');
    expect(root).toBeInTheDocument();
    expect(root.className).toContain('bg-[#0E1B2C]');

    expect(screen.getByTestId('nomadix-brand-emblem')).toHaveTextContent('N');
    expect(screen.getByText('NOMADIX')).toBeInTheDocument();
    expect(screen.getByText(/Travel Together\. Split Nothing But Joy\./i)).toBeInTheDocument();

    // 3 Core App Criteria
    expect(screen.getByTestId('nomadix-loading-criteria')).toBeInTheDocument();
    expect(screen.getByText(/Plan Together/i)).toBeInTheDocument();
    expect(screen.getByText(/Split Fairly/i)).toBeInTheDocument();
    expect(screen.getByText(/Privacy First/i)).toBeInTheDocument();

    // Ultra-lightweight thin progress bar
    expect(screen.getByTestId('nomadix-loading-progress-bar')).toBeInTheDocument();
    const fill = screen.getByTestId('nomadix-loading-progress-fill');
    expect(fill.getAttribute('style')).toContain('scaleX(0.48)');
    expect(screen.getByText(/Preparing your journeys/i)).toBeInTheDocument();

    // Legacy heavy scenes completely removed
    expect(screen.queryByTestId('nomadix-black-plane-svg')).toBeNull();
    expect(screen.queryByTestId('nomadix-night-moon')).toBeNull();
    expect(screen.queryByTestId('nomadix-loading-mascot-svg')).toBeNull();
    expect(screen.queryByTestId('nomadix-loading-plane-marker')).toBeNull();
  });

  it('RED-TD144-WEB-02: Progress bar fill scales smoothly with GPU transform scaleX across progress updates', () => {
    const { rerender } = render(<NomadixLoadingScreen progress={20} />);
    expect(screen.getByTestId('nomadix-loading-progress-fill').getAttribute('style')).toContain(
      'scaleX(0.2)'
    );

    rerender(<NomadixLoadingScreen progress={100} />);
    expect(screen.getByTestId('nomadix-loading-progress-fill').getAttribute('style')).toContain(
      'scaleX(1)'
    );
  });
});
