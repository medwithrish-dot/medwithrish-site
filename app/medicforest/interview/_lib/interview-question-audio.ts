import { INTERVIEW_QUESTIONS } from "../_data/interviewQuestionBank";
import { DATA_INTERPRETATION_STATION_QUESTIONS } from "../_data/data-interpretation-station";
import { DENTISTRY_QUESTIONS } from "../_data/dentistry-question-bank";
import { MEDICINE_QUESTIONS, RETIRED_MEDICINE_QUESTIONS } from "../_data/medicine-bank";
import { WHY_MEDICINE_PROMPT } from "./why-medicine-challenge";

export type InterviewerVoice = "female" | "male";

// Original bank recordings retain IDs 1-561. Supplemental prompts and visual
// stations retain IDs 562-657. New bank recordings are appended after them;
// growing the bank must never renumber an existing recording.
const ORIGINAL_RECORDED_BANK_COUNT = 561;
const originalQuestions = INTERVIEW_QUESTIONS.slice(0, ORIGINAL_RECORDED_BANK_COUNT);
const addedQuestions = INTERVIEW_QUESTIONS.slice(ORIGINAL_RECORDED_BANK_COUNT);
const SUPPLEMENTAL_AUDIO_QUESTIONS = [
  "Why do you want to study medicine and become a doctor?",
  "Which experience most challenged or strengthened your motivation, and what did you learn from it?",
  "Why does the role of a doctor suit you, and how have you explored its challenges and other healthcare careers?",
  "Tell me about an experience that helped you understand caring for others. What did you learn?",
  "Describe teamwork or communication you observed. How could you apply that learning?",
  "What surprised you about healthcare, and how has it changed your expectations of medicine?",
  "How should medical schools ensure disabled applicants have a fair opportunity to study medicine?",
  "How would you approach reasonable adjustments while maintaining essential professional competencies and patient safety?",
  "An applicant is judged on assumptions about their disability. How should the admissions team respond?",
  "What do equality, diversity and inclusion mean to you in medicine?",
  "Can you give an example where equitable care requires treating patients differently?",
  "How would you respond if you witnessed a discriminatory remark during a placement?",
  "What opportunities and concerns do medicines such as Ozempic raise for healthcare and society?",
  "How would you discuss evidence, risks, stigma and fair access without assuming a medicine is suitable for everyone?",
  "What information would you check before making claims about indications, availability or long-term outcomes?",
  "A friend asks you about a patient you met on work experience. How would you respond?",
  "What would you do if you believed someone might be at risk of serious harm?",
  "Who would you seek support from, and how would you explain your approach to the patient?",
  "How do long waiting lists affect patients, staff and the wider health service?",
  "How should a service balance clinical urgency with fairness when prioritising patients?",
  "What would you consider when evaluating a proposal to reduce waiting times?",
  "Tell me about a disagreement in a team and how you approached it.",
  "How did you make sure quieter members could contribute?",
  "What would you do differently next time, and why?",
  "Which experience most strengthened or challenged your motivation for medicine, and why?",
  "How would you adapt if a teaching method at this university challenged your usual way of learning?",
  "Tell me about something from your experience that changed your expectations of healthcare.",
  "Tell me about a setback and one change you made afterwards.",
  "How would you explain an unfamiliar process to someone who feels anxious?",
  "Describe a time you helped a team succeed without being its leader.",
  "What would you do if a team member repeatedly interrupted someone else?",
  "What feedback was difficult to hear, and how did you respond?",
  "What can go wrong at the boundary between hospital and community care?",
  "A colleague asks you to conceal a mistake. How would you respond?",
  "How would you respond if an adult refused treatment that the team strongly recommended?",
  "You notice a possible medication error while on placement. What would you do?",
  "How should a medical school respond to assumptions about a disabled applicant's abilities?",
  "What safeguards would you consider when discussing assisted dying?",
  "What are the opportunities and limitations of an opt-out donation system?",
  "Why can pressures in social care affect hospital waiting times?",
  "When might treating every patient in exactly the same way be unfair?",
  "Why might more screening not always lead to better health?",
  "How should a health service decide whether to fund an expensive new treatment?",
  "How can a service reduce waits while protecting patient safety and fairness?",
  "What would make a shift from hospital to community care successful?",
  "What would you need to know before trusting an AI system to support diagnosis?",
  "How should the NHS balance demand, evidence and fair access to weight-management medicines?",
  "What questions would you ask about a headline claiming a new treatment is a breakthrough?",
  "What should a hospital consider before introducing a new professional role?",
  "What can the Bawa-Garba case teach us about patient safety and accountability?",
  "Which lessons from COVID-19 would you prioritise for the next pandemic?",
  "What could a health service do to reduce barriers to mental healthcare?",
  "What ethical questions can arise when a genetic result also matters to a patient's family?",
  "Why does antimicrobial resistance require action beyond individual doctors?",
  "How would you approach a conversation with someone who is unsure about vaccination?",
  "How can public-health policy balance harm reduction with preventing youth vaping?",
  "Why should climate change be part of a discussion about health inequalities?",
  "How would you evaluate a plan to make all appointment booking digital?",
  "A risk falls from 2 in 100 to 1 in 100. Explain the change in two different ways.",
  "What would make you cautious about applying a trial result to every patient?",
  "What information would make you change your mind about a healthcare policy you currently support?",
  "Help a worried peer who thinks a recent setback means they cannot succeed.",
  "How would you help a group reach a decision when time is running out?",
  "How would you prioritise several requests when one may involve immediate harm?",
  "What is one belief you have reconsidered, and what changed your view?",
  "If you could introduce one change to improve your community's health, what would it be?",
  "Why do you want to study medicine?",
  "What experience helped you understand what being a doctor involves?",
  "What challenges do you expect, and how would you manage them?",
  "Tell us about an experience that changed your understanding of healthcare.",
  "What did you learn about teamwork and communication?",
  "How will you apply that learning as a medical student?",
  "How should medical schools support disabled applicants and students while maintaining safe professional standards?",
  "How would you approach reasonable adjustments, fairness and patient safety?",
  "What assumptions should an admissions team avoid?",
  "What do equality, diversity and inclusion mean in healthcare?",
  "Describe how a doctor could respond to discrimination within a team.",
  "How can fair access and individual patient needs be considered together?",
  "What ethical issues arise when discussing Ozempic and other medicines used for weight management?",
  "How would you weigh equitable access, individual circumstances and limited resources?",
  "How would you discuss a public health headline while recognising the limits of your knowledge?",
] as const;

