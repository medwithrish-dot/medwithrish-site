import { isIOSSpeechBrowser } from "../app/medicforest/interview/_lib/speech-platform.ts";
import assert from "node:assert/strict";
import { parseDoneReply, parsePreviousAnswerInterrupt, ANSWER_SILENCE_MS, DONE_PROMPT, questionTransition } from "../app/medicforest/interview/_lib/station-flow.ts";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { INTERVIEW_QUESTIONS } from "../app/medicforest/interview/_data/interviewQuestionBank.ts";
import { stationQuestionCount } from "../app/medicforest/interview/_data/interview-stations.ts";
import { medicForestPublicHref } from "../utils/medicforest/public-navigation.ts";
import { WHY_MEDICINE_PROMPT, WHY_MEDICINE_SECONDS, WHY_MEDICINE_QUESTION_ID } from "../app/medicforest/interview/_lib/why-medicine-challenge.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");

test("challenge landing offers answer review after submission, grading, failure or a scored retry", async () => {
  const source = readFileSync(resolve(root, "app/medicforest/interview/_components/AIInterviewLanding.tsx"), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  for (const [status, mode, stationSeconds, review] of [
    ["submitted", "free", 180, true], ["grading", "free", 180, true],
    ["failed", "free", 180, true], ["completed", "station", 180, true],
    ["in_progress", "free", 180, false], ["completed", "station", 480, false],
  ]) {
    const compiled = { exports: {} };
    const jsx = (type, props) => ({ type, props });
    new Function("require", "module", "exports", output)(name => {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name.endsWith("premium-access")) return { getMedicForestEntitlements: async () => ({ isPremium: false }) };
      if (name.endsWith("history")) return { interviewHistory: async () => ({ attempts: [{ id: "saved-answer", status, mode, stationSeconds, stationSlug: "why-medicine", completedAt: status === "in_progress" ? null : "2026-10-12", answerSubmittedAt: "2026-10-12" }] }) };
      if (name.endsWith("why-medicine-challenge")) return { WHY_MEDICINE_SECONDS };
      if (name.endsWith(".module.css")) return { default: {} };
      return {};
    }, compiled, compiled.exports);
    const tree = await compiled.exports.AIInterviewLanding();
    const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === "object" ? [node, ...nodes(node.props?.children)] : [];
    assert.equal(nodes(tree).some(node => node.props?.href === "/medicforest/interview/reports/saved-answer"), review, `${status}/${mode}/${stationSeconds}`);
  }
});
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const circuitId = "12345678-1234-4234-8234-123456789012";

// Run the real route and catalogue, substituting only account/database services.
// No credentials, writes to a real account, or AI provider are needed.
function sessionRoute({ premium = true, previous = null, applicant = null, conflict = false } = {}) {
  const reservations = [];
  const filters = [];
  const mutations = [];
  const questionProgress = [];
  let activeLookup = false;
  class InterviewError extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
  }
  const query = {
    select() { activeLookup = false; return this; },
    in() { activeLookup = true; return this; },
    order() { return this; },
    limit() { return this; },
    eq(key, value) { filters.push([key, value]); return this; },
    update(value) { mutations.push(value); return this; },
    async maybeSingle() { return { data: (conflict && mutations.length) || (activeLookup && previous?.status !== "in_progress") ? null : previous, error: null }; },
  };
  const server = {
    InterviewError,
    interviewContext: async () => ({ user: { id: "test-user" }, isPremium: premium, admin: {
      from: table => table === "interview_question_progress" ? { upsert: async rows => { questionProgress.push(...rows); return { error: null }; } } : table === "interview_preparation_profiles" ? { ...query, async maybeSingle() { return { data: { applicant }, error: null }; } } : query,
      rpc: async (name, args) => { reservations.push({ name, ...args }); return { data: args.p_payload, error: null }; },
    } }),
    readInterviewBody: async request => request.json(),
    interviewJson: data => Response.json(data),
    interviewFailure: error => Response.json({ error: error.message }, { status: error.status || 503 }),
    databaseError: error => { throw error; },
    toInterviewAttempt: data => data,
    validId: value => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value),
  };
  const modules = new Map();
  function load(filename) {
    if (!filename.endsWith(".ts")) filename += ".ts";
    if (modules.has(filename)) return modules.get(filename).exports;
    const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    const compiled = { exports: {} }; modules.set(filename, compiled);
    const localRequire = specifier => {
      if (specifier === "server-only") return {};
      if (specifier === "@/utils/interviews/server") return server;
      if (specifier.startsWith("@/")) return load(resolve(root, specifier.slice(2)));
      if (specifier.startsWith(".")) return load(resolve(dirname(filename), specifier));
      return require(specifier);
    };
    new Function("require", "module", "exports", output)(localRequire, compiled, compiled.exports);
    return compiled.exports;
  }
  const route = load(resolve(root, "app/api/interviews/session/route.ts"));
  return {
    reservations, filters, mutations, questionProgress, bank: load(resolve(root, "app/medicforest/interview/_data/medicine-bank.ts")).MEDICINE_QUESTIONS,
    get: (search = "?station=why-medicine") => route.GET(new Request(`http://localhost/api/interviews/session${search}`)),
    post: body => route.POST(new Request("http://localhost/api/interviews/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })),
    patch: body => route.PATCH(new Request("http://localhost/api/interviews/session", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })),
  };
}

test("fresh session URLs recover a free user's saved trial while Premium can restart", async () => {
  for (const status of ["completed", "failed", "grading", "in_progress"]) {
    const previous = { id: "saved-answer", circuit_id: circuitId, status, mode: "free" };
    const free = sessionRoute({ premium: false, previous });
    assert.equal((await (await free.get()).json()).attempt.id, "saved-answer", status);
    assert.equal(free.reservations.length, 0);
    if (status !== "in_progress" && status !== "grading") assert.equal((await (await free.get("")).json()).attempt, null, "Other setup previews remain available");
    const premium = sessionRoute({ premium: true, previous });
    assert.equal((await (await premium.get()).json()).attempt?.id ?? null, status === "in_progress" ? "saved-answer" : null);
  }
});

test("save and exit preserves answers, question position and the original timer allowance", async () => {
  const previous = { id: circuitId, status: "in_progress", started_at: new Date(Date.now() - 60_000).toISOString(), preparation_seconds: 0, station_seconds: 480,
    questions: ["First question?", "Second question?"], answers: [], metrics: { totalPausedMs: 1234 }, };
  const api = sessionRoute({ previous });
  assert.equal((await api.patch({ attemptId: circuitId, action: "pause", questionIndex: 1, answers: [{ question: "Second question?", answer: "My saved answer" }], metrics: { pausedAt: 1, stationSeconds: 9000, wordCount: 3 } })).status, 200);
  const saved = api.mutations[0];
  assert.ok(Math.abs(saved.metrics.pausedAt - Date.now()) < 1000);
  assert.equal(saved.metrics.resumeQuestionIndex, 1);
  assert.equal(saved.metrics.totalPausedMs, 1234);
  assert.equal(saved.metrics.originalStartedAt, Date.parse(previous.started_at));
  assert.equal(saved.answers[1].answer, "My saved answer");
  assert.equal(saved.started_at, undefined);
  assert.equal(saved.station_seconds, undefined);
  assert.equal(saved.status, undefined);
  assert.ok(api.filters.some(([key, value]) => key === "metrics" && value === JSON.stringify(previous.metrics)));
});

test("resuming after days preserves remaining time and duplicate resumes do not reset it", async () => {
  const start = Date.now() - 3 * 86_400_000;
  const previous = { id: circuitId, status: "in_progress", started_at: new Date(start).toISOString(), preparation_seconds: 0, station_seconds: 480,
    questions: ["First question?"], answers: [], metrics: { pausedAt: start + 60_000, totalPausedMs: 1200 } };
  const api = sessionRoute({ previous });
  assert.equal((await api.patch({ attemptId: circuitId, action: "resume", answers: [] })).status, 200);
  const resumed = api.mutations[0];
  assert.ok(Math.abs(Date.parse(resumed.started_at) - (Date.now() - 60_000)) < 1000);
  assert.equal(resumed.metrics.pausedAt, 0);
  assert.ok(resumed.metrics.totalPausedMs > 2 * 86_400_000);
  assert.equal(resumed.answers, undefined);
  const active = sessionRoute({ previous: { ...previous, metrics: resumed.metrics } });
  assert.equal((await active.patch({ attemptId: circuitId, action: "resume", answers: [] })).status, 200);
  assert.equal(active.mutations.length, 0);
});

test("paused interviews reject stale edits, submission and conflicting resume updates", async () => {
  const previous = { id: circuitId, status: "in_progress", started_at: new Date().toISOString(), preparation_seconds: 0, station_seconds: 480,
    questions: ["First question?"], answers: [], metrics: { pausedAt: Date.now() } };
  const api = sessionRoute({ previous });
  for (const finish of [false, true]) assert.equal((await api.patch({ attemptId: circuitId, answers: [], finish })).status, 409);
  assert.equal(api.mutations.length, 0);
  assert.equal((await api.patch({ attemptId: circuitId, action: "pause", answers: [] })).status, 200);
  assert.equal(api.mutations.length, 0);
  const race = sessionRoute({ previous, conflict: true });
  assert.equal((await race.patch({ attemptId: circuitId, action: "resume", answers: [] })).status, 409);
  const expired = sessionRoute({ previous: { ...previous, started_at: new Date(Date.now() - 600_000).toISOString(), metrics: {} } });
  assert.equal((await expired.patch({ attemptId: circuitId, action: "pause", questionIndex: 0, answers: [] })).status, 409);
  assert.equal(expired.mutations.length, 0);
});

