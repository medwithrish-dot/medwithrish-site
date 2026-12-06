"use client";

import Link from "@/app/medicforest/_components/MedicForestLink";
import { useVisiblePathname } from "@/app/medicforest/_components/useVisiblePathname";
import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  BadgePoundSterling,
  BarChart3,
  BookOpen,
  ClipboardList,
  Home,
  Mic,
  MessageSquare,
  Star,
  Stethoscope,
  Trophy,
  UserRound,
  UserRoundCheck,
  Users,
  Brain,
} from "lucide-react";
import { InterviewSidebar as UcatLandingSidebar } from "./UcatLandingSidebar";
import { useInterviewPlatform } from "../_lib/platform-context";
import { InterviewAreaSwitcher } from "../InterviewAreaSwitcher";
import { medicForestPublicHref } from "@/utils/medicforest/public-navigation";

type SidebarMode = "interview" | "landing";

const interviewPrimaryItems = [
  {
    label: "Dashboard",
    icon: Home,
    href: "/medicforest/interview/dashboard",
  },
  {
    label: "Pricing",
    icon: BadgePoundSterling,
    href: "/medicforest/pricing",
  },
] as const;

const landingPrimaryItems = [
  { label: "About", icon: Home, href: "/about" },
  { label: "Pricing", icon: BadgePoundSterling, href: "/pricing" },
] as const;

const interviewSections = [
  {
    label: "Practice",
    items: [
      { label: "Course", icon: BookOpen, href: "/medicforest/interview/plan" },
      {
        label: "AI Interviews",
        icon: Mic,
        href: "/medicforest/interview/ai-interviews",
      },
      {
        label: "Question Bank",
        icon: ClipboardList,
        href: "/medicforest/interview/question-bank",
      },
      {
        label: "Guides",
        icon: BookOpen,
        href: "/medicforest/interview/guides",
      },
      {
        label: "1-1 Tutoring",
        icon: UserRoundCheck,
        href: "/medicforest/interview/tutoring",
      },
    ],
  },
  {
    label: "Community",
    items: [
      {
        label: "Groups",
        icon: Users,
        href: "/medicforest/interview/groups",
      },
      {
        label: "Leaderboard",
        icon: Trophy,
        href: "/medicforest/interview/leaderboard",
      },
    ],
  },
  {
    label: "Your practice",
    items: [
      { label: "Progress", icon: BarChart3, href: "/medicforest/interview/progress" },
      { label: "Reports", icon: BookOpen, href: "/medicforest/interview/reports" },
    ],
  },
] as const;

const landingSections = [
  {
    label: "Preparation",
    items: [
      { label: "UCAT", icon: Brain, href: "/ucat" },
      {
        label: "Med Interviews",
        icon: Stethoscope,
        href: "/interviews",
      },
      {
        label: "1-1 Tutoring",
        icon: UserRoundCheck,
        href: "/tutoring",
      },
      { label: "Resources", icon: BookOpen, href: "/resources" },
    ],
  },
  {
    label: "Support",
    items: [
      { label: "Feedback & Support", icon: MessageSquare, href: "/feedback" },
      { label: "Manage Account", icon: UserRound, href: "/account" },
    ],
  },
] as const;

export function getLandingActiveLabel(pathname: string) {
  const path = pathname.replace(/^\/medicforest/, "") || "/";

  if (path === "/about") return "About";
  if (path === "/pricing") return "Pricing";
  if (path.startsWith("/personal-statement")) return "Personal Statement";
  if (path === "/dentistry" || path.startsWith("/dentistry/")) return "Dent Interviews";
  if (path === "/" || path.startsWith("/interviews")) return "Med Interviews";
  if (path.startsWith("/tutoring")) return "1-1 Tutoring";
  if (path.startsWith("/resources")) return "Resources";
  if (path.startsWith("/feedback")) return "Feedback & Support";
  if (path.startsWith("/account")) return "Manage Account";
  if (path.startsWith("/contact")) return "Manage Account";
  if (path.startsWith("/ucat")) return "UCAT";

  return "";
}

