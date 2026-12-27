/** The bar across the top of every page, and the footer. */
import Link from "next/link";
import type { ReactNode } from "react";

export function TopBar({ at, children, below }: { at: "case" | "walk" | "how"; children?: ReactNode; below?: ReactNode }) {
  const tab = (href: string, label: string, on: boolean) => (
    <Link href={href} aria-current={on ? "page" : undefined} className={`py-1 ${on ? "font-semibold text-ink underline decoration-2 underline-offset-[10px]" : "text-ink-2 hover:text-ink"}`}>
      {label}
    </Link>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-white">
      <div className="mx-auto flex min-h-[52px] max-w-[1480px] flex-wrap items-center gap-x-6 gap-y-2 px-6 py-2">
        <Link href="/" className="text-[15px] font-semibold tracking-tight">
          DME coordination agent
        </Link>
        <nav className="flex items-center gap-5">
          {tab("/", "The case", at === "case")}
          {tab("/walkthrough", "Walkthrough", at === "walk")}
          {tab("/how-it-works", "How it works", at === "how")}
        </nav>
        {children}
      </div>
      {below}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto max-w-[1480px] px-6 pb-10 pt-8 text-xs text-ink-3">
      Synthetic data only. The suppliers, the doctor&apos;s office and the patient are simulated. A dashed outline marks anything that belongs to that simulation and not to the system.
    </footer>
  );
}