export const INTERVIEWER_AUDIO_PROMPTS = [
  "Done? Say yes or no.",
  "Great. Moving on to the next question.",
  "Thank you. Let's move on.",
  "Okay. Here's your next question.",
  "Thanks for sharing that. Let's continue.",
  "All right. Moving on to the next question.",
  "Thank you for your answer. Here's the next question.",
  "Okay, let's explore something else.",
  "Thanks. We'll move on now.",
  "Thank you. I'd like to explore that a little further.",
  "Let's look at that in a bit more detail.",
  "Thanks. I have a follow-up question for you.",
] as const;

const dataStationAudioStart = ORIGINAL_RECORDED_BANK_COUNT + SUPPLEMENTAL_AUDIO_QUESTIONS.length + INTERVIEWER_AUDIO_PROMPTS.length;
const addedBankAudioStart = dataStationAudioStart + DATA_INTERPRETATION_STATION_QUESTIONS.length;
export const INTERVIEW_AUDIO_QUESTION_COUNT = addedBankAudioStart + addedQuestions.length;

const questionNumberById = new Map<string, number>([
  ...originalQuestions.map((question, index) => [question.id, index + 1] as const),
  ...DATA_INTERPRETATION_STATION_QUESTIONS.map((question, index) => [question.id, dataStationAudioStart + index + 1] as const),
  ...addedQuestions.map((question, index) => [question.id, addedBankAudioStart + index + 1] as const),
]);
const recordedTextById = new Map<string, string>(
  [...originalQuestions, ...DATA_INTERPRETATION_STATION_QUESTIONS, ...addedQuestions].map((question) => [question.id, question.text]),
);
const questionNumberByText = new Map<string, number>([
  ...originalQuestions.map((question, index) => [question.text, index + 1] as const),
  ...SUPPLEMENTAL_AUDIO_QUESTIONS.map((question, index) => [question, ORIGINAL_RECORDED_BANK_COUNT + index + 1] as const),
  ...INTERVIEWER_AUDIO_PROMPTS.map((question, index) => [question, ORIGINAL_RECORDED_BANK_COUNT + SUPPLEMENTAL_AUDIO_QUESTIONS.length + index + 1] as const),
  ...DATA_INTERPRETATION_STATION_QUESTIONS.map((question, index) => [question.text, dataStationAudioStart + index + 1] as const),
  ...addedQuestions.map((question, index) => [question.text, addedBankAudioStart + index + 1] as const),
]);

// Dentistry uses its own stable IDs so adding questions cannot renumber recordings.
const dentistryById = new Map(DENTISTRY_QUESTIONS.map(question => [question.id, question]));
const dentistryByText = new Map(DENTISTRY_QUESTIONS.map(question => [question.text, question]));
const medicineRecordings = [...RETIRED_MEDICINE_QUESTIONS, ...MEDICINE_QUESTIONS].filter(question => question.id.startsWith("mf-med-") || question.id.startsWith("course-medicine-v1-"));
const medicineById = new Map(medicineRecordings.map(question => [question.id, question]));
const medicineByText = new Map(medicineRecordings.map(question => [question.text, question]));

export function getInterviewQuestionAudioSrc(
  questionId: string | null | undefined,
  questionText: string,
  voice: InterviewerVoice,
) {
  const medicineQuestion = questionId ? medicineById.get(questionId) : medicineByText.get(questionText);
  if (medicineQuestion?.text === questionText) return `/audio/${voice}/${medicineQuestion.id}.mp3`;
  if (questionId?.startsWith("course-medicine-v1-") || questionId?.startsWith("mf-med-")) return undefined;
  if (questionText === WHY_MEDICINE_PROMPT) return `/audio/${voice}/why-medicine.mp3`;
  const dentalQuestion = questionId ? dentistryById.get(questionId) : undefined;
  if (dentalQuestion?.text === questionText) return `/audio/${voice}/${dentalQuestion.id}.mp3`;
  // Older saved attempts keep their original wording. Do not read a rewritten
  // recording over a different question; browser speech can read the exact text.
  const questionNumber = (questionId && recordedTextById.get(questionId) === questionText ? questionNumberById.get(questionId) : undefined)
    ?? questionNumberByText.get(questionText);
  if (questionNumber) return `/audio/${voice}/q${String(questionNumber).padStart(3, "0")}.mp3`;
  const dentalByText = dentistryByText.get(questionText);
  return dentalByText ? `/audio/${voice}/${dentalByText.id}.mp3` : undefined;
}
