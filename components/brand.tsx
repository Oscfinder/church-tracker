/** The church lockup: logo on the left, "THE / COVENANT / NATION SATELLITE" in a serif on the right. */
export function Brand({ size = "sm" }: { size?: "sm" | "lg" }) {
  const lg = size === "lg";
  return (
    <div className={`flex items-center ${lg ? "justify-center gap-4" : "gap-2.5"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="" height={lg ? 64 : 40} className={`${lg ? "h-16" : "h-10"} w-auto shrink-0`} />
      <div className="font-serif uppercase leading-none text-ink">
        <div className={`${lg ? "text-[11px]" : "text-[9px]"} tracking-[0.2em]`}>The</div>
        <div className={`${lg ? "text-3xl" : "text-xl"} mt-0.5 tracking-wide`}>Covenant</div>
        <div className={`${lg ? "text-[11px]" : "text-[8px]"} mt-1 tracking-[0.2em]`}>Nation Satellite</div>
      </div>
    </div>
  );
}