test("a custom circuit reserves the chosen first topic and count", async () => {
  const api = sessionRoute();
  const response = await api.post({ mode: "reference", stationCount: 3, stationSlug: "work-experience" });
  assert.equal(response.status, 200);
  const payload = api.reservations[0].p_payload;
  assert.equal(payload.station_count, 3);
  assert.equal(payload.station_slug, "work-experience");
  assert.equal(payload.questions.length, 3);
  assert.ok(payload.questions.every((text) => api.bank.some((question) => question.text === text && question.category === "Work experience station")));
  assert.equal(payload.break_seconds, 120);
});

test("station timing and lobby labels do not preview the hidden topic", () => {
  assert.equal(stationQuestionCount(480), 3);
  assert.equal(stationQuestionCount(300), 2);
  const lobby = readFileSync(resolve(root, "app/medicforest/interview/_components/AIInterviewSetup.tsx"), "utf8");
  assert.doesNotMatch(lobby, /Free AI challenge/);
  assert.match(lobby, /Custom MMI circuit/);
  assert.match(lobby, /station\.lobbyTitle/);
  assert.doesNotMatch(lobby, /<strong>\{station\.title\}<\/strong>/);
});

test("university customisation preserves that university's practice timings", async () => {
  const api = sessionRoute();
  const response = await api.post({ mode: "university", universitySlug: "aberdeen", stationCount: 2, stationSlug: "data-analysis" });
  assert.equal(response.status, 200);
  const payload = api.reservations[0].p_payload;
  assert.equal(payload.station_slug, "data-analysis");
  assert.equal(payload.station_count, 2);
  assert.equal(payload.station_seconds, 300);
  assert.equal(payload.university_slug, "aberdeen");
});

test("presets use supported university topics and preserve custom/free defaults", async () => {
  for (const [body, count] of [[{ mode: "reference" }, 5], [{ mode: "university", universitySlug: "manchester" }, 5], [{ mode: "free" }, 1]]) {
    const api = sessionRoute();
    assert.equal((await api.post(body)).status, 200);
    assert.equal(api.reservations[0].p_payload.station_count, count);
    assert.equal(api.reservations[0].p_payload.station_slug, "why-medicine");
  }
});

test("the Why medicine challenge reserves exactly one fixed prompt and three minutes", async () => {
  const api = sessionRoute({ premium: false });
  assert.equal((await api.post({ mode: "free", stationSlug: "data-analysis", stationSeconds: 900, preparationSeconds: 60 })).status, 200);
  const payload = api.reservations[0].p_payload;
  assert.equal(payload.station_slug, "why-medicine");
  assert.equal(payload.title, "Background to medicine");
  assert.equal(payload.station_count, 1);
  assert.equal(payload.station_seconds, 180);
  assert.equal(payload.preparation_seconds, 0);
  assert.equal(payload.break_seconds, 0);
  assert.deepEqual(payload.questions, ["Why medicine?"]);
});

test("the challenge lobby locks its station and preview/start plans despite a previous circuit plan", () => {
  const source = readFileSync(resolve(root, "app/medicforest/interview/_components/AIInterviewSetup.tsx"), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const compiledModule = { exports: {} };
  const jsx = (type, props) => ({ type, props });
  new Function("require", "module", "exports", output)(name => {
    if (name.endsWith("platform-context")) return { useInterviewPlatform: () => "medicine" };
    if (name.endsWith("catalogue")) return { stationsForPlatform: () => [{slug:"why-medicine"}], setupStationsForPlatform: () => [], universitiesForPlatform: () => [{slug:"test",format:"MMI"}], platformUniversityStations: () => [], motivationStation: () => "why-medicine" };
    if (name === "react") return { useState: value => [value, () => {}] };
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name.endsWith("university-stations")) return { standardInterviewUniversities: [{ slug: "test", format: "MMI" }], REPEATABLE_STATION_SLUGS: [], universityStationSlugs: () => [], universityUsesPanelFlow: () => false };
    if (name.endsWith("interview-stations")) return { findInterviewStation: slug => ({ slug }), stationQuestionCount };
    if (name.endsWith("why-medicine-challenge")) return { WHY_MEDICINE_SECONDS };
    if (name.endsWith(".module.css")) return { default: {} };
    return {};
  }, compiledModule, compiledModule.exports);
  const starts = [];
  const tree = compiledModule.exports.AIInterviewSetup({ initialStationSlug: "why-medicine", initialPlan: { mode: "university", stationSlugs: ["work-experience", "data-analysis"], stationSeconds: 480 }, devices: {}, onStart: (plan, preview) => starts.push({ plan, preview }) });
  const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === "object" ? [node, ...nodes(node.props?.children)] : [];
  const text = node => Array.isArray(node) ? node.map(text).join(" ") : node && typeof node === "object" ? text(node.props?.children) : typeof node === "string" ? node : "";
  assert.match(text(tree), /Background to medicine/);
  assert.match(text(tree), /1 prompt.*3 minutes/);
  assert.doesNotMatch(text(tree), /Select all|Clear|Custom MMI circuit|Skills station/);
  for (const label of ["Preview room", "Join Med interview"]) nodes(tree).find(node => node.type === "button" && text(node).includes(label)).props.onClick();
  assert.deepEqual(starts.map(({ plan }) => [plan.mode, plan.stationSlugs, plan.stationSeconds, plan.breakSeconds]), [["free", ["why-medicine"], 180, 0], ["free", ["why-medicine"], 180, 0]]);
  assert.deepEqual(starts.map(({ preview }) => preview), [true, false]);
});

test("used trials reject Free retries, allow reservation replay, and route Premium retries to paid practice", async () => {
  const previous = { id: "saved-trial", circuit_id: circuitId, status: "completed", mode: "free" };
  const free = sessionRoute({ premium: false, previous });
  const denied = await free.post({ mode: "free", circuitId: "22345678-1234-4234-8234-123456789012" });
  assert.equal(denied.status, 403);
  assert.match((await denied.json()).error, /free Why Medicine\? attempt/);
  assert.equal(free.reservations.length, 0);
  assert.equal((await free.post({ mode: "free", circuitId })).status, 200);
  assert.equal(free.reservations[0].p_payload.mode, "free");
  const premium = sessionRoute({ premium: true, previous });
  assert.equal((await premium.post({ mode: "free", stationSlug: "data-analysis" })).status, 200);
  assert.equal(premium.reservations[0].p_payload.mode, "station");
  assert.equal(premium.reservations[0].p_payload.station_slug, "why-medicine");
  assert.equal(premium.reservations[0].p_payload.station_seconds, 180);
  assert.deepEqual(premium.reservations[0].p_payload.questions, ["Why medicine?"]);
});

test("empty, malformed and oversized station selections do not reserve an attempt", async () => {
  for (const stationCount of [0, -1, 21, 1.5, "3", null, {}, []]) {
    const api = sessionRoute();
    assert.equal((await api.post({ mode: "reference", stationCount })).status, 400);
    assert.equal(api.reservations.length, 0);
  }
  const api = sessionRoute();
  assert.equal((await api.post({ mode: "reference", stationCount: 1, stationSlug: "made-up-station" })).status, 404);
  assert.equal(api.reservations.length, 0);
});

const previousStation = overrides => ({ status: "completed", mode: "reference", university_slug: null, station_count: 3, completed_at: "2020-01-01T00:00:00Z", break_seconds: 120, ...overrides });

test("continuation uses the saved circuit count and the next selected topic", async () => {
  const api = sessionRoute({ previous: previousStation() });
  assert.equal((await api.post({ mode: "reference", circuitId, stationIndex: 1, stationSlug: "teamwork-group-discussion" })).status, 200);
  assert.equal(api.reservations[0].p_payload.station_count, 3);
  assert.equal(api.reservations[0].p_payload.station_slug, "teamwork-group-discussion");
  assert.ok(api.filters.some(([key, value]) => key === "user_id" && value === "test-user"));
  assert.ok(api.filters.some(([key, value]) => key === "circuit_id" && value === circuitId));
  assert.ok(api.filters.some(([key, value]) => key === "station_index" && value === 0));
});

test("a finished circuit cannot be extended or have its length changed", async () => {
  for (const body of [{ stationIndex: 3 }, { stationIndex: 1, stationCount: 5 }]) {
    const api = sessionRoute({ previous: previousStation() });
    assert.equal((await api.post({ mode: "reference", circuitId, ...body })).status, 409);
    assert.equal(api.reservations.length, 0);
  }
});

test("an older university circuit can continue beyond the custom topic limit", async () => {
  const api = sessionRoute({ previous: previousStation({ mode: "university", university_slug: "aberdeen", station_count: 12 }) });
  assert.equal((await api.post({ mode: "university", universitySlug: "aberdeen", circuitId, stationIndex: 10, stationSlug: "data-analysis" })).status, 200);
  assert.equal(api.reservations[0].p_payload.station_count, 12);
  assert.equal(api.reservations[0].p_payload.station_index, 10);
});

