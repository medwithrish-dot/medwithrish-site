import type { InterviewPlatform } from "@/utils/interviews/platform";
import type { ReactNode } from "react";
import Link from "@/app/medicforest/_components/MedicForestLink";
import { ArrowLeft } from "lucide-react";
import { getMedicForestEntitlements } from "@/utils/medicforest/premium-access";
import { InterviewAccountControls } from "../InterviewAccountControls";
import { InterviewSidebar } from "./InterviewSidebar";
import { InterviewMobileNav } from "./InterviewMobileNav";

export type InterviewShellProps = {
  platform?: InterviewPlatform;
  title: string;
  subtitle: string;
  activeLabel: string;
  eyebrow?: string;
  heroHeader?: boolean;
  children: ReactNode;
};

export async function InterviewShell({
  platform = "medicine",
  title,
  subtitle,
  activeLabel,
  eyebrow,
  heroHeader = false,
  children,
}: InterviewShellProps) {
  const { isPremium } = await getMedicForestEntitlements();

  return (
    <main data-interview-shell className="bg-[#faf6f1] medicforest-dashboard-compact min-h-[100dvh] flex-1 text-[#071923]">
      <a href="#interview-content" className="sr-only z-50 rounded-lg bg-white px-4 py-3 font-bold text-[#a64b3d] focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to page content</a>
      <div data-interview-shell-grid className="grid min-h-[100dvh] min-w-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[200px_minmax(0,1fr)]">
        <InterviewSidebar activeLabel={activeLabel} showPremiumCard={!isPremium} />
        <div data-interview-shell-main className="min-w-0 overflow-x-clip [background:radial-gradient(ellipse_at_top_right,#f4dfd6_0%,transparent_48%),linear-gradient(145deg,#fbf6ef_5%,#f7f3ec_52%,#e7eee7_100%)]">
          <InterviewMobileNav activeLabel={activeLabel} />
          <section id="interview-content" className="mx-auto w-full max-w-[1600px] min-w-0 px-4 py-6 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
            <header className={`flex flex-col gap-5 sm:flex-row sm:justify-between ${heroHeader ? "sm:items-center" : "border-b border-[#d3dfe1] pb-7 sm:items-start"}`}>
              <div className="min-w-0">
                {activeLabel !== "Dashboard" && <Link href="/medicforest/interview/dashboard" className="inline-flex items-center gap-2 text-xs font-bold text-[#a64b3d] hover:text-[#17374c]">
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {platform === "dentistry" ? "Dentistry" : "Med Interview"} dashboard
                </Link>}
                {!heroHeader && <>
                <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#a64b3d]">{eyebrow ?? (platform === "dentistry" ? "Dentistry Interviews" : "Med Interviews")}</p>
                <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight text-[#17374c] sm:text-4xl">{title}</h1>
                <p className="mt-3 max-w-3xl text-sm leading-6 text-[#4a6370]">{subtitle}</p>
                </>}
              </div>
              <InterviewAccountControls />
            </header>
            <div className="mt-7">{children}</div>
          </section>
        </div>
      </div>
    </main>
  );
}
