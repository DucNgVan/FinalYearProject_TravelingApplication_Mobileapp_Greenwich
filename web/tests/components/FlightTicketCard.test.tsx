import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FlightTicketCard from '../../src/components/booking/FlightTicketCard';

describe('TD-133 RED: Web Perforated Boarding Pass FlightTicketCard (100% English + Exact Mobile Visual Parity)', () => {
  const sampleFlight = {
    id: 'flt-vj-0505',
    airlineCode: 'VJ',
    airlineName: 'VietJet Air',
    airlineLogo: 'https://images.kiwi.com/airlines/64x64/VJ.png',
    aircraft: 'Airbus A321',
    flightNumber: 'VJ-0505',
    origin: 'HAN',
    destination: 'DAD',
    departureTime: '2026-12-13T20:50:00Z',
    arrivalTime: '2026-12-13T22:10:00Z',
    durationMinutes: 80,
    stops: 0,
    cabinClass: 'ECONOMY',
    seatsLeft: 30,
    baggageSummary: '1 kiện ký gửi (20kg) • 1 kiện xách tay (7kg)',
    price: { amount: 1193940, currency: 'VND' },
  };

  it('RED-TD133-WEB-01: renders Boarding Pass layout (Header Navy + Date Stub, FROM/TO, FLIGHT/CLASS/SEATS, FARE + Barcode SVG)', () => {
    const onSelect = vi.fn();
    render(<FlightTicketCard flight={sampleFlight} onSelect={onSelect} />);

    expect(screen.getByText('VietJet Air')).toBeInTheDocument();
    expect(screen.getByText('Airbus A321')).toBeInTheDocument();
    expect(screen.getByText('Direct')).toBeInTheDocument();
    expect(screen.getByText('SUN 13 DEC')).toBeInTheDocument();
    expect(screen.getByText('HAN')).toBeInTheDocument();
    expect(screen.getByText('DAD')).toBeInTheDocument();
    expect(screen.getByText('1h 20m')).toBeInTheDocument();
    expect(screen.getByText('VJ-0505')).toBeInTheDocument();
    expect(screen.getByText('ECONOMY')).toBeInTheDocument();
    expect(screen.getByText('30 left')).toBeInTheDocument();
    expect(screen.getByText('FARE')).toBeInTheDocument();
    expect(screen.getByText('per person')).toBeInTheDocument();
    expect(screen.getByTestId('web-flight-barcode')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('web-flight-select-flt-vj-0505'));
    expect(onSelect).toHaveBeenCalledWith(sampleFlight);
  });

  it('RED-TD133-WEB-02: translates any legacy Vietnamese baggage/transfer strings into clean English', () => {
    render(<FlightTicketCard flight={sampleFlight} onSelect={vi.fn()} />);

    expect(screen.getByText('1 checked bag (20kg) • 1 carry-on (7kg)')).toBeInTheDocument();
    expect(screen.queryByText(/kiện|ký gửi|xách tay/i)).toBeNull();
  });
});
