import type { Metadata } from "next";
import { productPageMetadata } from "@/utils/medicforest/metadata";
import { InterviewLandingPage } from "../interview/_components/InterviewLandingPage";

export const metadata: Metadata = productPageMetadata({
  title: "Free Medicine Interview Questions & AI Practice | MedicForest",
  description: "Prepare for medical school interviews with free questions and markschemes, MMI and ethics guides, AI interview practice and personalised preparation tools.",
  path: "/",
});

export default function InterviewsPage() {
  return <InterviewLandingPage />;
}
