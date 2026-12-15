import { useEffect, useMemo, useRef } from "react";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import { getStripe, isPaymentsTestMode } from "@/lib/stripe-client";

type Props = {
  clientSecret: string;
  amountLabel: string;
  businessName: string;
  onBack: () => void;
  backBusy: boolean;
};

/** Card form for a booking deposit, shown over the booking page. */
export default function BookingDepositCheckout({ clientSecret, amountLabel, businessName, onBack, backBusy }: Props) {
  const stripe = useMemo(() => getStripe(), []);
  const options = useMemo(() => ({ clientSecret }), [clientSecret]);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    backRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="deposit-checkout-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#2b211c]/70 px-3 py-6 sm:px-6 sm:py-10"
    >
      <div className="mx-auto w-full max-w-xl overflow-hidden rounded-2xl bg-[#fbf6f0] shadow-2xl">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-[#e6d8c8] px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#a8834a]">{businessName}</p>
            <h2 id="deposit-checkout-title" className="mt-1 text-lg font-semibold text-[#2b211c]">
              Pay your {amountLabel} deposit
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-[#6f5f52]">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Your time is held while you pay. Your appointment is booked once payment goes through.
            </p>
          </div>
          <button
            ref={backRef}
            type="button"
            onClick={onBack}
            disabled={backBusy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#d9c7b3] px-3 py-1.5 text-xs font-medium text-[#2b211c] hover:bg-[#f1e6d9] disabled:opacity-60"
          >
            {backBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            Back
          </button>
        </div>
        {isPaymentsTestMode() && (
          <p className="border-b border-orange-300 bg-orange-100 px-5 py-2 text-center text-xs text-orange-800">
            Test mode: no real money moves here. Use card <span className="font-mono font-medium">4242 4242 4242 4242</span>.
          </p>
        )}
        <div id="checkout" className="min-h-[420px] bg-white">
          <EmbeddedCheckoutProvider stripe={stripe} options={options}>
            <EmbeddedCheckout />
          </EmbeddedCheckoutProvider>
        </div>
      </div>
    </div>
  );
}
