"use client";

type MedicForestLogoProps = {
  className?: string;
  markOnly?: boolean;
  onDark?: boolean;
  warm?: boolean;
  priority?: boolean;
  width?: number;
  height?: number;
};

export function MedicForestLogo({
  className = "",
  markOnly = false,
  onDark = false,
  warm = false,
  width,
  height,
}: MedicForestLogoProps) {
  if (markOnly) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/brand/medicforest-tree-mark.png"
        alt="MedicForest"
        className={`inline-block shrink-0 object-contain object-left ${className}`}
        width={width ?? 48}
        height={height ?? 48}
      />
    );
  }

  if (warm) {
    return (
      <span role="img" aria-label="MedicForest" className={`inline-block shrink-0 align-middle ${className}`} style={{ background: "linear-gradient(90deg, #17374c 0%, #17374c 52%, #c95f4e 53%, #c95f4e 100%)", maskImage: "url('/brand/medicforest-logo.png')", maskSize: "contain", maskPosition: "left center", maskRepeat: "no-repeat" }}>
        {/* The transparent image preserves the original logo proportions. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/medicforest-logo.png" alt="" aria-hidden="true" className="block h-auto w-full opacity-0" width={width ?? 160} height={height ?? 38} />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={onDark ? "/brand/medicforest-logo-dark.png" : "/brand/medicforest-logo.png"}
      alt="MedicForest"
      className={`inline-block shrink-0 object-contain object-left ${className}`}
      width={width ?? 160}
      height={height ?? 38}
    />
  );
}
