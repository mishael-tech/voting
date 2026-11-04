"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-11 rounded-xl bg-black px-5 font-semibold text-white"
    >
      Print
    </button>
  );
}