test("customisation retains the completion and membership checks", async () => {
  for (const previous of [null, previousStation({ status: "in_progress" }), previousStation({ mode: "university" })]) {
    const api = sessionRoute({ previous });
    assert.equal((await api.post({ mode: "reference", circuitId, stationIndex: 1, stationSlug: "data-analysis" })).status, 409);
    assert.equal(api.reservations.length, 0);
  }
  const optionalBreak = sessionRoute({ previous: previousStation({ completed_at: new Date().toISOString() }) });
  assert.equal((await optionalBreak.post({ mode: "reference", circuitId, stationIndex: 1, stationSlug: "data-analysis" })).status, 200);
  assert.equal(optionalBreak.reservations[0].p_payload.station_slug, "data-analysis");
  const api = sessionRoute({ premium: false });
  assert.equal((await api.post({ mode: "reference", stationCount: 2 })).status, 403);
  assert.equal(api.reservations.length, 0);
  assert.equal((await api.post({ mode: "free", stationCount: 1 })).status, 200);
});

test("an older tab's autosave preserves a probe answer it has not seen", async () => {
  const previous = { id: circuitId, status: "in_progress", started_at: new Date().toISOString(), preparation_seconds: 0, station_seconds: 480,
    questions: ["Why medicine?", "What did you learn?"],
    answers: [{ question: "Why medicine?", answer: "Original answer" }, { question: "What did you learn?", answer: "A saved reflection from another tab" }],
  };
  const api = sessionRoute({ previous });
  assert.equal((await api.patch({ attemptId: circuitId, answers: [{ question: "Why medicine?", answer: "An updated main answer" }] })).status, 200);
  assert.equal(api.mutations[0].answers[1].answer, "A saved reflection from another tab");
  assert.ok(api.filters.some(([field, value]) => field === "answers" && value === JSON.stringify(previous.answers)), "The save cannot overwrite an answer that changed after reading");
  const clear = sessionRoute({ previous });
  assert.equal((await clear.patch({ attemptId: circuitId, answers: [{ question: "What did you learn?", answer: "" }] })).status, 200);
  assert.equal(clear.mutations[0].answers[1].answer, "", "Explicitly clearing an answer still works");
});

// Exercise the actual room callbacks against delayed saves. Browser, device and
// hook lifecycle boundaries are substituted; all save scheduling stays production code.
async function autosaveRoom({ status = "in_progress", preparationSeconds = 0, hasAttempt = true, configured = true, followUps = false, permission = true, speechError = "", voiceSupported = false, delayedVoice = false, questions = ["Why medicine?"], initialDraft, freshSpeechObjects = false, paused = false } = {}) {
  const cells = [];
  let cursor = 0;
  let effects = [];
  const intervals = new Map();
  const storage = new Map();
  const requests = [];
  const sessionReads = [];
  const leaveRequests = [];
  const followUpRequests = [];
  const feedbackRequests = [];
  const spoken = [];
  let microphoneRequests = 0;
  let recognitionStarts = 0;
  let recognitionStops = 0;
  let speechOptions;
  let pendingSpeech = "";
  let finishVoice;
  let currentUrl = "";
  let autosaveRegistrations = 0;
  const attempt = {
    id: circuitId, circuitId, status, mode: "free", stationSlug: "why-medicine",
    title: "Why medicine?", startedAt: new Date().toISOString(), completedAt: null, preparationSeconds,
    stationSeconds: 480, breakSeconds: 0, questions, answers: [],
    stationIndex: 0, stationCount: 1, feedback: null, nextAvailableAt: null, metrics: paused ? { pausedAt: Date.now(), resumeQuestionIndex: 0 } : {},
  };
  if (initialDraft) storage.set(`medicforest-interview-draft:${circuitId}`, JSON.stringify(initialDraft));
  const memo = (factory, dependencies) => {
    const index = cursor++;
    const prior = cells[index];
    if (!prior || !dependencies || dependencies.some((value, i) => !Object.is(value, prior.dependencies[i]))) {
      cells[index] = { value: factory(), dependencies };
    }
    return cells[index].value;
  };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = typeof initial === "function" ? initial() : initial;
      return [cells[index], value => { cells[index] = typeof value === "function" ? value(cells[index]) : value; }];
    },
    useRef: current => memo(() => ({ current }), []),
    useMemo: memo,
    useCallback: (callback, dependencies) => memo(() => callback, dependencies),
    useEffect: (effect, dependencies) => memo(() => { effects.push(effect); }, dependencies),
  };
  const speech = { listening: false, speaking: false, error: speechError, stop: async () => {
    if (speech.listening) recognitionStops++;
    speech.listening = false;
    if (pendingSpeech) { const finalText = pendingSpeech; pendingSpeech = ""; speechOptions.onTranscript(finalText); }
  }, flush: async () => {
    if (pendingSpeech) { const finalText = pendingSpeech; pendingSpeech = ""; speechOptions.onTranscript(finalText); }
  }, stopSpeaking() { speech.speaking = false; finishVoice = undefined; }, speak: async (text, onComplete) => {
    speech.speaking = true;
    void speech.stop();
    spoken.push(text);
    const complete = () => { speech.speaking = false; finishVoice = undefined; onComplete?.(); };
    if (delayedVoice) finishVoice = complete;
    else complete();
  }, voiceSupported, supported: true, start: () => { speech.listening = true; recognitionStarts += 1; } };
  const devices = {
    stopCamera() {}, stopMicCheck() {}, cancelMicrophoneRequest() {}, microphonePermission: "idle",
    requestMicrophone: async () => { microphoneRequests += 1; devices.microphonePermission = permission ? "granted" : "denied"; return permission; },
  };
  const source = readFileSync(resolve(root, "app/medicforest/interview/_components/AIInterviewRunner.tsx"), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const loaded = { exports: {} };
  runInNewContext(output, {
    module: loaded, exports: loaded.exports, AbortController, URLSearchParams, Date, Error,
    require(name) {
      if (name === "@/utils/interviews/platform") return { interviewRequestPath: path => path, interviewApiHref: path => path };
      if (name.endsWith("platform-context")) return { useInterviewPlatform: () => "medicine" };
      if (name === "@/utils/interviews/catalogue") return { stationsForPlatform: () => [{ slug: attempt.stationSlug, questions }] };
      if (name === "@/utils/medicforest/feature-access") return { requestFeatureAccess: () => true };
      if (name === "@/utils/medicforest/public-navigation") return { medicForestPublicHref };
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      if (name.endsWith("useInterviewSpeech")) return { useInterviewSpeech: options => { speechOptions = options; return freshSpeechObjects ? { ...speech } : speech; }, getTranscriptHints: text => ({ wordCount: text.split(/\s+/).filter(Boolean).length }) };
      if (name.endsWith("interview-question-audio")) return { getInterviewQuestionAudioSrc: () => undefined };
      if (name.endsWith("why-medicine-challenge")) return { WHY_MEDICINE_PROMPT, WHY_MEDICINE_SECONDS, WHY_MEDICINE_QUESTION_ID };
      if (name.endsWith("useInterviewDevices")) return { useInterviewDevices: () => devices };
      if (name.endsWith("station-flow")) return { parseDoneReply, parsePreviousAnswerInterrupt, ANSWER_SILENCE_MS, DONE_PROMPT, questionTransition, followUpsEnabled: () => followUps };
      if (name.endsWith("interview-stations")) return { findInterviewStation: () => ({ questions }), interviewStations: [] };
      if (name === "./AIInterviewCall") return { AIInterviewCall: "interview-call" };
      if (name === "./AIInterviewReview") return { AIInterviewReview: "interview-review" };
      if (name.endsWith(".module.css")) return { default: {} };
      return {};
    },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    document: { addEventListener() {}, removeEventListener() {} },
    window: {
      dispatchEvent: () => true, location: { search: "", pathname: "/medicforest/interview/ai-interviews", assign: url => { currentUrl = url; } }, setTimeout: () => 1, clearTimeout() {},
      history: { replaceState: (_state, _title, url) => { currentUrl = url; } },
      setInterval: (callback, milliseconds) => { if (milliseconds === 15_000) autosaveRegistrations++; intervals.set(milliseconds, callback); return milliseconds; },
      clearInterval: id => intervals.delete(id), addEventListener() {}, removeEventListener() {},
    },
    fetch: (_path, options) => {
      if (options.method === "GET") { sessionReads.push(_path); return Promise.resolve(Response.json({ attempt: hasAttempt ? attempt : null, configured })); }
      if (options.method === "DELETE") {
        leaveRequests.push(JSON.parse(options.body));
        return Promise.resolve(Response.json({ ended: true }));
      }
      if (_path === "/api/interviews/follow-up") {
        return new Promise(resolve => followUpRequests.push({ body: JSON.parse(options.body), complete: (followUp, source = "ai") => {
          const index = attempt.questions.indexOf(JSON.parse(options.body).question) + 1;
          const nextQuestions = [...attempt.questions]; nextQuestions.splice(index, 0, followUp);
          attempt.questions = nextQuestions;
          resolve(Response.json({ attempt: { ...attempt }, followUp, questionIndex: index, source }));
        } }));
      }
      if (_path === "/api/interviews/feedback") {
        assert.equal(options.method, "POST");
        return new Promise(resolve => feedbackRequests.push({ body: JSON.parse(options.body), complete: feedback => {
          Object.assign(attempt, { status: "completed", feedback });
          resolve(Response.json({ attempt: { ...attempt } }));
        } }));
      }
      assert.equal(options.method, "PATCH");
      const body = JSON.parse(options.body);
      return new Promise((resolve, reject) => requests.push({
        body, reject, complete: () => {
          if (body.action !== "resume") attempt.answers = body.answers;
          if (body.action === "pause") attempt.metrics = { ...body.metrics, pausedAt: Date.now(), resumeQuestionIndex: body.questionIndex };
          if (body.action === "resume") attempt.metrics = { ...attempt.metrics, pausedAt: 0 };
          if (body.finish) Object.assign(attempt, { status: "submitted", completedAt: new Date().toISOString() });
          resolve(Response.json({ attempt: { ...attempt } }));
        },
      }));
    },
  });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const render = () => {
    cursor = 0;
    const tree = loaded.exports.AIInterviewRunner({});
    const pendingEffects = effects; effects = [];
    pendingEffects.forEach(effect => effect());
    return tree;
  };
  render();
  await flush();
  const tree = render();
  const findComponent = (node, type) => {
    if (Array.isArray(node)) return node.map(child => findComponent(child, type)).find(Boolean) ?? null;
    if (!node || typeof node !== "object") return null;
    return node.type === type ? node.props : findComponent(node.props?.children, type);
  };
  const findCall = node => findComponent(node, "interview-call");
  const findReview = node => findComponent(node, "interview-review");
  const call = findCall(tree);
  if (hasAttempt && !paused) assert.ok(call || findReview(tree));
  return {
    requests, sessionReads, leaveRequests, followUpRequests, feedbackRequests, spoken, flush, render, call, latestCall: () => findCall(render()), latestReview: () => findReview(render()), storage,
    get currentUrl() { return currentUrl; },
    get autosaveRegistrations() { return autosaveRegistrations; },
    get microphoneRequests() { return microphoneRequests; },
    get recognitionStarts() { return recognitionStarts; },
    get recognitionStops() { return recognitionStops; },
    edit: text => call.onAnswer(text), save: () => intervals.get(15_000)(), finish: () => call.onSubmit(), leave: () => call.onLeave(), saveExit: () => call.onSaveExit(),
    finalSpeech: text => { pendingSpeech = text; },
    completeVoice: () => { render(); finishVoice?.(); },
    say: text => speechOptions.onTranscript(text), silence: () => speechOptions.onSilence(),
  };
}

