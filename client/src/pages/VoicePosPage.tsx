import { useEffect, useRef } from "react";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { SaleReview } from "../features/sales/SaleReview.tsx";
import { useSaleSession } from "../features/sales/SaleSession.tsx";
import { DemoPhrases, VoiceCapture } from "../features/sales/VoiceCapture.tsx";

export default function VoicePosPage() {
  const { speech } = useSaleSession();
  const stop = useRef(speech.stop);
  stop.current = speech.stop;

  // Never leave the microphone on after leaving this page. The words heard so far are kept.
  useEffect(() => () => stop.current(), []);

  return (
    <>
      <PageHeader title="Voice POS" description="Speak or type a sale in English, Hinglish or Hindi" />
      {/* Phone order: capture, review, demo phrases. Wide screens: review sits beside the other two. */}
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <VoiceCapture />
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <SaleReview />
        </div>
        <DemoPhrases />
      </div>
    </>
  );
}
