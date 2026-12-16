import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Loader2, ExternalLink, ShieldCheck } from 'lucide-react';
import apiClient from '../../api/client';
import { PENDING_VNPAY_BOOKING_KEY } from '../../stores/payment.store';
import { BookedHotel, BookedTicket, useBookingStore } from '../../stores/booking.store';
import { formatVND } from '../../utils/format';

const ALLOWED_MOBILE_RETURN_SCHEMES = /^(nomadix|exp|exps):\/\//i;

interface VerifiedReceipt {
  transactionReference: string;
  bookingType?: string;
  amount?: number;
  currency?: string;
  paymentMethod?: string;
  status?: string;
  paidAt?: string;
  vnpBankCode?: string | null;
  vnpTransactionNo?: string | null;
}

interface PendingBookingPayload {
  kind: 'FLIGHT' | 'HOTEL';
  payload: BookedTicket | BookedHotel;
}

interface PaymentReturnPageProps {
  onMobileRedirect?: (deepLinkUrl: string) => void;
}

export default function PaymentReturnPage({ onMobileRedirect }: PaymentReturnPageProps) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<'loading' | 'relaying' | 'success' | 'error'>('loading');
  const [receipt, setReceipt] = useState<VerifiedReceipt | null>(null);
  const [bookingKind, setBookingKind] = useState<'FLIGHT' | 'HOTEL' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [relayTarget, setRelayTarget] = useState<string>('');
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const mobileReturn = searchParams.get('mobileReturn');
    if (mobileReturn && ALLOWED_MOBILE_RETURN_SCHEMES.test(mobileReturn)) {
      const forwarded = new URLSearchParams();
      searchParams.forEach((value, key) => {
        if (key !== 'mobileReturn') {
          forwarded.append(key, value);
        }
      });
      const qs = forwarded.toString();
      const separator = mobileReturn.includes('?') ? '&' : '?';
      const deepLinkUrl = qs ? `${mobileReturn}${separator}${qs}` : mobileReturn;
      setRelayTarget(deepLinkUrl);
      setPhase('relaying');

      if (typeof onMobileRedirect === 'function') {
        onMobileRedirect(deepLinkUrl);
      } else if (typeof window !== 'undefined') {
        window.location.replace(deepLinkUrl);
      }
      return;
    }

    const vnpParams: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      if (key !== 'mobileReturn') {
        vnpParams[key] = value;
      }
    });

    if (!vnpParams.vnp_TxnRef || !vnpParams.vnp_SecureHash) {
      setErrorMessage('Missing VNPay verification parameters.');
      setPhase('error');
      return;
    }

    apiClient
      .post('/payments/vnpay/verify-return', vnpParams)
      .then((res: unknown) => {
        const data = res as { receipt?: VerifiedReceipt };
        const verified = data?.receipt || (res as VerifiedReceipt);
        setReceipt(verified);

        // Finalize pending booking recorded prior to VNPay redirect
        try {
          const rawPending = sessionStorage.getItem(PENDING_VNPAY_BOOKING_KEY);
          if (rawPending) {
            sessionStorage.removeItem(PENDING_VNPAY_BOOKING_KEY);
            const pending = JSON.parse(rawPending) as PendingBookingPayload;
            if (pending?.kind === 'FLIGHT' && pending.payload) {
              setBookingKind('FLIGHT');
              useBookingStore.getState().recordBookedTicket({
                ...(pending.payload as BookedTicket),
                paymentRef: verified.transactionReference,
              });
            } else if (pending?.kind === 'HOTEL' && pending.payload) {
              setBookingKind('HOTEL');
              useBookingStore.getState().recordBookedHotel({
                ...(pending.payload as BookedHotel),
                paymentRef: verified.transactionReference,
              });
            }
          }
        } catch {
          // ignore storage parse failure
        }

        setPhase('success');
      })
      .catch((err: unknown) => {
        const msg =
          (err as { message?: string })?.message ||
          'VNPay payment could not be verified or was declined.';
        setErrorMessage(msg);
        setPhase('error');
      });
  }, [searchParams, onMobileRedirect]);

  return (
    <div className="min-h-screen bg-[#F5F6F2] dark:bg-[#121316] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#1C1D21] border border-[#E2E8F0] dark:border-[#2A2D35] p-6 text-center space-y-5 shadow-md">
        {phase === 'loading' && (
          <div data-testid="vnpay-return-loading" className="py-8 space-y-3">
            <Loader2 className="w-10 h-10 text-[#0B7A75] animate-spin mx-auto" />
            <h1 className="text-lg font-extrabold text-[#0E1B2C] dark:text-white">
              Verifying VNPay Signature...
            </h1>
            <p className="text-xs text-slate-500">
              Checking HMAC-SHA512 checksum and confirming your transaction receipt.
            </p>
          </div>
        )}

        {phase === 'relaying' && (
          <div data-testid="vnpay-return-relaying" className="py-6 space-y-4">
            <ShieldCheck className="w-11 h-11 text-[#0B7A75] mx-auto" />
            <div>
              <h1 className="text-lg font-extrabold text-[#0E1B2C] dark:text-white">
                Returning to Nomadix Mobile App
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Completing secure VNPay verification inside the Nomadix app.
              </p>
            </div>
            {relayTarget && (
              <a
                href={relayTarget}
                className="inline-flex items-center justify-center gap-1.5 px-5 h-10 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Nomadix App</span>
              </a>
            )}
          </div>
        )}

        {phase === 'success' && (
          <div data-testid="vnpay-return-success" className="py-3 space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <div>
              <h1 className="text-xl font-black text-[#0E1B2C] dark:text-white">
                Payment Confirmed!
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Verified via VNPay HMAC-SHA512 signature &amp; saved to your Nomadix account.
              </p>
            </div>

            {receipt && (
              <div className="rounded-2xl bg-[#0E1B2C] text-white p-4 text-left space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Reference</span>
                  <span className="font-mono font-bold">{receipt.transactionReference}</span>
                </div>
                {receipt.amount !== undefined && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Amount Paid</span>
                    <span className="font-mono font-bold text-emerald-300">
                      {formatVND(receipt.amount)}
                    </span>
                  </div>
                )}
                {receipt.vnpBankCode && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Bank</span>
                    <span className="font-bold">{receipt.vnpBankCode}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Gateway</span>
                  <span className="font-bold">{receipt.paymentMethod || 'VNPAY'}</span>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    bookingKind === 'HOTEL' || receipt?.bookingType === 'HOTEL'
                      ? '/profile?modal=bookings'
                      : '/profile?modal=tickets'
                  )
                }
                className="px-5 h-10 rounded-xl bg-[#0B7A75] text-white text-xs font-extrabold"
              >
                {bookingKind === 'HOTEL' || receipt?.bookingType === 'HOTEL'
                  ? 'View My Bookings'
                  : 'View My Tickets'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/explore')}
                className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
              >
                Back to Explore
              </button>
            </div>
          </div>
        )}

        {phase === 'error' && (
          <div data-testid="vnpay-return-error" className="py-4 space-y-4">
            <XCircle className="w-12 h-12 text-red-500 mx-auto" />
            <div>
              <h1 className="text-lg font-extrabold text-[#0E1B2C] dark:text-white">
                Payment Not Completed
              </h1>
              <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errorMessage}</p>
            </div>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/flights')}
                className="px-4 h-10 rounded-xl bg-[#0E1B2C] text-white text-xs font-extrabold"
              >
                Back to Flights
              </button>
              <button
                type="button"
                onClick={() => navigate('/hotels')}
                className="px-4 h-10 rounded-xl border border-[#E3E6E0] dark:border-[#2A2D35] text-xs font-bold"
              >
                Back to Hotels
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
