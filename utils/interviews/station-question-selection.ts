import { MEDICINE_QUESTIONS, RETIRED_MEDICINE_QUESTIONS } from "@/app/medicforest/interview/_data/medicine-bank";
import { DENTISTRY_QUESTIONS } from "@/app/medicforest/interview/_data/dentistry-question-bank";
import type { InterviewPlatform } from "./platform";
import { INTERVIEW_QUESTIONS, LEGACY_INTERVIEW_QUESTION_IDS_BY_TEXT, type InterviewQuestion } from "@/app/medicforest/interview/_data/interviewQuestionBank";
import { panelQuestionCount, stationQuestionCount } from "@/app/medicforest/interview/_data/interview-stations";
import { questionEligible, type ApplicantProfile } from "@/utils/interviews/applicant-profile";
import { getQuestionStimulus } from "@/app/medicforest/interview/_data/interview-stimuli";
import { DATA_INTERPRETATION_STATION_QUESTIONS } from "@/app/medicforest/interview/_data/data-interpretation-station";
import { WHY_MEDICINE_PROMPT, WHY_MEDICINE_QUESTION_ID } from "@/app/medicforest/interview/_lib/why-medicine-challenge";

type StationQuestionRule = {
  sourceTopics?: readonly string[];
  categories?: readonly InterviewQuestion["category"][];
  tags?: readonly string[];
  subcategories?: readonly InterviewQuestion["subcategory"][];
};

const rules: Record<string, StationQuestionRule> = {
  "why-medicine": { categories: ["Motivations for medicine"] },
  "work-experience": { categories: ["Work experience station"] },
  "disability-in-medicine": { categories: ["Ethics station"] },
  "equality-diversity-inclusion": { categories: ["Ethics station"] },
  ozempic: { tags: ["ozempic"] },
  "ethics-confidentiality": { categories: ["Ethics station"] },
  "nhs-waiting-lists": { tags: ["nhs-waiting-lists"] },
  "teamwork-group-discussion": { categories: ["Medicine Skills station"] },
  "data-analysis": { categories: ["Data interpretation station"] },
};
const questions: readonly InterviewQuestion[] = MEDICINE_QUESTIONS;
const questionByText = new Map<string, InterviewQuestion>(
  [...INTERVIEW_QUESTIONS, ...questions, ...DATA_INTERPRETATION_STATION_QUESTIONS].map((question) => [question.text, question]),
);

