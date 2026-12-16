interface SizedIconProps {
  className?: string;
}

interface TintedSilhouetteIconProps {
  src: string;
  tintClass: string;
  className?: string;
}

export function TintedSilhouetteIcon({
  src,
  tintClass,
  className = 'w-7 h-7',
}: TintedSilhouetteIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`relative isolate inline-flex items-center justify-center shrink-0 overflow-hidden mix-blend-multiply select-none ${className}`}
    >
      <img
        src={src}
        alt=""
        className="w-full h-full object-contain pointer-events-none select-none"
      />
      <span
        className={`absolute inset-0 pointer-events-none mix-blend-screen ${tintClass}`}
      />
    </span>
  );
}

export function NormalStatusImgIcon({ className = 'w-7 h-7' }: SizedIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 rounded-full overflow-hidden ring-1 ring-emerald-500/45 bg-[#8CEBBF] select-none ${className}`}
    >
      <img
        src="/assets/aistudio/image_c7dacefd.png"
        alt=""
        className="w-full h-full object-contain scale-[1.28] hue-rotate-[-28deg] saturate-[0.95] contrast-105 pointer-events-none select-none"
      />
    </span>
  );
}

export function WarningStatusImgIcon({ className = 'w-7 h-7' }: SizedIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden select-none ${className}`}
    >
      <img
        src="/assets/aistudio/image_4bfc96b0.png"
        alt=""
        className="w-full h-full object-contain mix-blend-multiply hue-rotate-[32deg] saturate-[1.12] pointer-events-none select-none"
      />
    </span>
  );
}

export function RiskScoreImgIcon({ className = 'w-7 h-7' }: SizedIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden select-none ${className}`}
    >
      <img
        src="/assets/aistudio/image_32b9ed4c.png"
        alt=""
        className="w-full h-full object-contain scale-[1.08] mix-blend-multiply pointer-events-none select-none"
      />
    </span>
  );
}

export function BoreholePumpImgIcon({ className = 'w-10 h-[35px]' }: SizedIconProps) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-start justify-center shrink-0 overflow-hidden select-none ${className}`}
    >
      <img
        src="/assets/aistudio/image_ef27e7dc.png"
        alt=""
        className="w-full h-auto shrink-0 mix-blend-multiply saturate-[0.95] contrast-105 pointer-events-none select-none"
      />
    </span>
  );
}

export function MotorTempImgIcon({
  className = 'w-7 h-7',
  isAlert = false,
}: SizedIconProps & { isAlert?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 rounded-lg overflow-hidden bg-[#101A21] shadow-xs ring-1 ring-inset select-none ${
        isAlert ? 'ring-rose-400/70' : 'ring-emerald-800/30'
      } ${className}`}
    >
      <img
        src="/assets/aistudio/image_3f9dba96.png"
        alt=""
        className="w-full h-full object-cover object-[50%_26%] scale-[1.32] contrast-[1.45] brightness-95 pointer-events-none select-none"
      />
    </span>
  );
}
