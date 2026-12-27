/**
 * The guided version, for presenting: twelve steps, one picture each. The
 * pictures play recorded runs through the real reducer, policy and rules.
 */
import type { Metadata } from "next";
import { TopBar } from "../_components/chrome";
import { Walkthrough } from "./shell";

export const metadata: Metadata = { title: "Walkthrough · DME coordination agent" };

export default async function Page({ searchParams }: PageProps<"/walkthrough">) {
  const { step } = await searchParams;
  return (
    <div className="min-h-screen">
      <TopBar at="walk" />
      <Walkthrough step={String(step)} />
    </div>
  );
}