test("Save and exit waits for final speech and account saving before opening Progress", async () => {
  const room = await autosaveRoom();
  room.edit("My typed answer.");
  room.finalSpeech("My final spoken detail.");
  room.saveExit();
  await room.flush();
  assert.equal(room.requests.length, 1);
  assert.equal(room.requests[0].body.action, "pause");
  assert.match(room.requests[0].body.answers[0].answer, /My typed answer.*My final spoken detail/);
  assert.equal(room.requests[0].body.questionIndex, 0);
  assert.doesNotMatch(room.currentUrl, /\/progress/);
  assert.equal(room.leaveRequests.length, 0, "Save and exit must never abandon the station");
  room.requests[0].complete();
  await room.flush();
  assert.equal(room.currentUrl, "/medicforest/interview/progress");
});

test("failed Save and exit keeps the interview and transcript available to retry", async () => {
  const room = await autosaveRoom();
  room.edit("Keep this answer safe.");
  room.saveExit();
  await room.flush();
  room.requests[0].reject(new Error("Saving unavailable"));
  await room.flush();
  assert.doesNotMatch(room.currentUrl, /\/progress/);
  assert.equal(room.latestCall().answers[0].answer, "Keep this answer safe.");
  assert.equal(room.leaveRequests.length, 0);
});

test("opening a paused interview waits for Resume before starting the mic or timer", async () => {
  const room = await autosaveRoom({ paused: true });
  assert.equal(room.latestCall(), null);
  assert.equal(room.latestReview(), null);
  assert.equal(room.microphoneRequests, 0);
  assert.equal(room.autosaveRegistrations, 0);
  assert.equal(room.requests.length, 0);
});

test("frequent clock and speech renders cannot postpone the 15-second account autosave", async () => {
  const room = await autosaveRoom({ freshSpeechObjects: true });
  for (let tick = 0; tick < 30; tick++) room.render();
  assert.equal(room.autosaveRegistrations, 1);
  room.edit("This latest draft must reach the account while the clock keeps rendering.");
  room.render();
  room.save();
  await room.flush();
  assert.equal(room.requests.length, 1);
  assert.equal(room.requests[0].body.answers[0].answer, "This latest draft must reach the account while the clock keeps rendering.");
  room.requests[0].complete();
  await room.flush();
  assert.equal(room.latestCall().saved, true);
});

test("permission approval automatically starts the mic once and legacy reading time is respected", async () => {
  for (const preparationSeconds of [0, 60]) {
    const room = await autosaveRoom({ preparationSeconds });
    await room.flush(); room.render(); room.render();
    assert.equal(room.microphoneRequests, 1);
    assert.equal(room.recognitionStarts, preparationSeconds ? 0 : 1);
    room.render(); room.render();
    assert.equal(room.microphoneRequests, 1);
    assert.equal(room.recognitionStarts, preparationSeconds ? 0 : 1);
  }
});

test("denied microphone access leaves a usable typed station", async () => {
  const room = await autosaveRoom({ permission: false });
  await room.flush(); room.render();
  assert.equal(room.recognitionStarts, 0);
  room.edit("A typed answer");
  assert.equal(room.latestCall().answers[0].answer, "A typed answer");
});

test("advancing an answer flushes final recognition words while completion is locked", async () => {
  const room = await autosaveRoom({ questions: ["First question?", "Second question?"] });
  await room.flush(); room.render();
  room.edit("I would listen");
  room.finalSpeech("and ask what matters to them.");
  room.latestCall().onConfirmDone();
  await room.flush();
  const call = room.latestCall();
  assert.equal(call.questionIndex, 1);
  assert.equal(call.answers[0].answer, "I would listen and ask what matters to them.");
  assert.equal(room.requests[0].body.answers[0].answer, call.answers[0].answer);
  room.requests[0].complete();
});

test("the lobby and completed attempts do not automatically ask for microphone access", async () => {
  assert.equal((await autosaveRoom({ hasAttempt: false })).microphoneRequests, 0);
  assert.equal((await autosaveRoom({ status: "completed" })).microphoneRequests, 0);
});

test("manual microphone off stays off after subsequent room renders", async () => {
  const room = await autosaveRoom();
  await room.flush(); room.render();
  room.latestCall().onToggleMicrophone();
  await room.flush(); room.render(); room.render();
  assert.equal(room.recognitionStarts, 1);
  assert.equal(room.latestCall().speech.listening, false);
});

test("saving and older-tab autosaves preserve interviewer speech beside the correct answer", async () => {
  const previous = { id: circuitId, status: "in_progress", started_at: new Date().toISOString(), preparation_seconds: 0, station_seconds: 480,
    questions: ["What did you learn?"], answers: [{ question: "What did you learn?", answer: "I listened.", interviewerIntro: questionTransition(1) }],
  };
  const api = sessionRoute({ previous });
  assert.equal((await api.patch({ attemptId: circuitId, answers: [{ question: previous.questions[0], answer: "I listened carefully." }] })).status, 200);
  assert.equal(api.mutations[0].answers[0].interviewerIntro, questionTransition(1));
});

test("finishing a station marks each answered bank question completed", async () => {
  const bankQuestions = sessionRoute().bank.filter((question) => question.category === "Motivations for medicine").slice(0, 2);
  const previous = {
    id: circuitId, status: "in_progress", started_at: new Date().toISOString(), preparation_seconds: 0, station_seconds: 480,
    stationSeconds: 480, questions: bankQuestions.map((question) => question.text), questionIds: bankQuestions.map((question) => question.id),
    answers: [{ question: bankQuestions[0].text, answer: "A thoughtful answer with enough detail." }, { question: bankQuestions[1].text, answer: "" }],
  };
  const api = sessionRoute({ previous });
  assert.equal((await api.patch({ attemptId: circuitId, answers: previous.answers, finish: true })).status, 200);
  assert.equal(api.questionProgress.length, 1);
  assert.equal(api.questionProgress[0].question_id, bankQuestions[0].id);
  assert.equal(api.questionProgress[0].status, "completed");
  assert.equal(api.questionProgress[0].suggested_seconds, 240);
});

test("microphone waits for playback and honours manual off and on", async () => {
  const room = await autosaveRoom({ voiceSupported: true, delayedVoice: true });
  await room.flush(); room.render();
  assert.deepEqual(room.spoken, ["Why medicine?"]);
  assert.equal(room.latestCall().speech.speaking, true);
  assert.equal(room.recognitionStarts, 0);
  room.latestCall().onToggleMicrophone();
  await room.flush(); room.render();
  assert.equal(room.latestCall().micWanted, false);
  room.latestCall().onToggleMicrophone();
  await room.flush(); room.render();
  assert.equal(room.latestCall().micWanted, true);
  assert.equal(room.recognitionStarts, 0, "Mic intent cannot override interviewer playback");
  room.completeVoice(); room.render();
  assert.equal(room.recognitionStarts, 1);
  room.say("I learned how listening carefully helps patients."); room.render();
  room.silence(); await room.flush(); room.render();
  assert.equal(room.latestCall().awaitingDone, true);
  assert.equal(room.latestCall().speech.listening, false);
  assert.equal(room.spoken.at(-1), DONE_PROMPT);
  room.latestCall().onToggleMicrophone();
  await room.flush(); room.render();
  room.completeVoice(); room.render();
  assert.equal(room.recognitionStarts, 1, "Manual off stays off after playback");
  room.latestCall().onToggleMicrophone();
  await room.flush(); room.render();
  assert.equal(room.recognitionStarts, 2);
});

