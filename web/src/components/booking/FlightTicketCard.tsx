import React, { useState } from 'react';
import { Briefcase, Plane } from 'lucide-react';
import { UnifiedFlight } from '../../stores/booking.store';
import { getCityNameByIata } from '../../data/airports';
import { formatVND } from '../../utils/format';

export function normalizeEnglishFlightCopy(text?: string | null): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/kiện ký gửi/gi, 'checked bag')
    .replace(/ký gửi/gi, 'checked')
    .replace(/kiện xách tay/gi, 'carry-on')
    .replace(/xách tay/gi, 'carry-on')
    .replace(/Tự chuyển hành lý\s*\(Thủ công\)/gi, 'Self-transfer baggage (Manual)')
    .replace(/Chuyển hành lý tự động/gi, 'Automatic baggage transfer');
}

function formatDuration(mins = 0): string {
  const safe = Math.max(0, Number(mins) || 0);
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

function formatClock(iso = ''): string {
  if (!iso) return '--:--';
  if (iso.includes('T')) return iso.slice(11, 16);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 5);
  return d.toISOString().slice(11, 16);
}

function formatStubDate(iso = ''): string {
  if (!iso) return 'FLEXIBLE';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'UPCOMING';
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  return `${days[d.getUTCDay()]} ${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
}

const BARCODE_WEIGHTS = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 1, 1, 2, 3, 1, 2, 1, 3, 1, 2];

interface Props {
  flight: UnifiedFlight;
  onSelect: (flight: UnifiedFlight) => void;
}

export default function FlightTicketCard({ flight, onSelect }: Props) {
  const [logoFailed, setLogoFailed] = useState(false);

  const carrierCode = (
    flight.airlineCode ||
    (flight.flightNumber ? flight.flightNumber.slice(0, 2) : 'NX')
  ).toUpperCase();
  const logoUri =
    flight.airlineLogo || `https://images.kiwi.com/airlines/64x64/${carrierCode}.png`;
  const aircraft = flight.aircraft || 'Airbus A321';
  const isDirect = flight.stops === 0;
  const stopsLabel = isDirect
    ? 'Direct'
    : `${flight.stops} stop${flight.stops > 1 ? 's' : ''}${
        flight.layoverAirports?.length ? ` · ${flight.layoverAirports.join(', ')}` : ''
      }`;
  const stubDate = formatStubDate(flight.departureTime);
  const originCity = flight.originCity || getCityNameByIata(flight.origin);
  const destCity = flight.destinationCity || getCityNameByIata(flight.destination);
  const cabin = (flight.cabinClass || 'ECONOMY').toUpperCase();
  const seatsLeft = Number(flight.seatsLeft || 30);
  const baggage = normalizeEnglishFlightCopy(
    flight.baggageSummary || '1 checked bag (20kg) • 1 carry-on (7kg)'
  );
  const transferText = !isDirect
    ? normalizeEnglishFlightCopy(
        flight.baggageTransfer ||
          (flight.baggageTransferType === 'manual'
            ? 'Self-transfer baggage (Manual)'
            : 'Automatic baggage transfer')
      )
    : '';

  return (
    <button
      type="button"
      data-testid={`web-flight-select-${flight.id}`}
      onClick={() => onSelect(flight)}
      className="w-full text-left group rounded-[22px] overflow-hidden border border-[#E3E6E0] dark:border-[#2A2D35] bg-white dark:bg-[#1C1D21] shadow-sm hover:shadow-md hover:border-[#0B7A75]/70 transition relative"
    >
      {/* Top Dark Midnight Navy Header Strip */}
      <div className="bg-[#0E1B2C] text-white grid grid-cols-12 items-center">
        <div className="col-span-8 sm:col-span-9 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 border-r border-white/15">
          <div className="flex items-center gap-3 min-w-0">
            {logoUri && !logoFailed ? (
              <img
                src={logoUri}
                alt={flight.airlineName}
                onError={() => setLogoFailed(true)}
                className="w-9 h-9 rounded-full bg-white object-contain p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-white/15 text-white font-mono text-xs font-black flex items-center justify-center shrink-0">
                {carrierCode}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold leading-tight truncate">
                {flight.airlineName}
              </div>
              <div className="text-[11px] font-medium text-slate-400 truncate">{aircraft}</div>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-lg bg-white/12 text-white text-[11px] font-extrabold whitespace-nowrap shrink-0">
            {stopsLabel}
          </span>
        </div>

        <div className="col-span-4 sm:col-span-3 px-3 py-3.5 text-center">
          <div className="font-mono text-[11px] sm:text-xs font-extrabold tracking-widest uppercase text-white">
            {stubDate}
          </div>
        </div>
      </div>

      {/* Body Split with Perforated Divider & Circular Notches */}
      <div className="grid grid-cols-12 relative">
        {/* Top & Bottom Circular Cutout Notches on the perforation seam */}
        <span
          aria-hidden="true"
          className="hidden sm:block absolute left-[75%] -top-2.5 -translate-x-1/2 w-5 h-5 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] z-10"
        />
        <span
          aria-hidden="true"
          className="hidden sm:block absolute left-[75%] -bottom-2.5 -translate-x-1/2 w-5 h-5 rounded-full bg-[#F5F6F2] dark:bg-[#121316] border border-[#E3E6E0] dark:border-[#2A2D35] z-10"
        />

        {/* Left Main Ticket (~75% on sm+) */}
        <div className="col-span-12 sm:col-span-9 p-4 sm:p-5 sm:border-r sm:border-dashed border-[#CBD5E1] dark:border-[#2E333D] space-y-4">
          {/* FROM / Route / TO */}
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-5">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                FROM
              </div>
              <div className="text-2xl sm:text-[28px] font-black tracking-tight leading-none mt-0.5 text-[#0E1B2C] dark:text-white">
                {flight.origin}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                {originCity}
              </div>
              <div className="font-mono text-sm font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                {formatClock(flight.departureTime)}
              </div>
            </div>

            <div className="flex flex-col items-center px-1">
              <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300 mb-1.5">
                {formatDuration(flight.durationMinutes)}
              </span>
              <div className="w-full flex items-center gap-2">
                <div className="flex-1 border-t-2 border-dashed border-slate-300 dark:border-slate-600" />
                <Plane className="w-4 h-4 text-[#0E1B2C] dark:text-emerald-400 shrink-0 rotate-45" />
                <div className="flex-1 border-t-2 border-dashed border-slate-300 dark:border-slate-600" />
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                TO
              </div>
              <div className="text-2xl sm:text-[28px] font-black tracking-tight leading-none mt-0.5 text-[#0E1B2C] dark:text-white">
                {flight.destination}
              </div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                {destCity}
              </div>
              <div className="font-mono text-sm font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                {formatClock(flight.arrivalTime)}
              </div>
            </div>
          </div>

          {/* Hairline Divider + FLIGHT / CLASS / SEATS */}
          <div className="pt-3.5 border-t border-[#EEF0EB] dark:border-[#2A2D35] grid grid-cols-3 gap-2">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                FLIGHT
              </div>
              <div className="font-mono text-xs sm:text-sm font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                {flight.flightNumber}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                CLASS
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                {cabin}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                SEATS
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-[#0E1B2C] dark:text-white mt-0.5">
                {seatsLeft} left
              </div>
            </div>
          </div>

          {/* 100% English Baggage & Transfer Footer */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#0B7A75] shrink-0" />
              <span>{baggage}</span>
            </span>
            {transferText && (
              <span className="text-[11px] font-bold text-[#0B7A75] dark:text-emerald-400">
                · {transferText}
              </span>
            )}
          </div>
        </div>

        {/* Right Fare & Barcode Stub (~25% on sm+) */}
        <div className="col-span-12 sm:col-span-3 p-4 sm:p-5 border-t sm:border-t-0 border-dashed border-[#CBD5E1] dark:border-[#2E333D] flex sm:flex-col items-center justify-between gap-3">
          <div className="sm:text-center">
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              FARE
            </div>
            <div className="font-mono text-lg sm:text-[19px] font-black text-[#0E1B2C] dark:text-white mt-1 leading-tight">
              {formatVND(flight.price?.amount)}
            </div>
            <div className="text-[11px] font-medium text-slate-400 mt-0.5">per person</div>
          </div>

          {/* High-Fidelity SVG Boarding Pass Barcode */}
          <svg
            data-testid="web-flight-barcode"
            viewBox="0 0 116 36"
            className="w-28 sm:w-full max-w-[120px] h-9 text-[#0E1B2C] dark:text-white"
            aria-hidden="true"
          >
            {BARCODE_WEIGHTS.reduce<{ x: number; els: React.ReactNode[] }>(
              (acc, w, idx) => {
                const width = w * 1.45;
                acc.els.push(
                  <rect
                    key={idx}
                    x={acc.x}
                    y={0}
                    width={width}
                    height={36}
                    fill="currentColor"
                  />
                );
                acc.x += width + (idx % 3 === 0 ? 2.4 : 1.7);
                return acc;
              },
              { x: 2, els: [] }
            ).els}
          </svg>
        </div>
      </div>
    </button>
  );
}
