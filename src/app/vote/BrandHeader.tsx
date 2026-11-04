/* eslint-disable @next/next/no-img-element */
export function BrandHeader({
  title,
  tagline,
  logoUrl,
  compact,
}: {
  title: string;
  tagline?: string | null;
  logoUrl?: string | null;
  compact?: boolean;
}) {
  return (
    <header className={"brand-band px-4 text-center " + (compact ? "pt-8 pb-8" : "pt-12 pb-14")}>
      {logoUrl && <img src={logoUrl} alt="" className="mx-auto mb-3 h-12 w-auto" />}
      <p className="text-xs font-bold tracking-[0.25em] text-gold uppercase">Award Night Voting</p>
      <h1 className="mt-1 text-2xl leading-tight font-extrabold">{title}</h1>
      {tagline && <p className="mt-1 text-sm text-white/80">{tagline}</p>}
    </header>
  );
}
