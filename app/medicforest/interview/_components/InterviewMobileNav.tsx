"use client";

import Link from "@/app/medicforest/_components/MedicForestLink";
import { useVisiblePathname } from "@/app/medicforest/_components/useVisiblePathname";
import { InterviewMobileNav as UcatLandingMobileNav } from "./UcatLandingMobileNav";
import { useInterviewPlatform } from "../_lib/platform-context";
import { InterviewDeviceBanner } from "./InterviewDeviceBanner";
import { getLandingActiveLabel } from "./InterviewSidebar";
import { medicForestPublicHref } from "@/utils/medicforest/public-navigation";
import { MedicForestLogo } from "@/app/medicforest/_components/MedicForestLogo";
import { Menu } from "lucide-react";
import styles from "./InterviewMobileNav.module.css";

const interviewLinks = [
  ["Dashboard", "/medicforest/interview/dashboard"],
  ["Pricing", "/medicforest/pricing"],
  ["Course", "/medicforest/interview/plan"],
  ["AI Interviews", "/medicforest/interview/ai-interviews"],
  ["Question Bank", "/medicforest/interview/question-bank"],
  ["Guides", "/medicforest/interview/guides"],
  ["1-1 Tutoring", "/medicforest/interview/tutoring"],
  ["Groups", "/medicforest/interview/groups"],
  ["Leaderboard", "/medicforest/interview/leaderboard"],
  ["Progress", "/medicforest/interview/progress"],
  ["Reports", "/medicforest/interview/reports"],
] as const;

const landingLinks = [
  ["About", "/about"],
  ["Pricing", "/pricing"],
  ["UCAT", "/ucat"],
  ["Med Interviews", "/interviews"],
  ["1-1 Tutoring", "/tutoring"],
  ["Resources", "/resources"],
  ["Feedback & Support", "/feedback"],
  ["Manage Account", "/account"],
] as const;

export function InterviewMobileNav({
  activeLabel = "",
  mode = "interview",
}: {
  activeLabel?: string;
  mode?: "interview" | "landing";
}) {
  const pathname = useVisiblePathname();
  const dental = useInterviewPlatform() === "dentistry";
  const links = mode === "landing" ? landingLinks : dental ? interviewLinks.filter(([label]) => !["Groups", "Leaderboard", "1-1 Tutoring"].includes(label)).map(([label, href]) => [label === "Course" ? "Plan" : label, href] as const) : interviewLinks;
  const currentActive =
    activeLabel || (mode === "landing" ? getLandingActiveLabel(pathname) : "");

  if (mode === "landing" && /^\/(?:medicforest\/)?ucat(?:\/|$)/.test(pathname)) return <UcatLandingMobileNav activeLabel={activeLabel} mode={mode} />;

  return (
    <>
      {mode === "interview" && <InterviewDeviceBanner />}
      <nav
        aria-label={
          mode === "landing" ? "MedicForest navigation" : "Med Interview navigation"
        }
        className={styles.navigation}
      >
        <Link href="/medicforest" className={styles.brand} aria-label="MedicForest home">
          <MedicForestLogo warm width={144} height={34} />
        </Link>
        <details key={pathname} className={styles.menu}>
          <summary className={styles.toggle}>
            <Menu size={20} aria-hidden="true" />
            <span>Menu</span>
          </summary>
          <div className={styles.links}>
            {mode === "interview" && dental && <a href={pathname.startsWith("/medicforest/") ? "/medicforest/interview/dashboard" : "/interviews/dashboard"} className={styles.link}>Medicine Interviews</a>}
            {mode === "interview" && <Link href={pathname.startsWith("/medicforest/") ? "/medicforest/dentistry/interviews/dashboard" : "/dentistry/interviews/dashboard"} className={styles.link}>Dent Interviews</Link>}
            {links.map(([label, href]) => (
              <Link
                key={href}
                href={mode === "landing" ? medicForestPublicHref(pathname, href) : href}
                aria-current={currentActive === label ? "page" : undefined}
                onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
                className={`${styles.link} ${
                  currentActive === label
                    ? "bg-[#f6ded7] text-[#a94739]"
                    : label === "Course" ? "text-[#9a6b16] hover:bg-[#f6eee0]" : "text-[#24445a] hover:bg-[#f6eee9]"
                }`}
              >
                {mode === "interview" && !dental && (label === "Course" || label === "Question Bank") ? `${label} (WIP)` : label}
              </Link>
            ))}
          </div>
        </details>
      </nav>
    </>
  );
}
