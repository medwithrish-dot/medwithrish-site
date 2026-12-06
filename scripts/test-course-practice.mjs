import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
function load(file, cache = new Map()) {
  const filename = resolve(root, file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} }; cache.set(filename, mod);
  const code = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", code)(name => {
    if (name === "server-only") return {};
    if (name.startsWith("@/")) return load(`${name.slice(2)}.ts`, cache);
    if (name.startsWith(".")) return load(resolve(dirname(filename), `${name}.ts`), cache);
    return require(name);
  }, mod, mod.exports);
  return mod.exports;
}
test("course practice uses current questions and preserved data questions", () => {
  const cache = new Map();
  const { BATCH_06_QUESTIONS } = load("app/medicforest/interview/_data/medicine-bank-batch-06.ts", cache);
  const { MEDICINE_QUESTIONS } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  const { getQuestionMarkScheme } = load("app/medicforest/interview/_lib/question-review.ts", cache);
  for (const index of [0, 1, 3, 4, 6, 7, 9, 10, 12, 13, 15, 16]) {
    const question = BATCH_06_QUESTIONS[index];
    assert.ok(MEDICINE_QUESTIONS.some(q => q.id === question.id));
    assert.equal(getQuestionMarkScheme(question).length, 5);
  }
});
test("the bank restores the original data questions while replacing the other stations", () => {
  const cache = new Map();
  const { MEDICINE_QUESTIONS: questions, MEDICINE_BANK_CATEGORIES: categories, DATA_SUBCATEGORY_NAMES } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  const { INTERVIEW_QUESTIONS: old } = load("app/medicforest/interview/_data/interviewQuestionBank.ts", cache);
  const { getQuestionMarkScheme, findReviewQuestion } = load("app/medicforest/interview/_lib/question-review.ts", cache);
  const { questionsForPlatform } = load("utils/interviews/catalogue.ts", cache);
  const { selectStationQuestions, questionIdForText } = load("utils/interviews/station-question-selection.ts", cache);
  const { getInterviewQuestionAudioSrc } = load("app/medicforest/interview/_lib/interview-question-audio.ts", cache);
  assert.equal(categories.length, 7);
  assert.equal(questions.length, 200);
  assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
  const normalise = text => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  assert.equal(new Set(questions.map(q => normalise(q.text))).size, questions.length, "Current prompts must not be exact duplicates");
  assert.ok(questions.some(q => /^why do you want to become a doctor\?$/i.test(q.text)), "The core motivation question must remain available");
  const originalData = old.filter(q => q.category === "Data, Research & Critical Thinking" || q.subcategory === "Data Stations");
  assert.equal(originalData.length, 53);
  for (const question of old) {
    const visible = questionsForPlatform("medicine").find(current => current.id === question.id);
    if (originalData.some(q => q.id === question.id)) {
      assert.equal(visible?.text, question.text);
      assert.equal(visible?.subcategory, DATA_SUBCATEGORY_NAMES[question.subcategory]);
    } else assert.equal(visible, undefined);
  }
  for (const id of ["iq-18-009-data-interpretation", "iq-11-007-critical-appraisal"]) assert.ok(questions.some(q => q.id === id));
  for (const category of categories) for (const subcategory of category.subcategories) {
    assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory), `${category.title}: ${subcategory}`);
  }
  for (const question of questions) {
    assert.equal(questionIdForText(question.text), question.id);
    assert.equal(findReviewQuestion(question.id, question.text)?.id, question.id);
    assert.ok(getQuestionMarkScheme(question).length > 0);
    if (!question.id.startsWith("iq-")) for (const voice of ["female", "male"]) {
      const src = getInterviewQuestionAudioSrc(question.id, question.text, voice);
      assert.equal(src, `/audio/${voice}/${question.id}.mp3`);
      assert.ok(existsSync(resolve(root, `public${src}`)) && statSync(resolve(root, `public${src}`)).size > 1000, src);
      assert.equal(getInterviewQuestionAudioSrc(question.id, `${question.text} changed`, voice), undefined);
    }
  }
  assert.equal(findReviewQuestion(old[0].id, old[0].text)?.id, old[0].id);
  for (const slug of ["why-medicine", "work-experience", "ethics-confidentiality", "teamwork-group-discussion"]) {
    const selected = selectStationQuestions(slug, 450, "test-seed");
    assert.equal(selected.length, 3, slug);
    assert.ok(selected.every(q => questions.some(current => current.id === q.id)), slug);
  }
});
test("replacement prompts do not duplicate retired bank wording exactly", () => {
  const cache = new Map();
  const { MEDICINE_QUESTIONS } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  const { INTERVIEW_QUESTIONS } = load("app/medicforest/interview/_data/interviewQuestionBank.ts", cache);
  const normalise = text => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const retired = new Set(INTERVIEW_QUESTIONS.map(q => normalise(q.text)));
  for (const question of MEDICINE_QUESTIONS.filter(q => q.category !== "Data interpretation station")) assert.equal(retired.has(normalise(question.text)), false, question.id);
});
test("replacement batch covers each non-data strand with marking schemes and retires the drafts", () => {
  const cache = new Map();
  const { BATCH_06_QUESTIONS: questions, BATCH_06_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-06.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank, RETIRED_MEDICINE_QUESTIONS: retired } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  const { findReviewQuestion, getQuestionMarkScheme } = load("app/medicforest/interview/_lib/question-review.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
  assert.ok(retired.filter(q => q.category !== "Data interpretation station").every(q => !bank.some(current => current.id === q.id) && findReviewQuestion(q.id, q.text)?.id === q.id && getQuestionMarkScheme(q).length > 0));
});
test("batch 07 covers each non-data strand with individual marking schemes", () => {
  const cache = new Map();
  const { BATCH_07_QUESTIONS: questions, BATCH_07_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-07.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => q.category !== "Data interpretation station" && bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
});
test("batch 08 covers each non-data strand with individual marking schemes", () => {
  const cache = new Map();
  const { BATCH_08_QUESTIONS: questions, BATCH_08_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-08.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => q.category !== "Data interpretation station" && bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
});
test("batch 09 covers each non-data strand with individual marking schemes", () => {
  const cache = new Map();
  const { BATCH_09_QUESTIONS: questions, BATCH_09_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-09.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => q.category !== "Data interpretation station" && bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
});
test("batch 10 covers each non-data strand with individual marking schemes", () => {
  const cache = new Map();
  const { BATCH_10_QUESTIONS: questions, BATCH_10_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-10.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => q.category !== "Data interpretation station" && bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
});
test("batch 11 covers each non-data strand with individual marking schemes", () => {
  const cache = new Map();
  const { BATCH_11_QUESTIONS: questions, BATCH_11_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-11.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => q.category !== "Data interpretation station" && bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
});
test("batch 12 covers each non-data strand with individual marking schemes", () => {
  const cache = new Map();
  const { BATCH_12_QUESTIONS: questions, BATCH_12_MARK_SCHEMES: schemes } = load("app/medicforest/interview/_data/medicine-bank-batch-12.ts", cache);
  const { MEDICINE_BANK_CATEGORIES: categories, MEDICINE_QUESTIONS: bank } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  assert.equal(questions.length, 21);
  assert.ok(questions.every(q => q.category !== "Data interpretation station" && bank.some(item => item.id === q.id) && schemes[q.id]?.length === 5));
  for (const category of categories.filter(c => c.title !== "Data interpretation station")) for (const subcategory of category.subcategories) assert.ok(questions.some(q => q.category === category.title && q.subcategory === subcategory));
});
test("restored data questions retain their image, recording and saved progress identity", () => {
  const cache = new Map();
  const { ORIGINAL_DATA_QUESTIONS } = load("app/medicforest/interview/_data/medicine-bank.ts", cache);
  const { getQuestionStimulus } = load("app/medicforest/interview/_data/interview-stimuli.ts", cache);
  const { getInterviewQuestionAudioSrc } = load("app/medicforest/interview/_lib/interview-question-audio.ts", cache);
  const { deriveInterviewQuestionProgress } = load("utils/interviews/question-bank-progress.ts", cache);
  const question = ORIGINAL_DATA_QUESTIONS.find(q => q.id === "iq-18-009-data-interpretation");
  assert.ok(question);
  assert.ok(getQuestionStimulus(question.id)?.src);
  assert.ok(getInterviewQuestionAudioSrc(question.id, question.text, "female"));
  const progress = deriveInterviewQuestionProgress([{ question_id: question.id, status: "completed" }]);
  assert.equal(progress.categories.find(category => category.category === "Data interpretation station")?.completed, 1);
});