test("multiple queued autosaves never overlap or replace the newest transcript", async () => {
  const room = await autosaveRoom();
  room.edit("First answer"); room.save();
  room.edit("The newest answer"); room.save(); room.save();
  assert.equal(room.requests.length, 1);
  room.requests[0].complete();
  await room.flush();
  assert.equal(room.requests.length, 2, "Only one waiter starts the next save");
  assert.equal(room.requests[1].body.answers[0].answer, "The newest answer");
  room.requests[1].complete();
  await room.flush();
  assert.equal(room.requests.length, 2, "The remaining waiter sees the latest text is already saved");
});

test("a queued autosave retries the latest transcript after an earlier request fails", async () => {
  const room = await autosaveRoom();
  room.edit("Earlier answer"); room.save();
  room.edit("Latest answer to preserve"); room.save();
  room.requests[0].reject(new Error("Temporary connection failure"));
  await room.flush();
  assert.equal(room.requests.length, 2);
  assert.equal(room.requests[1].body.answers[0].answer, "Latest answer to preserve");
  room.requests[1].complete();
  await room.flush();
});

test("finishing empty or short answers opens a saved review without generating feedback", async () => {
  for (const answer of ["", "I enjoy caring for others."]) {
    const room = await autosaveRoom({ configured: false });
    room.edit(answer);
    room.finish(); room.finish();
    await room.flush();
    assert.equal(room.requests.length, 1, "Repeated finish clicks cannot submit twice");
    assert.equal(room.requests[0].body.finish, true);
    assert.equal(room.requests[0].body.answers[0].answer, answer);
    assert.equal(room.feedbackRequests.length, 0);
    room.requests[0].complete();
    await room.flush();
    const review = room.latestReview();
    assert.equal(room.latestCall(), null, "The call room is replaced after finishing");
    assert.equal(review.attempt.status, "submitted");
    assert.equal(review.attempt.answers[0].answer, answer);
    assert.ok(review.attempt.completedAt);
    assert.equal(review.attempt.feedback, null);
    assert.equal(review.configured, false);
    assert.equal(review.busy, false);
    assert.equal(room.storage.has(`medicforest-interview-draft:${circuitId}`), false, "Remove the browser draft only after the server confirms saving");
    assert.equal(room.feedbackRequests.length, 0);
  }
});

test("finishing waits for queued autosaves and includes the final speech in the review", async () => {
  const room = await autosaveRoom();
  room.edit("Earlier answer"); room.save();
  room.edit("My latest reflection"); room.save();
  room.finalSpeech("changed how I listen to patients.");
  room.finish();
  await room.flush();
  assert.equal(room.requests.length, 1, "Finishing must wait for the outstanding autosave");
  room.requests[0].complete();
  await room.flush();
  assert.equal(room.requests.length, 2);
  assert.equal(room.requests[1].body.finish, undefined, "The existing queued autosave finishes first");
  room.requests[1].complete();
  await room.flush();
  assert.equal(room.requests.length, 3);
  const finalText = "My latest reflection changed how I listen to patients.";
  assert.equal(room.requests[2].body.finish, true);
  assert.equal(room.requests[2].body.answers[0].answer, finalText);
  room.requests[2].complete();
  await room.flush();
  assert.equal(room.latestReview().attempt.answers[0].answer, finalText);
  assert.equal(room.latestReview().attempt.status, "submitted");
  assert.equal(room.feedbackRequests.length, 0);
});

test("feedback is requested explicitly from review and does not resubmit the transcript", async () => {
  const room = await autosaveRoom();
  room.edit("I learnt to listen carefully and reflect on each person's needs.");
  room.finish();
  await room.flush();
  room.requests[0].complete();
  await room.flush();
  const review = room.latestReview();
  assert.equal(room.feedbackRequests.length, 0);
  review.onGenerate(); review.onGenerate();
  await room.flush();
  assert.equal(room.feedbackRequests.length, 1, "Repeated clicks cannot request multiple assessments");
  assert.equal(room.feedbackRequests[0].body.attemptId, circuitId);
  assert.equal(room.requests.length, 1, "Feedback uses the already saved attempt");
  const feedback = { score: 76, summary: "Clear reflection", strengths: ["Listening"], improvements: ["More detail"], rubric: [] };
  room.feedbackRequests[0].complete(feedback);
  await room.flush();
  assert.deepEqual(room.latestReview().attempt.feedback, feedback);
  assert.equal(room.latestReview().attempt.status, "completed");
  assert.equal(room.latestCall(), null);
});

test("checking interrupted feedback refreshes status before asking the server to guard or reclaim grading", async () => {
  const room = await autosaveRoom({ status: "grading" });
  const readsBefore = room.sessionReads.length;
  room.latestReview().onGenerate();
  await room.flush();
  assert.equal(room.feedbackRequests.length, 1, "The server atomically rejects fresh work or reclaims a stale job");
  assert.equal(room.sessionReads.length, readsBefore + 1);
  assert.match(room.sessionReads.at(-1), /\?attempt=/);
});

test("a failed finish keeps the transcript in review and retains the recoverable browser draft", async () => {
  const room = await autosaveRoom();
  room.edit("Keep this final answer safe.");
  room.finish();
  await room.flush();
  room.requests[0].reject(new Error("Temporary connection failure"));
  await room.flush();
  const review = room.latestReview();
  assert.equal(review.attempt.answers[0].answer, "Keep this final answer safe.");
  assert.equal(review.attempt.status, "in_progress");
  assert.equal(review.busy, false);
  const draft = JSON.parse(room.storage.get(`medicforest-interview-draft:${circuitId}`));
  assert.equal(draft.answers[0].answer, "Keep this final answer safe.");
  assert.equal(room.feedbackRequests.length, 0);
});

test("a follow-up saves the answer first, inserts the probe, and preserves later answers", async () => {
  const room = await autosaveRoom({ followUps: true, questions: ["Why medicine?", "Why this role?"], initialDraft: {
    answers: [{ question: "Why medicine?", answer: "" }, { question: "Why this role?", answer: "An existing answer to preserve" }], questionIndex: 0,
  } });
  const answer = "Volunteering in a care home showed me how listening carefully and working together can help people feel understood and supported when they are worried.";
  room.edit(answer);
  room.latestCall().onConfirmDone();
  room.latestCall().onConfirmDone();
  await room.flush();
  assert.equal(room.requests.length, 1);
  assert.equal(room.followUpRequests.length, 0, "Generation waits for the saved answer");
  room.requests[0].complete();
  await room.flush();
  assert.equal(room.followUpRequests.length, 1, "Double clicks cannot spend extra quota");
  room.followUpRequests[0].complete("How did you adapt your listening?", "practice");
  await room.flush();
  const call = room.latestCall();
  assert.equal(call.questionIndex, 1);
  assert.equal(call.answers[0].answer, answer);
  assert.equal(call.answers[1].answer, "");
  assert.equal(call.answers[2].answer, "An existing answer to preserve");
  assert.equal(call.onFollowUp, undefined, "Follow-ups have no manual trigger");
  assert.match(call.followUpNotice, /guided practice/);
  assert.equal(call.followUpBusy, false);
});

test("draft recovery matches questions after a probe was inserted on the server", async () => {
  const room = await autosaveRoom({ questions: ["Why medicine?", "What did you learn?", "Why this role?"], initialDraft: {
    answers: [{ question: "Why medicine?", answer: "First draft" }, { question: "Why this role?", answer: "Later draft" }], questionIndex: 1,
  } });
  assert.equal(room.call.questionIndex, 2);
  assert.equal(room.call.answers[0].answer, "First draft");
  assert.equal(room.call.answers[1].answer, "");
  assert.equal(room.call.answers[2].answer, "Later draft");
});

test("leaving an active station ends it and clears its reload URL and browser draft", async () => {
  const room = await autosaveRoom();
  assert.match(room.currentUrl, /\?attempt=/);
  room.edit("A draft answer I do not want to submit.");
  assert.ok(room.storage.has(`medicforest-interview-draft:${circuitId}`));
  room.leave();
  await room.flush();
  assert.equal(room.leaveRequests.length, 0, "Do not close the station before saving its latest answer");
  assert.equal(room.requests[0].body.answers[0].answer, "A draft answer I do not want to submit.");
  room.requests[0].complete();
  await room.flush();
  await room.flush();
  assert.deepEqual(room.leaveRequests, [{ attemptId: circuitId }]);
  assert.equal(room.currentUrl, "/medicforest/interview/ai-interviews");
  assert.equal(room.storage.has(`medicforest-interview-draft:${circuitId}`), false);
  assert.equal(room.latestCall(), null);
});