function seedNumber(seed: string) {
  let value = 2166136261;
  for (const character of seed) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

function matchingQuestions(stationSlug: string, platform: InterviewPlatform = "medicine") {
  if (platform === "dentistry") return DENTISTRY_QUESTIONS.filter(q => q.tags.includes(stationSlug));
  const rule = rules[stationSlug];
  if (!rule) return [];
  // Retain the existing specialist AI station pools until replacement prompts
  // for those topics are authored; they are not displayed in the question bank.
  const pool = stationSlug === "ozempic" || stationSlug === "nhs-waiting-lists" ? RETIRED_MEDICINE_QUESTIONS : questions;
  return pool.filter((question) =>
    (rule.sourceTopics?.includes(question.sourceTopic ?? "") ?? false)
    || (rule.subcategories?.includes(question.subcategory) ?? false)
    || (rule.categories?.includes(question.category) ?? false)
    || (rule.tags?.some(tag => question.tags.includes(tag)) ?? false));
}

// Balance broad topic areas, then vary their order, subcategories and questions.
// Choose subcategories before questions so large teamwork/communication pools
// cannot crowd out leadership, feedback, judgement or critical thinking.
const PANEL_TOPIC_AREAS: readonly (readonly InterviewQuestion["subcategory"][])[] = [
  ["Exploring the profession", "Personal motivation", "Informed choice"],
  ["Communication skills", "Teamwork skills", "Learning and resilience", "Observation"],
  ["Choice and consent", "Privacy and disclosure", "Safety and fairness"],
  ["Health and society", "Fair access to treatments"],
  ["Studies and evidence", "Reasoning with evidence", "Evaluating research", "Digital care and innovation"],
];
const PANEL_REFLECTION_TOPICS: readonly InterviewQuestion["subcategory"][] = ["Learning and resilience", "Reflection from experience"];

export function selectPanelQuestions(stationSeconds: number, seed: string, applicant?: ApplicantProfile) {
  const count = panelQuestionCount(stationSeconds);
  const eligible = questions.filter(question => !getQuestionStimulus(question.id)
    && !/\b(?:graph|chart|image|photograph|diagram|table|article|role.?play|provided|shown|above|below)\b/i.test(question.text)
    && questionEligible(question.text, applicant));
  const selected: InterviewQuestion[] = [];
  const usedTopics = new Set<InterviewQuestion["subcategory"]>();
  const pick = (topics: readonly InterviewQuestion["subcategory"][], index: number) => {
    const available = topics.map(topic => ({ topic, pool: eligible.filter(question => question.subcategory === topic && !selected.includes(question)) }))
      .filter(choice => choice.pool.length);
    const fresh = available.filter(choice => !usedTopics.has(choice.topic));
    const choices = fresh.length ? fresh : available;
    if (!choices.length) return;
    const choice = choices[seedNumber(`${seed}:topic:${index}`) % choices.length];
    const question = choice.pool[seedNumber(`${seed}:question:${index}`) % choice.pool.length];
    usedTopics.add(choice.topic);
    selected.push(question);
  };
  for (let index = 0; index < count - 1; index++) {
    const round = Math.floor(index / PANEL_TOPIC_AREAS.length);
    const areas = PANEL_TOPIC_AREAS.map((topics, area) => ({ topics, order: seedNumber(`${seed}:round:${round}:area:${area}`) }))
      .toSorted((a, b) => a.order - b.order);
    pick(areas[index % areas.length].topics, index);
  }
  pick(PANEL_REFLECTION_TOPICS, count - 1);
  const remaining = eligible.filter(question => !selected.includes(question))
    .toSorted((a, b) => seedNumber(`${seed}:fill:${a.id}`) - seedNumber(`${seed}:fill:${b.id}`));
  selected.push(...remaining.slice(0, Math.max(0, count - selected.length)));
  return selected;
}

/**
 * Selects a coherent cluster from the question bank. Questions with a source
 * topic stay within that topic; older questions fall back to their subcategory.
 */
export function selectStationQuestions(stationSlug: string, stationSeconds: number, seed: string, applicant?: ApplicantProfile, platform: InterviewPlatform = "medicine") {
  if (platform === "medicine" && stationSlug === "panel-interview") return selectPanelQuestions(stationSeconds, seed, applicant);
  // A data station is one visual explored in three stages, not three unrelated
  // visual questions sampled from the wider question bank.
  if (platform === "medicine" && stationSlug === "data-analysis") return [...DATA_INTERPRETATION_STATION_QUESTIONS];
  const count = stationQuestionCount(stationSeconds);
  const groups = new Map<string, InterviewQuestion[]>();
  for (const question of matchingQuestions(stationSlug, platform)) {
    if (stationSlug === "data-analysis" && !getQuestionStimulus(question.id)) continue;
    if (!questionEligible(question.text, applicant)) continue;
    const key = stationSlug === "data-analysis" ? "visual-data" : question.sourceTopic || question.subcategory;
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  const eligible = [...groups.values()].filter((group) => group.length >= count);
  const choices = eligible.length ? eligible : [...groups.values()].filter((group) => group.length > 0);
  if (!choices.length) return [];
  const numericSeed = seedNumber(`${stationSlug}:${seed}`);
  const group = choices[numericSeed % choices.length]
    .toSorted((a, b) => a.sourceQuestionNumber - b.sourceQuestionNumber || a.id.localeCompare(b.id));
  const take = Math.min(count, group.length);
  const start = Math.floor(numericSeed / Math.max(1, choices.length)) % group.length;
  const selected = Array.from({ length: take }, (_, index) => group[(start + index) % group.length]);
  // Filtering personal-history questions can shorten a cluster. Fill only from
  // eligible questions in the same station, never restore excluded questions.
  const stationQuestions = [...selected, ...[...groups.values()].flat().filter((question) => !selected.includes(question))];
  if (stationSlug === "work-experience" && stationQuestions.length < count) {
    stationQuestions.push(...questions.filter((question) => question.subcategory === "Reflection from experience" && questionEligible(question.text, applicant)));
  }
  return stationQuestions.slice(0, count);
}

export function questionIdForText(text: string, platform: InterviewPlatform = "medicine") {
  if (platform === "dentistry") return DENTISTRY_QUESTIONS.find(question => question.text === text)?.id ?? null;
  if (text === WHY_MEDICINE_PROMPT) return WHY_MEDICINE_QUESTION_ID;
  return questionByText.get(text)?.id ?? LEGACY_INTERVIEW_QUESTION_IDS_BY_TEXT.get(text) ?? null;
}
