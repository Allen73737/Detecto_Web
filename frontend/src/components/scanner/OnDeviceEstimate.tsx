import { Cpu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadStudent, localEstimate } from '@/lib/student';

/** Live estimate from the distilled model running in this browser; nothing is sent anywhere. */
export function OnDeviceEstimate({ text }: { text: string }) {
  const [p, setP] = useState<number | null>(null);
  useEffect(() => {
    if (text.trim().split(/\s+/).length < 4) {
      setP(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void loadStudent().then((model) => {
        if (live) setP(model ? localEstimate(model, text) : null);
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);
  if (p === null) return null;
  const pct = Math.round(p * 100);
  return (
    <p
      role="status"
      className="flex items-center gap-2 px-1 pt-2 text-[12.5px] text-muted-foreground"
      title="A small copy of Detecto's fraud model running in your browser. Wording only: links, files and sender checks happen when you press Analyze Now."
    >
      <Cpu aria-hidden="true" className="h-3.5 w-3.5" />
      {pct >= 50
        ? `On-device estimate: ${pct}% likely fraud from the wording alone (nothing sent).`
        : `On-device estimate: ${pct}% from the wording alone (nothing sent). Not proof it is safe.`}
    </p>
  );
}