test("ending without review preserves final spoken words and retains the draft when saving fails", async () => {
  const room = await autosaveRoom();
  room.edit("Typed answer.");
  room.finalSpeech("Final spoken words.");
  room.leave();
  await room.flush();
  assert.equal(room.requests[0].body.answers[0].answer, "Typed answer. Final spoken words.");
  room.requests[0].reject(new Error("Offline"));
  await room.flush();
  assert.equal(room.leaveRequests.length, 0);
  assert.ok(room.latestCall());
  assert.ok(room.storage.has(`medicforest-interview-draft:${circuitId}`));
  room.latestCall().onLeave();
  await room.flush();
  room.requests[1].complete();
  await room.flush();
  await room.flush();
  assert.equal(room.leaveRequests.length, 1);
  assert.equal(room.requests[1].body.answers[0].answer, "Typed answer. Final spoken words.");
});

function loadQuestionModule(file, browserWindow) {
  const compiled = { exports: {} };
  const output = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", "window", output)(name => name === "@/utils/interviews/platform" ? { platformFromPath: () => "medicine" } : name.startsWith(".") ? loadQuestionModule(resolve(dirname(file), `${name}.ts`), browserWindow) : require(name), compiled, compiled.exports, browserWindow);
  return compiled.exports;
}

test("question practice timer follows elapsed time through delayed callbacks", () => {
  const { remainingQuestionMilliseconds, remainingQuestionSeconds } = loadQuestionModule(resolve(root, "app/medicforest/interview/_lib/question-practice-timer.ts"));
  const deadline = 120_000;
  assert.equal(remainingQuestionSeconds(deadline, 1_000), 119);
  assert.equal(remainingQuestionSeconds(deadline, 89_500), 31, "A delayed callback must catch up to wall time");
  assert.equal(remainingQuestionSeconds(deadline, 120_000), 0);
  assert.equal(remainingQuestionSeconds(deadline, 180_000), 0);
  const pausedMilliseconds = remainingQuestionMilliseconds(deadline, 10_750);
  assert.equal(pausedMilliseconds, 109_250);
  assert.equal(remainingQuestionSeconds(500_000 + pausedMilliseconds, 500_250), 109, "Pause and resume preserve fractions of a second");
});

function questionRecordingRoom({ recorderFails = false } = {}) {
  const effects = [];
  const recorders = [];
  const recognitions = [];
  const restartTimers = new Map();
  let grantPermission;
  let trackStops = 0;
  const stream = { getTracks: () => [{ stop: () => { trackStops += 1; } }] };
  class Recognition { constructor() { this.starts = 0; recognitions.push(this); } start() { this.starts += 1; } stop() {} }
  class Recorder {
    constructor() {
      if (recorderFails) throw new Error("Recording format unavailable");
      this.state = "inactive";
      recorders.push(this);
    }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; }
  }
  const recordingWindow = {
    SpeechRecognition: Recognition, MediaRecorder: Recorder,
    setTimeout: (callback, ms) => { if (ms === 200) restartTimers.set(1, callback); return 1; }, clearTimeout: id => restartTimers.delete(id), setInterval: () => 1, clearInterval() {},
  };
  const source = readFileSync(resolve(root, "app/medicforest/interview/_components/QuestionPracticeView.tsx"), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const loaded = { exports: {} };
  runInNewContext(`${output}\nexports.testPracticeView = QuestionPracticeView;`, {
    module: loaded, exports: loaded.exports, MediaRecorder: Recorder,
    require(name) {
      if (name.endsWith("speech-platform")) return { isIOSSpeechBrowser };
      if (name.endsWith("speech-delivery") || name.endsWith("question-review") || name.endsWith("question-practice-timer") || name.endsWith("question-bank-storage") || name.endsWith("question-bank-model")) {
        return loadQuestionModule(resolve(root, `app/medicforest/interview/_lib/${name.split("/").at(-1)}.ts`), recordingWindow);
      }
      if (name.endsWith("interview-stimuli")) return loadQuestionModule(resolve(root, "app/medicforest/interview/_data/interview-stimuli.ts"));
      if (name === "@/utils/interviews/platform") return { interviewRequestPath: path => path, interviewApiHref: path => path };
      if (name.endsWith("platform-context")) return { useInterviewPlatform: () => "medicine" };
      if (name === "@/utils/interviews/catalogue") return { stationsForPlatform: () => [{ slug: attempt.stationSlug, questions }] };
      if (name === "@/utils/medicforest/feature-access") return { requestFeatureAccess: () => true };
      if (name === "react") return {
        useState: initial => [typeof initial === "function" ? initial() : initial, () => {}],
        useRef: current => ({ current }), useCallback: callback => callback,
        useEffect: effect => effects.push(effect), useMemo: callback => callback(),
        useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
      };
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      return {};
    },
    navigator: { userAgent: "Chrome", mediaDevices: { getUserMedia: () => new Promise(resolve => { grantPermission = () => resolve(stream); }) } },
    window: recordingWindow,
  });
  const tree = loaded.exports.testPracticeView({
    category: { title: "Personal & Motivation", colour: "#fff" },
    selectedSubcategory: "Motivation for Medicine", questionNumber: 1,
    question: INTERVIEW_QUESTIONS[0],
    initialSavedResponse: null, onBackToQuestions() {}, onQuestionResponseSaved() {}, onQuestionReset() {}, onQuestionStatusChange() {},
  });
  const cleanups = effects.map(effect => effect()).filter(Boolean);
  const findButton = (node, label) => {
    if (Array.isArray(node)) return node.map(child => findButton(child, label)).find(Boolean);
    if (!node || typeof node !== "object") return null;
    if (node.type === "button" && node.props.children?.includes?.(label)) return node.props;
    return findButton(node.props?.children, label);
  };
  const voice = findButton(tree, "Voice");
  assert.ok(voice);
  voice.onClick();
  return {
    recorders, recognitions, restart: () => { const callbacks = [...restartTimers.values()]; restartTimers.clear(); callbacks.forEach(callback => callback()); }, get trackStops() { return trackStops; },
    switchToText: () => findButton(tree, "Text").onClick(),
    unmount: () => cleanups.forEach(cleanup => cleanup()),
    grant: async () => { grantPermission(); await new Promise(resolve => setImmediate(resolve)); },
  };
}

test("leaving a question releases microphone permission that arrives after unmount", async () => {
  const room = questionRecordingRoom();
  room.unmount();
  await room.grant();
  assert.equal(room.recorders.length, 0, "Leaving must not start an orphan recording");
  assert.equal(room.trackStops, 1);
});

test("switching to text cancels an outstanding question recording request", async () => {
  const room = questionRecordingRoom();
  room.switchToText();
  await room.grant();
  assert.equal(room.recorders.length, 0);
  assert.equal(room.trackStops, 1);
  room.unmount();
});

test("recorder construction failures release the newly granted microphone", async () => {
  const room = questionRecordingRoom({ recorderFails: true });
  await room.grant();
  assert.equal(room.trackStops, 1);
  room.unmount();
});

test("question-bank recognition restarts after a normal pause and cancels when typing", async () => {
  const room = questionRecordingRoom();
  const recognition = room.recognitions[0];
  assert.equal(recognition.starts, 1);
  recognition.onerror({ error: "no-speech" });
  recognition.onend();
  room.restart();
  assert.equal(recognition.starts, 2);
  recognition.onend();
  room.switchToText();
  room.restart();
  assert.equal(recognition.starts, 2, "A pending restart cannot reopen the mic after switching to text");
  await room.grant();
  room.unmount();
});

