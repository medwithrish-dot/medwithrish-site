import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { freeChallengeDestination } from "@/utils/interviews/challenge-access";
import { InterviewQuestionBankDashboard, AIInterviewRunner, InterviewGroups, InterviewLeaderboard, InterviewGuides } from "../_components/InterviewSectionClients";
import { getMedicForestEntitlements } from "@/utils/medicforest/premium-access";
import { AIInterviewLanding } from "../_components/AIInterviewLanding";
import { InterviewShell } from "../_components/InterviewShell";
import { InterviewPreparationViews } from "../_components/InterviewPreparationViews";
import { isAcademicInterview } from "../_data/university-stations";
import { productPageMetadata } from "@/utils/medicforest/metadata";

const pages: Record<string, { title: string; subtitle: string; activeLabel: string }> = {
  "ai-interviews": { title: "Start AI Med Interview Practice", subtitle: "Choose the free station, a university preset, or a focused Med interview topic.", activeLabel: "AI Interviews" },
  "question-bank": { title: "Question Bank", subtitle: "Explore Med interview questions and practise your answers.", activeLabel: "Question Bank" },
  groups: { title: "Better practice, together.", subtitle: "Bring your friends into a study group and build your confidence as a team.", activeLabel: "Groups" },
  leaderboard: { title: "The free AI Med interview challenge", subtitle: "Try the Why Medicine? station and beat Medwithrish’s score of 96%.", activeLabel: "Leaderboard" },
  guides: { title: "Medicine interview guides: MMI, ethics & NHS hot topics", subtitle: "Search explanations, station techniques and hot topics. Start with a featured guide or explore a subject.", activeLabel: "Guides" },
  progress: { title: "See how far you have come.", subtitle: "Your saved Med interview feedback, brought together. Practice scores are capped at 99%.", activeLabel: "Progress" },
  plan: { title: "One station at a time.", subtitle: "Master seven core stations with guides and practice questions, then move on to mock interviews.", activeLabel: "Course" },
  notifications: { title: "Your Med interview updates.", subtitle: "Pick up a station or explore your latest feedback.", activeLabel: "Dashboard" },
};
type Search = Record<string, string | string[] | undefined>;
const single = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const config = Object.hasOwn(pages, section) ? pages[section] : undefined;
  if (!config) notFound();
  const searchDetails: Record<string, { title: string; description: string }> = {
    guides: { title: "Medicine Interview Guides: MMI, Ethics & NHS Topics | MedicForest", description: "Free medicine interview guides covering motivation, MMI techniques, medical ethics and NHS hot topics. Explore practical approaches, examples and official sources." },
    "question-bank": { title: "Free Medicine Interview Questions & Markschemes | MedicForest", description: "Practise medicine interview questions with free markschemes. Explore motivation, ethics, communication and NHS topics for MMI and panel preparation." },
    leaderboard: { title: "Free Why Medicine Interview Challenge | MedicForest", description: "Explore the free Why Medicine interview challenge and public leaderboard. Practise reflecting on your motivation for becoming a doctor." },
  };
  return productPageMetadata({
    ...(searchDetails[section] ?? { title: `${config.activeLabel} | MedicForest`, description: config.subtitle }),
    path: `/interviews/${section}`,
    noIndex: !Object.hasOwn(searchDetails, section),
  });
}
export default async function Page({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<Search> }) {
  const { section } = await params;
  const config = Object.hasOwn(pages, section) ? pages[section] : undefined;
  if (!config) notFound();
  const search = await searchParams;
  const challengeDestination = section === "leaderboard" || (section === "ai-interviews" && single(search.station) === "why-medicine" && !single(search.attempt))
    ? await freeChallengeDestination() : null;
  if (section === "ai-interviews" && challengeDestination) redirect(challengeDestination);
  if (section === "ai-interviews" && isAcademicInterview(single(search.university)) && !single(search.attempt)) {
    return <InterviewShell {...config}><p className="mb-5 text-sm text-[#526b72]">Oxford and Cambridge academic interviews will have a separate Med interview format.</p><AIInterviewLanding /></InterviewShell>;
  }
  if (section === "question-bank") {
    const { isPremium } = await getMedicForestEntitlements();
    const subcategory = single(search.subcategory);
    return <InterviewQuestionBankDashboard showPremiumCard={!isPremium} initialCategoryTitle={single(search.category)} initialSubcategoryIndex={subcategory === undefined ? undefined : Number(subcategory)} initialQuestionId={single(search.question)} />;
  }
  return <InterviewShell {...config} heroHeader={section === "ai-interviews"}>
    {section === "ai-interviews" ? (single(search.attempt) || single(search.university) || single(search.station) || single(search.setup)
      ? <AIInterviewRunner initialUniversitySlug={single(search.university)} initialStationSlug={single(search.station)} initialMockCircuit={single(search.setup) === "mock"} />
      : <AIInterviewLanding />)
      : section === "groups" ? <InterviewGroups />
      : section === "leaderboard" ? <InterviewLeaderboard challengeDestination={challengeDestination} />
      : section === "guides" ? <InterviewGuides />
      : <InterviewPreparationViews view={section as "progress" | "plan" | "notifications"} />}
  </InterviewShell>;
}