function SidebarLink({
  icon: Icon,
  label,
  href,
  active = false,
}: {
  icon: LucideIcon;
  label: string;
  href: string;
  active?: boolean;
}) {
  return (
    <Link
      prefetch={false}
      data-interview-sidebar-link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-11 w-full items-center gap-3 rounded-lg px-3 text-[13px] font-semibold transition-colors ${
        active
          ? "bg-[#f6ded7] text-[#b94f40] shadow-[inset_3px_0_0_#c95f4e]"
          : label === "Course" || label === "Course (WIP)" ? "text-[#9a6b16] hover:bg-[#f6eee0]" : "text-[#24445a] hover:bg-[#f6eee9]"
      }`}
    >
      <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
      <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
        <span className="truncate">{label}</span>
        {label === "Med Interviews" && <Star className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />}
      </span>
    </Link>
  );
}

function LegalLinks({ className = "mt-5" }: { className?: string }) {
  return (
    <div data-interview-sidebar-legal className={`${className} rounded-xl bg-[#efe9e1] p-3`}>
      <p className="text-[11px] font-bold uppercase tracking-wide text-[#738189]">
        Legal
      </p>
      <div className="mt-2.5 space-y-1.5 text-[11px] font-bold">
        <Link
          href="/terms-and-conditions"
          className="block text-[#355164] hover:text-[#bc5747]"
        >
          Terms and Conditions
        </Link>
        <Link
          href="/privacy-policy"
          className="block text-[#355164] hover:text-[#bc5747]"
        >
          Privacy Policy
        </Link>
        <Link
          href="/medicforest-disclaimer"
          className="block text-[#355164] hover:text-[#bc5747]"
        >
          AI/Data Disclaimer
        </Link>
      </div>
    </div>
  );
}

export function InterviewSidebar({
  activeLabel,
  showPremiumCard,
  mode = "interview",
}: {
  activeLabel: string;
  showPremiumCard: boolean;
  mode?: SidebarMode;
}) {
  const pathname = useVisiblePathname();
  const primaryItems =
    mode === "landing" ? landingPrimaryItems : interviewPrimaryItems;
  const dental = useInterviewPlatform() === "dentistry";
  const sections = mode === "landing" ? landingSections : dental ? interviewSections.map(section => ({ ...section, items: section.items.filter(item => !["Groups", "Leaderboard", "1-1 Tutoring"].includes(item.label)).map(item => item.label === "Course" ? { ...item, label: "Plan" } : item) })).filter(section => section.items.length) : interviewSections;
  const resolvedActiveLabel =
    mode === "landing" ? activeLabel || getLandingActiveLabel(pathname) : activeLabel;

  if (mode === "landing" && /^\/(?:medicforest\/)?ucat(?:\/|$)/.test(pathname)) return <UcatLandingSidebar activeLabel={activeLabel} showPremiumCard={showPremiumCard} mode={mode} />;

  return (
    <aside className="hidden border-r border-[#eadfd8] bg-white px-3 py-5 text-[#17374c] lg:block lg:min-h-[100dvh] lg:self-stretch">
      <InterviewAreaSwitcher
        area={mode === "landing" ? "admissions" : "interviews"}
        light
      />

      <nav className="mt-7 space-y-1">
        {primaryItems.map((item) => (
          <SidebarLink
            key={item.label}
            icon={item.icon}
            label={item.label}
            href={mode === "landing" ? medicForestPublicHref(pathname, item.href) : item.href}
            active={resolvedActiveLabel === item.label}
          />
        ))}
      </nav>

      <div data-interview-sidebar-sections className="mt-7 space-y-7">
        {sections.map((section) => (
          <div key={section.label}>
            <p data-interview-sidebar-heading className="px-3 text-xs font-bold uppercase tracking-wide text-[#738189]">
              {section.label}
            </p>
            <div className="mt-2.5 space-y-1.5">
              {section.items.map((item) => (
                <SidebarLink
                  key={item.label}
                  icon={item.icon}
                  label={!dental && ["Course", "Question Bank"].includes(item.label) ? `${item.label} (WIP)` : item.label}
                  href={mode === "landing" ? medicForestPublicHref(pathname, item.href) : item.href}
                  active={resolvedActiveLabel === item.label}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {showPremiumCard && (
        <div data-interview-sidebar-upgrade className="mt-7 rounded-xl bg-[#efe9e1] p-3.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#17374c] text-[#f7d7cc]">
            <BadgeCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-xs font-bold text-[#17374c]">
            {mode === "landing"
              ? "Ready to see what costs you marks?"
              : "Upgrade to Premium"}
          </h2>
          <p className="mt-2 text-xs font-medium leading-5 text-[#526879]">
            {mode === "landing"
              ? "Try our AI feedback to find your weak spots."
              : dental ? "Unlock dentistry AI stations, saved feedback and focused practice." : "Unlock more Med interview stations, deeper analytics and guided practice."}
          </p>
          <Link
            href={mode === "landing" ? medicForestPublicHref(pathname, resolvedActiveLabel === "Dent Interviews" ? "/dentistry/interviews/question-bank" : "/interviews") : "/medicforest/pricing"}
            className="mt-4 flex h-9 w-full items-center justify-center rounded-lg bg-[#c95f4e] text-xs font-bold text-[#17374c] transition-colors hover:bg-[#a7493d]"
          >
            {mode === "landing" ? "Start free" : "Upgrade to Premium"}
          </Link>
        </div>
      )}

      <LegalLinks className={showPremiumCard ? "mt-5" : "mt-7"} />
    </aside>
  );
}