// Exercise device permission lifecycle with delayed native browser responses.
function microphoneDevices({ supported = true } = {}) {
  const cells = [];
  const effects = [];
  const requests = [];
  let cursor = 0;
  let stateWrites = 0;
  let cleanups = [];
  const memo = (factory, dependencies) => {
    const index = cursor++;
    const prior = cells[index];
    if (!prior || !dependencies || dependencies.some((value, i) => !Object.is(value, prior.dependencies[i]))) cells[index] = { value: factory(), dependencies };
    return cells[index].value;
  };
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = initial;
      return [cells[index], value => { stateWrites += 1; cells[index] = typeof value === "function" ? value(cells[index]) : value; }];
    },
    useRef: current => memo(() => ({ current }), []),
    useCallback: (callback, dependencies) => memo(() => callback, dependencies),
    useEffect: (effect, dependencies) => memo(() => { effects.push(effect); }, dependencies),
  };
  const loaded = { exports: {} };
  runInNewContext(ts.transpileModule(readFileSync(resolve(root, "app/medicforest/interview/_lib/useInterviewDevices.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, {
    module: loaded, exports: loaded.exports,
    require: name => { assert.equal(name, "react"); return react; },
    navigator: { userAgent: "Chrome", mediaDevices: supported ? {
      getUserMedia: constraints => new Promise((resolve, reject) => {
        const request = {
          constraints, stoppedTracks: 0,
          grant: () => resolve({ getTracks: () => [{ stop: () => { request.stoppedTracks += 1; } }] }),
          deny: () => reject({ name: "NotAllowedError" }),
        };
        requests.push(request);
      }),
    } : undefined },
  });
  const render = () => { cursor = 0; return loaded.exports.useInterviewDevices(); };
  const initial = render();
  const mount = () => { cleanups = effects.map(effect => effect()).filter(Boolean); };
  const unmount = () => { cleanups.forEach(cleanup => cleanup()); cleanups = []; };
  mount();
  return { initial, render, requests, unmount, replayEffects: () => { unmount(); mount(); }, get stateWrites() { return stateWrites; } };
}

test("native Med interview microphone permission requests audio only and immediately releases granted tracks", async () => {
  const browser = microphoneDevices();
  const pending = browser.initial.requestMicrophone();
  assert.equal(browser.render().microphonePermission, "requesting");
  assert.equal(browser.requests[0].constraints.audio, true);
  assert.equal(browser.requests[0].constraints.video, false);
  browser.requests[0].grant();
  assert.equal(await pending, true);
  assert.equal(browser.render().microphonePermission, "granted");
  assert.equal(browser.requests[0].stoppedTracks, 1);
  browser.unmount();
});

test("denied microphone access stays off without a prompt loop and supports an explicit retry", async () => {
  const browser = microphoneDevices();
  const denied = browser.initial.requestMicrophone();
  browser.requests[0].deny();
  assert.equal(await denied, false);
  assert.equal(browser.render().microphonePermission, "denied");
  assert.match(browser.render().microphoneError, /type your answer/);
  assert.equal(browser.requests.length, 1);
  const retry = browser.render().requestMicrophone();
  browser.requests[1].grant();
  assert.equal(await retry, true);
  assert.equal(browser.render().microphoneError, "");
  browser.unmount();
});

test("cancelling pending permission prevents activation and releases a late grant", async () => {
  const browser = microphoneDevices();
  const pending = browser.initial.requestMicrophone();
  browser.initial.cancelMicrophoneRequest();
  browser.requests[0].grant();
  assert.equal(await pending, false);
  assert.equal(browser.render().microphonePermission, "idle");
  assert.equal(browser.requests[0].stoppedTracks, 1);
  browser.unmount();
});

test("unmounting releases late microphone permission without changing component state", async () => {
  const browser = microphoneDevices();
  const pending = browser.initial.requestMicrophone();
  browser.unmount();
  const stateWrites = browser.stateWrites;
  browser.requests[0].grant();
  assert.equal(await pending, false);
  assert.equal(browser.requests[0].stoppedTracks, 1);
  assert.equal(browser.stateWrites, stateWrites);
});

test("React effect replay reuses the pending native microphone prompt", async () => {
  const browser = microphoneDevices();
  const previous = browser.initial.requestMicrophone();
  browser.replayEffects();
  const current = browser.render().requestMicrophone();
  assert.equal(browser.requests.length, 1);
  browser.requests[0].grant();
  assert.equal(await previous, false);
  assert.equal(await current, true);
  assert.equal(browser.requests[0].stoppedTracks, 1);
  browser.unmount();
});

test("unavailable browser microphone APIs preserve a typed-answer fallback", async () => {
  const browser = microphoneDevices({ supported: false });
  assert.equal(await browser.initial.requestMicrophone(), false);
  assert.equal(browser.render().microphonePermission, "unavailable");
  assert.match(browser.render().microphoneError, /Type your answer/);
  assert.equal(browser.requests.length, 0);
  browser.unmount();
});


test("silence asks once, no and continued speech keep the same answer, yes moves only forward", async () => {
  const room = await autosaveRoom({ questions: ["Why medicine?", "What did you learn?"] });
  await room.flush(); room.render();
  room.say("Listening taught me to understand each patient."); room.render();
  room.silence(); room.silence(); await room.flush();
  assert.equal(room.latestCall().awaitingDone, true);
  room.say("No."); room.render();
  assert.equal(room.latestCall().awaitingDone, false);
  assert.equal(room.latestCall().questionIndex, 0);
  room.silence(); await room.flush(); room.render();
  room.say("I also learned to ask for support."); room.render();
  assert.match(room.latestCall().answers[0].answer, /ask for support/);
  room.silence(); await room.flush(); room.render();
  room.say("Yes."); await room.flush();
  const call = room.latestCall();
  assert.equal(call.questionIndex, 1);
  assert.doesNotMatch(call.answers[0].answer, /\b(?:yes|no)\b/i);
  assert.equal(call.answers[1].answer, "");
  assert.equal(call.onQuestion, undefined);
  assert.equal(room.followUpRequests.length, 0, "Disabled stations never ask for a follow-up");
});

test("a final yes finishes the station and is excluded from the saved answer", async () => {
  const room = await autosaveRoom();
  await room.flush(); room.render();
  room.say("I learned to listen."); room.render();
  room.silence(); await room.flush(); room.render();
  room.say("Yes."); await room.flush();
  assert.equal(room.requests.length, 1);
  assert.equal(room.requests[0].body.finish, true);
  assert.equal(room.requests[0].body.answers[0].answer, "I learned to listen.");
  room.requests[0].complete(); await room.flush();
  assert.equal(room.latestReview().attempt.status, "submitted");
});


test("a read-aloud failure does not block the approved microphone", async () => {
  const room = await autosaveRoom({ speechError: "Read-aloud could not play. You can read the question on screen." });
  await room.flush(); room.render();
  assert.equal(room.recognitionStarts, 1);
});

test("natural confirmation variants advance without treating an ongoing answer as yes", () => {
  for (const reply of ["Yes, I'm done.", "Yeah, I’m finished.", "Yes please!", "That's everything.", "Yes, thank you."]) {
    assert.equal(parseDoneReply(reply).done, true, reply);
  }
  for (const reply of ["No.", "Not yet.", "Yes, and I also learned to listen."]) {
    assert.equal(parseDoneReply(reply).done, false, reply);
  }
  assert.equal(parseDoneReply("No, I have another example.").continuation, "I have another example.");
});

test("an interim-only confirmation is flushed after its pause and advances without a click", async () => {
  const room = await autosaveRoom({ questions: ["Why medicine?", "What did you learn?"] });
  await room.flush(); room.render();
  room.say("I learned to listen to patients."); room.render();
  room.silence(); await room.flush(); room.render();
  room.finalSpeech("Yes.");
  room.silence(); await room.flush();
  assert.equal(room.latestCall().questionIndex, 1);
  assert.equal(room.latestCall().answers[0].answer, "I learned to listen to patients.");
});

test("spoken questions use varied transitions and late confirmation words cannot enter either answer", async () => {
  const room = await autosaveRoom({ voiceSupported: true, questions: ["Why medicine?", "What did you learn?", "Why this role?"] });
  await room.flush(); room.render();
  assert.deepEqual(room.spoken, ["Why medicine?"]);
  room.say("I learned to listen to patients."); room.render();
  room.silence(); await room.flush(); room.render();
  assert.equal(room.spoken.at(-1), DONE_PROMPT);
  room.finalSpeech("Yes, I'm done.");
  room.latestCall().onConfirmDone(); await room.flush(); room.render();
  assert.equal(room.latestCall().answers[0].answer, "I learned to listen to patients.");
  assert.equal(room.latestCall().answers[1].answer, "");
  assert.deepEqual(room.spoken.slice(-2), [questionTransition(1), "What did you learn?"]);
  assert.notEqual(questionTransition(1), questionTransition(2));
  assert.notEqual(questionTransition(1), questionTransition(1, true));
  assert.equal(room.latestCall().answers[1].interviewerIntro, questionTransition(1));
  assert.equal(room.latestCall().answers[0].interviewerPrompts[0].text, DONE_PROMPT);
});

test("second and third question answers stay with the new question after both playback stages", async () => {
  const questions = ["Why medicine?", "What did you learn?", "Why this role?"];
  const room = await autosaveRoom({ voiceSupported: true, delayedVoice: true, questions });
  await room.flush(); room.render();
  room.completeVoice(); room.render();
  for (let index = 0; index < questions.length; index++) {
    const answer = index === 0 ? "Original answer." : index === 1 ? "I would listen carefully." : "Wait, I would ask for support.";
    assert.equal(room.latestCall().speech.listening, true);
    room.say(answer); room.render();
    assert.equal(room.latestCall().questionIndex, index);
    assert.equal(room.latestCall().resumingPrevious, false);
    assert.equal(room.latestCall().answers[index].answer, answer);
    if (index === questions.length - 1) break;
    room.latestCall().onConfirmDone(); await room.flush(); room.render();
    assert.equal(room.latestCall().questionIndex, index + 1);
    assert.equal(room.latestCall().speech.listening, false);
    room.completeVoice(); await room.flush(); room.render();
    assert.equal(room.spoken.at(-1), questions[index + 1]);
    assert.equal(room.latestCall().speech.listening, false, "Listening remains paused between intro and question");
    room.completeVoice(); room.render();
    assert.equal(room.latestCall().answers[index].answer, answer);
  }
  assert.equal(room.followUpRequests.length, 0);
});

test("generated follow-up answers never reopen or modify the previous answer", async () => {
  for (const answer of ["I would ask for support.", "Wait, I would consider their wishes.", "Hold on, I would first clarify consent."]) {
    const room = await autosaveRoom({ followUps: true, voiceSupported: true, delayedVoice: true, questions: ["Why medicine?", "Why this role?"] });
    await room.flush(); room.render();
    room.completeVoice(); room.render();
    const original = "Volunteering taught me to listen carefully to what each resident needed and to work with the wider team before making assumptions about their care.";
    room.say(original); room.render();
    room.latestCall().onConfirmDone(); await room.flush();
    room.requests[0].complete(); await room.flush();
    room.say("I also learned not to make assumptions about their wishes."); room.render();
    const previousAnswer = room.latestCall().answers[0].answer;
    room.finalSpeech("My final detail before the follow-up.");
    const probe = "How did you adapt your listening?";
    room.followUpRequests[0].complete(probe); await room.flush(); room.render();
    assert.equal(room.latestCall().questionIndex, 1);
    room.completeVoice(); await room.flush(); room.render();
    assert.equal(room.spoken.at(-1), probe);
    assert.equal(room.latestCall().speech.listening, false);
    room.completeVoice(); room.render();
    assert.equal(room.latestCall().speech.listening, true);
    room.say(answer); room.render();
    assert.equal(room.latestCall().questionIndex, 1);
    assert.equal(room.latestCall().resumingPrevious, false);
    assert.equal(room.latestCall().answers[0].answer, `${previousAnswer} My final detail before the follow-up.`);
    assert.equal(room.latestCall().answers[1].question, probe);
    assert.equal(room.latestCall().answers[1].answer, answer);
    assert.equal(room.followUpRequests.length, 1);
  }
});

test("only deliberate previous-answer requests are treated as commands", () => {
  for (const text of ["I would ask for support.", "Wait, I would consider consent.", "Hold on.", "Wait", "I also learned to listen."]) {
    assert.equal(parsePreviousAnswerInterrupt(text), null, text);
  }
  assert.equal(parsePreviousAnswerInterrupt("Wait, I want to add to my previous answer. I also asked for support."), "I also asked for support.");
  assert.equal(parsePreviousAnswerInterrupt("Can I add something to my previous answer?"), "");
  assert.equal(parsePreviousAnswerInterrupt("Let me continue my last answer. Another point."), "Another point.");
});

test("the add control pauses a follow-up, keeps additions and replays the same generated question", async () => {
  const room = await autosaveRoom({ followUps: true, voiceSupported: true, delayedVoice: true, questions: ["Why medicine?", "Why this role?"] });
  await room.flush(); room.render();
  room.completeVoice(); room.render();
  const original = "Volunteering taught me to listen carefully to what each resident needed and to work with the wider team before making assumptions about their care.";
  room.say(original); room.render();
  room.latestCall().onConfirmDone(); await room.flush();
  room.requests[0].complete(); await room.flush();
  const probe = "How did you adapt your listening?";
  room.followUpRequests[0].complete(probe); await room.flush(); room.render();
  for (let count = 0; count < 2; count++) {
    assert.equal(room.latestCall().questionIndex, 1);
    assert.equal(room.latestCall().canAddToPreviousAnswer, true);
    room.latestCall().onAddToPreviousAnswer(); await room.flush(); room.render();
    assert.equal(room.latestCall().questionIndex, 0);
    assert.equal(room.latestCall().resumingPrevious, true);
    assert.equal(room.latestCall().speech.speaking, false);
    assert.equal(room.latestCall().speech.listening, true);
    room.say(`Additional detail ${count}.`); room.render();
    assert.match(room.latestCall().answers[0].answer, new RegExp(`Additional detail ${count}`));
    assert.equal(room.latestCall().answers[1].answer, "");
    room.latestCall().onConfirmDone(); await room.flush(); room.render();
    room.completeVoice(); await room.flush(); room.render();
    assert.equal(room.spoken.at(-1), probe);
    room.completeVoice(); room.render();
    assert.equal(room.latestCall().resumingPrevious, false);
    assert.equal(room.followUpRequests.length, 1, "Adding never regenerates an existing follow-up");
  }
  room.say("My answer to the follow-up."); room.render();
  assert.equal(room.latestCall().canAddToPreviousAnswer, false);
  room.latestCall().onAddToPreviousAnswer(); await room.flush(); room.render();
  assert.equal(room.latestCall().questionIndex, 1, "An answered follow-up cannot accidentally be reopened");
});

test("an explicit spoken request adds to the previous answer then returns to the next question", async () => {
  const room = await autosaveRoom({ questions: ["Why medicine?", "What did you learn?"] });
  await room.flush(); room.render();
  room.say("My original answer."); room.render();
  room.latestCall().onConfirmDone(); await room.flush(); room.render();
  room.say("Wait, I want to add to my previous answer. I also sought advice."); await room.flush(); room.render();
  assert.equal(room.latestCall().questionIndex, 0);
  assert.equal(room.latestCall().resumingPrevious, true);
  assert.equal(room.latestCall().answers[0].answer, "My original answer. I also sought advice.");
  room.say("And listened carefully."); room.render();
  room.latestCall().onConfirmDone(); await room.flush(); room.render();
  assert.equal(room.latestCall().questionIndex, 1);
  assert.equal(room.latestCall().resumingPrevious, false);
  assert.equal(room.latestCall().answers[1].answer, "");
  room.say("I would reflect on the feedback."); room.render();
  assert.equal(room.latestCall().answers[1].answer, "I would reflect on the feedback.");
  assert.equal(room.followUpRequests.length, 0);
});

test("spoken no during the done prompt continues the answer and permits another five-second confirmation", async () => {
  const room = await autosaveRoom({ voiceSupported: true, delayedVoice: true, questions: ["Why medicine?", "What did you learn?"] });
  await room.flush(); room.render();
  room.completeVoice(); room.render();
  room.say("I learned to listen carefully."); room.render();
  room.silence(); await room.flush(); room.render();
  assert.equal(room.latestCall().speech.speaking, true);
  room.completeVoice(); room.render();
  room.say("No, I also learned to seek advice."); room.render();
  assert.equal(room.latestCall().awaitingDone, false);
  assert.equal(room.latestCall().prompting, false);
  assert.match(room.latestCall().answers[0].answer, /seek advice/);
  room.silence(); await room.flush(); room.render();
  assert.equal(room.latestCall().awaitingDone, true);
  room.completeVoice(); room.render();
  room.say("Yes."); await room.flush(); room.render();
  assert.equal(room.latestCall().questionIndex, 1);
  assert.equal(room.latestCall().resumingPrevious, false);
  assert.equal(room.latestCall().answers[1].answer, "");
});

test("reloading while adding to an answer retains the pending question and skips generation", async () => {
  const questions = ["Why medicine?", "What did you learn?"];
  const room = await autosaveRoom({ followUps: true, questions, initialDraft: {
    answers: [{ question: questions[0], answer: "A saved answer with further details." }, { question: questions[1], answer: "" }],
    questionIndex: 0, resumeQuestion: questions[1],
  } });
  await room.flush(); room.render();
  assert.equal(room.latestCall().resumingPrevious, true);
  room.latestCall().onConfirmDone(); await room.flush(); room.render();
  assert.equal(room.latestCall().questionIndex, 1);
  assert.equal(room.followUpRequests.length, 0);
});

test("standard university circuits reject academic formats and preselect fallback topics", async () => {
  for (const universitySlug of ["oxford", "cambridge"]) {
    const api = sessionRoute();
    assert.equal((await api.post({ mode: "university", universitySlug })).status, 400);
    assert.equal(api.reservations.length, 0);
  }
  const aberdeen = sessionRoute();
  assert.equal((await aberdeen.post({ mode: "university", universitySlug: "aberdeen" })).status, 200);
  assert.equal(aberdeen.reservations[0].p_payload.station_count, 6);
});

test("session eligibility uses saved applicant facts, never caller-supplied confirmations", async () => {
  const body = { mode: "station", stationSlug: "work-experience", applicant: { gapYear: true } };
  const unknown = sessionRoute();
  assert.equal((await unknown.post(body)).status, 200);
  assert.ok(unknown.reservations[0].p_payload.questions.every((question) => !/gap year/i.test(question)));
  const confirmed = sessionRoute({ applicant: { gapYear: true } });
  assert.equal((await confirmed.post(body)).status, 200);
  assert.ok(confirmed.reservations[0].p_payload.questions.every((question) => confirmed.bank.some((item) => item.text === question)));
});


test("the server reserves a mixed panel even when the client requests a single-topic or image station", async () => {
  for (const stationSlug of [undefined, "data-analysis", "equality-diversity-inclusion"]) {
    const api = sessionRoute();
    const response = await api.post({ mode: "university", universitySlug: "keele", stationSlug, circuitId });
    assert.equal(response.status, 200);
    const payload = api.reservations[0].p_payload;
    assert.equal(payload.station_slug, "panel-interview");
    assert.equal(payload.station_seconds, 900);
    assert.equal(payload.questions.length, 6);
    const selected = payload.questions.map(text => api.bank.find(question => question.text === text));
    assert.ok(selected.every(Boolean));
    assert.ok(new Set(selected.map(question => question.subcategory)).size >= 5);
  }
});


test("Dundee reserves twelve mixed questions even with stale station choices", async () => {
  for (const stationSlug of [undefined, "data-analysis", "ethics-confidentiality"]) {
    const api = sessionRoute();
    const response = await api.post({ mode: "university", universitySlug: "dundee", stationSlug, circuitId });
    assert.equal(response.status, 200);
    const payload = api.reservations[0].p_payload;
    assert.equal(payload.station_slug, "panel-interview");
    assert.equal(payload.station_seconds, 1800);
    assert.equal(payload.questions.length, 12);
    assert.equal(new Set(payload.questions).size, 12);
    const selected = payload.questions.map(text => api.bank.find(question => question.text === text));
    assert.ok(selected.every(Boolean));
    assert.ok(new Set(selected.map(question => question.subcategory)).size >= 5);
  }
});
