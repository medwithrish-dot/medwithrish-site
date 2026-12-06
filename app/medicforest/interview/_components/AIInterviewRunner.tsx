"use client";

import { interviewRequestPath } from "@/utils/interviews/platform";

import Link from "@/app/medicforest/_components/MedicForestLink";
import { requestFeatureAccess } from "@/utils/medicforest/feature-access";
import { medicForestPublicHref } from "@/utils/medicforest/public-navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { findInterviewStation as findMedicineStation } from "../_data/interview-stations";
import { stationsForPlatform } from "@/utils/interviews/catalogue";
import { useInterviewPlatform } from "../_lib/platform-context";
import { interviewApiHref } from "@/utils/interviews/platform";
import { previewInterviewFeedback } from "../_data/interview-preview";
import type { InterviewAnswer, InterviewAttempt, InterviewMode } from "../_lib/interview-types";
import { getInterviewQuestionAudioSrc, type InterviewerVoice } from "../_lib/interview-question-audio";
import { getTranscriptHints, useInterviewSpeech } from "../_lib/useInterviewSpeech";
import type { SpeechDelivery } from "../_lib/speech-delivery";
import { ANSWER_SILENCE_MS, DONE_PROMPT, followUpsEnabled, parseDoneReply, parsePreviousAnswerInterrupt, questionTransition, panelQuestionTransition } from "../_lib/station-flow";
import { useInterviewDevices } from "../_lib/useInterviewDevices";
import { AIInterviewSetup, type InterviewRoomPlan } from "./AIInterviewSetup";
import { AIInterviewCall } from "./AIInterviewCall";
import { AIInterviewReview } from "./AIInterviewReview";
import styles from "./AIInterviewRoom.module.css";
import { selectPanelQuestions } from "@/utils/interviews/station-question-selection";
import { WHY_MEDICINE_PROMPT, WHY_MEDICINE_QUESTION_ID, WHY_MEDICINE_SECONDS } from "../_lib/why-medicine-challenge";

type SessionResponse = { attempt: InterviewAttempt | null; serverNow?: string; configured?: boolean; isPremium?: boolean; usedSavedAnswers?: boolean; followUp?: string; questionIndex?: number; source?: "ai" | "practice" | "saved" };
type StartOptions = { mode: InterviewMode; universitySlug?: string; stationSlug?: string; circuitId?: string; stationIndex?: number; stationCount?: number };
type LocalDraft = { answers: InterviewAnswer[]; questionIndex: number; resumeQuestion?: string };

class InterviewRequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function requestSession(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<SessionResponse> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 70_000);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) controller.abort();
  try {
    const response = await fetch(interviewRequestPath(path), {
      method, cache: "no-store", signal: controller.signal,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new InterviewRequestError(result.error || "Your request could not be completed. Please try again.", response.status);
    return result as SessionResponse;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError" && !signal?.aborted) throw new Error("The request timed out. Your saved answers are safe; please retry.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

const draftKey = (id: string) => `medicforest-interview-draft:${id}`;
const planKey = (id: string) => `medicforest-interview-plan:${id}`;

export function AIInterviewRunner({ initialUniversitySlug, initialStationSlug, initialMockCircuit = false }: { initialUniversitySlug?: string; initialStationSlug?: string; initialMockCircuit?: boolean }) {
  const platform = useInterviewPlatform();
  const interviewStations = stationsForPlatform(platform);
  const findInterviewStation = useCallback((slug: string) => platform === "medicine" ? findMedicineStation(slug) : interviewStations.find(station => station.slug === slug), [platform, interviewStations]);
  const [attempt, setAttempt] = useState<InterviewAttempt | null>(null);
  const [answers, setAnswers] = useState<InterviewAnswer[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState(0);
  const [saveWarning, setSaveWarning] = useState("");
  const [saved, setSaved] = useState(false);
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [probingEnabled, setProbingEnabled] = useState(true);
  const [probingPreferenceLoaded, setProbingPreferenceLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try { setProbingEnabled(localStorage.getItem("medicforest:interview:probing") !== "off"); } catch { /* Default on when storage is unavailable. */ }
      setProbingPreferenceLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);
  const setProbingPreference = (enabled: boolean) => {
    setProbingEnabled(enabled);
    try { localStorage.setItem("medicforest:interview:probing", enabled ? "on" : "off"); } catch { /* The current session still honours the preference. */ }
  };
  const [followUpNotice, setFollowUpNotice] = useState("");
  const [awaitingDone, setAwaitingDone] = useState(false);
  const [micWanted, setMicWanted] = useState(false);
  const [entryReady, setEntryReady] = useState("");
  const [prompting, setPrompting] = useState(false);
  const awaitingDoneRef = useRef(false);
  const promptingRef = useRef(false);
  const completionLockRef = useRef(false);
  const completingConfirmationRef = useRef(false);
  const confirmationPendingRef = useRef(false);
  const onSilenceRef = useRef<() => void>(() => {});
  const completeAnswerRef = useRef<() => void>(() => {});
  const cancelPromptRef = useRef<() => void>(() => {});
  const interruptQuestionRef = useRef<(continuation?: string) => void>(() => {});
  const [resumeQuestion, setResumeQuestion] = useState<string | null>(null);
  const resumeQuestionRef = useRef<string | null>(null);
  const [configured, setConfigured] = useState(true);
  const [isPremium, setIsPremium] = useState(false);
  const [now, setNow] = useState(0);
  const [readAloud, setReadAloud] = useState(true);
  const [voiceRate, setVoiceRate] = useState(0.95);
  const [interviewerVoice, setInterviewerVoice] = useState<InterviewerVoice>("female");
  const [preview, setPreview] = useState(false);
  const [roomPlan, setRoomPlan] = useState<InterviewRoomPlan | null>(null);
  const [continuationSlug, setContinuationSlug] = useState("");
  const [reviewRequested, setReviewRequested] = useState(false);
  const previewRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const planRef = useRef<InterviewRoomPlan | null>(null);
  const devices = useInterviewDevices();
  const { stopCamera, stopMicCheck, requestMicrophone, cancelMicrophoneRequest } = devices;
  const attemptRef = useRef<InterviewAttempt | null>(null);
  const answersRef = useRef<InterviewAnswer[]>([]);
  const questionIndexRef = useRef(0);
  const clockOffsetRef = useRef(0);
  const savedSignatureRef = useRef("");
  const savePromiseRef = useRef<Promise<void> | null>(null);
  const submitLockRef = useRef(false);
  const actionLockRef = useRef(false);
  const expirySubmittedRef = useRef<string | null>(null);
  const spokenQuestionRef = useRef("");
  const followUpRequestRef = useRef<AbortController | null>(null);
  const speechDeliveryRef = useRef(new Map<string, SpeechDelivery>());

  useEffect(() => () => followUpRequestRef.current?.abort(), []);

  const persistLocal = useCallback((nextAnswers: InterviewAnswer[], index = questionIndexRef.current) => {
    const current = attemptRef.current;
    if (!current || previewRef.current) return;
    try { localStorage.setItem(draftKey(current.id), JSON.stringify({ answers: nextAnswers, questionIndex: index, resumeQuestion: resumeQuestionRef.current ?? undefined })); }
    catch { /* Account autosave remains available when browser storage is disabled. */ }
  }, []);

  const replaceAnswers = useCallback((nextAnswers: InterviewAnswer[]) => {
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    setSaved(false);
    persistLocal(nextAnswers);
  }, [persistLocal]);

  const speech = useInterviewSpeech({ rate: voiceRate, continuousListening: true, answerKey: `${attempt?.id ?? "preview"}:${questionIndex}`, silenceMs: ANSWER_SILENCE_MS, onSilence: () => onSilenceRef.current(), onTranscript: (text) => {
    const current = attemptRef.current;
    // Flush the last recognition result without closing the microphone.
    if (!current || current.status !== "in_progress") return;
    // A late yes/no reply belongs to the confirmation, not to the scored answer.
    if (completionLockRef.current && completingConfirmationRef.current && parseDoneReply(text).done) return;
    if (!awaitingDoneRef.current && questionIndexRef.current > 0 && !resumeQuestionRef.current && !answersRef.current[questionIndexRef.current]?.answer.trim()) {
      const continuation = parsePreviousAnswerInterrupt(text);
      if (continuation !== null) { interruptQuestionRef.current(continuation); return; }
    }
    if (awaitingDoneRef.current) {
      cancelPromptRef.current();
      const reply = parseDoneReply(text);
      awaitingDoneRef.current = false;
      setAwaitingDone(false);
      if (reply.done) { completeAnswerRef.current(); return; }
      text = reply.continuation;
      if (!text) return;
    }
    const index = questionIndexRef.current;
    replaceAnswers(answersRef.current.map((answer, answerIndex) => answerIndex === index
      ? { ...answer, answer: `${answer.answer}${answer.answer ? " " : ""}${text}`.slice(0, 6_000) }
      : answer));
  } });
  const { start: startListening, stop: stopListening, flush: flushListening, stopSpeaking, speak, voiceSupported } = speech;
  const rememberSpeechDelivery = useCallback(() => {
    const currentQuestion = attemptRef.current?.questions[questionIndexRef.current];
    const delivery = typeof speech.getDeliveryHints === "function" ? speech.getDeliveryHints() : speech.deliveryHints;
    if (currentQuestion && delivery?.wordsPerSevenSeconds !== null && delivery?.wordsPerSevenSeconds !== undefined) speechDeliveryRef.current.set(currentQuestion, delivery);
  }, [speech]);
  const stationMetrics = useCallback((snapshot: InterviewAnswer[], includeCurrent = false) => {
    if (includeCurrent) rememberSpeechDelivery();
    const delivery = [...speechDeliveryRef.current.values()];
    const wordsPerSevenSeconds = delivery.reduce((total, item) => total + (item.wordsPerSevenSeconds ?? 0), 0) / Math.max(1, delivery.length);
    return {
      ...getTranscriptHints(snapshot.map((answer) => answer.answer).join(" ")),
      speechSampleCount: delivery.length,
      speechWordsPerSevenSeconds: delivery.length ? Math.round(wordsPerSevenSeconds * 10) / 10 : 0,
      speechFastAnswers: delivery.filter((item) => item.speed === "fast").length,
      speechSlowAnswers: delivery.filter((item) => item.speed === "slow").length,
      speechTranscriptionWarnings: delivery.filter((item) => item.manyTranscriptionErrors).length,
      speechFluencyWarnings: delivery.filter((item) => item.manyPausesOrRepetitions).length,
    };
  }, [rememberSpeechDelivery]);

  const applyResponse = useCallback((response: SessionResponse, restore = false) => {
    if (response.serverNow) clockOffsetRef.current = Date.parse(response.serverNow) - Date.now();
    setNow(Date.now() + clockOffsetRef.current);
    if (response.configured !== undefined) setConfigured(response.configured);
    if (response.isPremium !== undefined) setIsPremium(response.isPremium);
    const next = response.attempt;
    const previous = attemptRef.current;
    const changed = next?.id !== previous?.id;
    const questionsChanged = Boolean(next && !changed && JSON.stringify(next.questions) !== JSON.stringify(previous?.questions));
    attemptRef.current = next;
    setAttempt(next);
    if (!next) return;
    if (!previewRef.current) window.history?.replaceState(null, "", medicForestPublicHref(window.location.pathname, `/medicforest/interview/ai-interviews?attempt=${encodeURIComponent(next.id)}`));
    if (questionsChanged && !restore) {
      // Match by question text: inserting a probe must never shift a candidate's
      // answer onto a different question, including an unsaved typed answer.
      const currentQuestion = previous?.questions[questionIndexRef.current];
      const merged = next.questions.map((question) => ({ question,
        ...(answersRef.current.find((item) => item.question === question) ?? next.answers.find((item) => item.question === question)),
        answer: answersRef.current.find((item) => item.question === question)?.answer
          ?? next.answers.find((item) => item.question === question)?.answer ?? "",
      }));
      const index = Math.max(0, next.questions.indexOf(currentQuestion ?? ""));
      answersRef.current = merged;
      questionIndexRef.current = index;
      setAnswers(merged);
      setQuestionIndex(index);
      setSaved(false);
      if (!previewRef.current) {
        try { localStorage.setItem(draftKey(next.id), JSON.stringify({ answers: merged, questionIndex: index })); }
        catch { /* Account autosave remains available. */ }
      }
    }
    if (changed || restore) {
      speechDeliveryRef.current.clear();
      resumeQuestionRef.current = null;
      let restoredAnswers = next.questions.map((question) => ({ question, answer: "", ...next.answers.find((item) => item.question === question) }));
      let restoredIndex = Math.max(0, Math.min(next.questions.length - 1, next.metrics?.resumeQuestionIndex ?? 0));
      if (next.metrics?.resumePreviousAnswer === 1) resumeQuestionRef.current = next.questions[restoredIndex + 1] ?? null;
      savedSignatureRef.current = JSON.stringify(restoredAnswers);
      if (next.status === "in_progress") {
        try {
          const stored = previewRef.current ? null : localStorage.getItem(draftKey(next.id));
          const draft = stored ? JSON.parse(stored) as LocalDraft : null;
          if (draft && Array.isArray(draft.answers)) {
            restoredAnswers = next.questions.map((question, index) => {
              const localAnswer = draft.answers.find((item) => item?.question === question);
              return { ...restoredAnswers[index], ...localAnswer, question, answer: typeof localAnswer?.answer === "string"
                ? localAnswer.answer.slice(0, 6_000) : restoredAnswers[index].answer };
            });
            const localQuestion = Number.isInteger(draft.questionIndex) ? draft.answers[draft.questionIndex]?.question : undefined;
            restoredIndex = Math.max(0, next.questions.indexOf(localQuestion ?? ""));
            resumeQuestionRef.current = null;
            if (draft.resumeQuestion === next.questions[restoredIndex + 1] && restoredAnswers[restoredIndex]?.answer.trim() && !restoredAnswers[restoredIndex + 1]?.answer.trim()) {
              resumeQuestionRef.current = draft.resumeQuestion ?? null;
            }
          }
        } catch { /* Recover the saved account transcript if the local draft is unavailable. */ }
      }
      answersRef.current = restoredAnswers;
      setResumeQuestion(resumeQuestionRef.current);
      questionIndexRef.current = restoredIndex;
      setAnswers(restoredAnswers);
      setQuestionIndex(restoredIndex);
      setSaved(savedSignatureRef.current === JSON.stringify(restoredAnswers));
      if (!previewRef.current && !planRef.current) {
        try {
          const raw = localStorage.getItem(planKey(next.circuitId));
          const plan = raw ? JSON.parse(raw) as InterviewRoomPlan : null;
          if (plan && Array.isArray(plan.stationSlugs) && plan.stationSlugs.length === next.stationCount && plan.stationSlugs.every((slug) => typeof slug === "string" && findInterviewStation(slug))) {
            planRef.current = plan;
            setRoomPlan(plan);
          }
        } catch { /* A circuit can continue with its default topics if browser storage is unavailable. */ }
      }
      expirySubmittedRef.current = null;
      spokenQuestionRef.current = resumeQuestionRef.current ? `${next.id}:${restoredIndex}` : "";
      awaitingDoneRef.current = false;
      setAwaitingDone(false);
      promptingRef.current = false;
      setPrompting(false);
      setFollowUpNotice("");
    }
    if (next.status !== "in_progress" && !previewRef.current) {
      try { localStorage.removeItem(draftKey(next.id)); } catch { /* Optional browser storage. */ }
    }
  }, []);

  const showError = useCallback((failure: unknown) => {
    if (failure instanceof InterviewRequestError && [401, 403].includes(failure.status)) {
      requestFeatureAccess(failure.status === 403 ? "premium" : "free", "AI interview practice", true);
    }
    setError(failure instanceof Error ? failure.message : "Something went wrong. Please try again.");
    setErrorStatus(failure instanceof InterviewRequestError ? failure.status : 0);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const attemptId = new URLSearchParams(window.location.search).get("attempt");
    requestSession(`/api/interviews/session${attemptId ? `?attempt=${encodeURIComponent(attemptId)}` : initialStationSlug === "why-medicine" ? "?station=why-medicine" : ""}`, "GET", undefined, controller.signal)
      .then((response) => { if (!controller.signal.aborted) applyResponse(response, true); })
      .catch((failure) => { if (!controller.signal.aborted && !(failure instanceof InterviewRequestError && failure.status === 401)) showError(failure); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [applyResponse, showError, initialStationSlug]);

  const paused = Boolean(attempt?.status === "in_progress" && attempt.metrics?.pausedAt);
  const clockDeadline = attempt?.status === "in_progress" && !paused
    ? Date.parse(attempt.startedAt) + (attempt.preparationSeconds + attempt.stationSeconds) * 1000
    : attempt?.nextAvailableAt ? Date.parse(attempt.nextAvailableAt) : 0;
  useEffect(() => {
    if (clockDeadline <= Date.now() + clockOffsetRef.current) return;
    const timer = window.setInterval(() => {
      const currentTime = Date.now() + clockOffsetRef.current;
      setNow(currentTime);
      if (currentTime >= clockDeadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockDeadline]);

  const saveDraft = useCallback(async () => {
    // Every waiter must recheck the lock: several events can queue behind the
    // same request. A failed earlier save must not prevent saving the latest text.
    while (savePromiseRef.current) await savePromiseRef.current.catch(() => {});
    const current = attemptRef.current;
    if (!current || current.status !== "in_progress" || current.metrics?.pausedAt || previewRef.current) return;
    const snapshot = answersRef.current;
    const signature = JSON.stringify(snapshot);
    if (signature === savedSignatureRef.current) return;
    const pending = requestSession("/api/interviews/session", "PATCH", {
      attemptId: current.id, answers: snapshot,
      metrics: stationMetrics(snapshot),
    }).then((response) => {
      savedSignatureRef.current = signature;
      if (attemptRef.current?.id === current.id) {
        applyResponse(response);
        setSaved(JSON.stringify(answersRef.current) === signature);
        setSaveWarning("");
      }
    });
    savePromiseRef.current = pending;
    try { await pending; }
    finally { if (savePromiseRef.current === pending) savePromiseRef.current = null; }
  }, [applyResponse, stationMetrics]);

  const saveDraftRef = useRef(saveDraft);
  useEffect(() => { saveDraftRef.current = saveDraft; }, [saveDraft]);
  useEffect(() => {
    if (attempt?.status !== "in_progress" || paused || preview) return;
    const timer = window.setInterval(() => {
      if (submitLockRef.current || actionLockRef.current || followUpRequestRef.current) return;
      void saveDraftRef.current().catch(() => setSaveWarning("Account autosave is temporarily unavailable. Keep this page open and retry saving; a browser draft is also kept where storage is available."));
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [attempt?.id, attempt?.status, paused, preview]);

  useEffect(() => {
    if (attempt?.status !== "in_progress" || paused) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => { if (attemptRef.current?.metrics?.pausedAt) return; event.preventDefault(); event.returnValue = ""; };
    const handleVisibility = () => {
      setNow(Date.now() + clockOffsetRef.current);
      if (document.hidden) {
        setMicWanted(false);
        promptingRef.current = false;
        setPrompting(false);
        cancelMicrophoneRequest();
        stopSpeaking();
        void stopListening().then(() => saveDraft()).catch(() => setSaveWarning("Your browser draft is kept. Retry account saving when you return to this tab."));
      }
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [attempt?.status, paused, saveDraft, stopListening, stopSpeaking, cancelMicrophoneRequest]);

  const finishStation = useCallback(async () => {
    const current = attemptRef.current;
    if (!current || submitLockRef.current || actionLockRef.current) return;
    submitLockRef.current = true;
    setMicWanted(false);
    followUpRequestRef.current?.abort();
    setBusy("Saving your station…");
    setReviewRequested(true);
    setError("");
    setErrorStatus(0);
    try {
      cancelMicrophoneRequest();
      stopSpeaking();
      await stopListening();
      stopCamera();
      stopMicCheck();
      if (previewRef.current) {
        applyResponse({ attempt: { ...current, status: "submitted", completedAt: new Date().toISOString(), answers: answersRef.current, feedback: null, metrics: stationMetrics(answersRef.current, true), nextAvailableAt: null } });
        return;
      }
      while (savePromiseRef.current) await savePromiseRef.current.catch(() => {});
      const response = await requestSession("/api/interviews/session", "PATCH", {
        attemptId: current.id, answers: answersRef.current, finish: true,
        metrics: stationMetrics(answersRef.current, true),
      });
      applyResponse(response, true);
      setSaveWarning(response.usedSavedAnswers ? "The answer window had closed. This review shows the last answers saved to your account." : "");
    } catch (failure) {
      showError(failure);
      // A timed-out finish may still have saved. Keep the browser draft unless
      // the server confirms that the attempt is locked and ready to review.
      try {
        const latest = await requestSession(`/api/interviews/session?attempt=${encodeURIComponent(current.id)}`);
        if (latest.attempt && latest.attempt.status !== "in_progress") {
          applyResponse(latest, true);
          setError("");
        }
      } catch { /* Keep the local transcript available so the user can retry saving. */ }
    } finally { submitLockRef.current = false; setBusy(""); }
  }, [applyResponse, showError, stopListening, stopSpeaking, stopCamera, stopMicCheck, cancelMicrophoneRequest, stationMetrics]);

  const generateFeedback = async () => {
    const current = attemptRef.current;
    if (!current || current.status === "in_progress" || actionLockRef.current || submitLockRef.current) return;
    submitLockRef.current = true;
    setBusy("Preparing your feedback…");
    setError("");
    setErrorStatus(0);
    try {
      if (previewRef.current) {
        applyResponse({ attempt: { ...current, status: "completed", feedback: platform === "dentistry" ? { ...previewInterviewFeedback, summary: "This is an example report showing how feedback is presented. It does not assess your answer.", strengths: [], weaknesses: [], improvements: [], rubric: [] } : previewInterviewFeedback } });
        return;
      }
      if (current.status === "grading") {
        const latest = await requestSession(`/api/interviews/session?attempt=${encodeURIComponent(current.id)}`);
        applyResponse(latest);
        if (!latest.attempt || latest.attempt.status === "completed") {
          setSaveWarning("");
          return;
        }
        // The server's atomic claim rejects fresh grading and reclaims stale work.
        // Refreshing alone would leave an interrupted request stuck forever.
      }
      applyResponse(await requestSession("/api/interviews/feedback", "POST", { attemptId: current.id }));
      setSaveWarning("");
    } catch (failure) {
      showError(failure);
      try {
        const latest = await requestSession(`/api/interviews/session?attempt=${encodeURIComponent(current.id)}`);
        applyResponse(latest);
        if (latest.attempt?.feedback) setError("");
      } catch { /* The review stays available if feedback cannot be loaded. */ }
    } finally { submitLockRef.current = false; setBusy(""); }
  };

  const preparationEnd = attempt ? Date.parse(attempt.startedAt) + attempt.preparationSeconds * 1000 : 0;
  const stationEnd = preparationEnd + (attempt?.stationSeconds ?? 0) * 1000;
  const preparing = Boolean(attempt?.status === "in_progress" && !paused && now < preparationEnd);
  const expired = Boolean(attempt && !paused && now >= stationEnd);
  const reviewing = Boolean(attempt && (reviewRequested || attempt.status !== "in_progress" || expired));
  const active = attempt?.status === "in_progress" && !paused && !reviewing && !preparing && !expired && !busy && !followUpBusy;
  const secondsRemaining = Math.max(0, Math.ceil(((preparing ? preparationEnd : stationEnd) - now) / 1000));
  const breakRemaining = attempt?.nextAvailableAt ? Math.max(0, Math.ceil((Date.parse(attempt.nextAvailableAt) - now) / 1000)) : 0;
  const question = attempt?.questions[questionIndex] ?? "";
  const canAddToPreviousAnswer = Boolean(active && questionIndex > 0 && !resumeQuestion && !awaitingDone
    && !answers[questionIndex]?.answer.trim() && answers[questionIndex - 1]?.answer.trim());
  const recordedQuestionAudioSrc = getInterviewQuestionAudioSrc(attempt?.questionIds?.[questionIndex], question, interviewerVoice);
  const originalQuestions: readonly string[] = useMemo(() => attempt
    ? attempt.questionIds?.some(Boolean)
      ? attempt.questions.filter((_, index) => Boolean(attempt.questionIds?.[index]))
      : findInterviewStation(attempt.stationSlug)?.questions ?? []
    : [], [attempt]);
  const followingQuestion = attempt?.questions[questionIndex + 1];
  const followUpAvailable = probingPreferenceLoaded && probingEnabled && !preview && secondsRemaining >= 45
    && Boolean(attempt && followUpsEnabled(attempt.stationSlug)) && originalQuestions.includes(question)
    && (attempt?.questions.length ?? 0) - originalQuestions.length < 3
    && (!followingQuestion || originalQuestions.includes(followingQuestion));
  const questionAudioSrc = recordedQuestionAudioSrc ?? (!preview && attempt && followUpsEnabled(attempt.stationSlug) && !originalQuestions.includes(question)
    ? interviewApiHref(`/api/interviews/speech?attempt=${encodeURIComponent(attempt.id)}&question=${questionIndex}&voice=${interviewerVoice}`, platform)
    : undefined);
  const microphoneRoomId = !loading && attempt?.status === "in_progress" && !paused && !reviewing ? attempt.id : null;

  useEffect(() => {
    if (!microphoneRoomId) return;
    let cancelled = false;
    const permission = devices.microphonePermission === "granted" ? Promise.resolve(true) : requestMicrophone();
    void permission.then((permitted) => {
      if (cancelled || document.hidden || attemptRef.current?.id !== microphoneRoomId) return;
      setEntryReady(microphoneRoomId);
      setMicWanted(permitted);
    });
    return () => { cancelled = true; cancelMicrophoneRequest(); };
    // Permission changes belong to this single entry request, not a new prompt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [microphoneRoomId, requestMicrophone, cancelMicrophoneRequest]);

  const toggleMicrophone = async () => {
    if ((micWanted && !speech.error) || speech.listening) { setMicWanted(false); await stopListening(); return; }
    if (!active || actionLockRef.current || submitLockRef.current || !speech.supported) return;
    const current = attemptRef.current;
    const index = questionIndexRef.current;
    if (!current) return;
    const permitted = devices.microphonePermission === "granted" || await requestMicrophone();
    const deadline = Date.parse(current.startedAt) + (current.preparationSeconds + current.stationSeconds) * 1000;
    if (!permitted || attemptRef.current?.id !== current.id || attemptRef.current.status !== "in_progress"
      || questionIndexRef.current !== index || actionLockRef.current || submitLockRef.current || document.hidden
      || Date.now() + clockOffsetRef.current >= deadline) return;
    setMicWanted(true);
    if (!promptingRef.current && !speech.speaking) speech.start();
  };

  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress" || !expired || expirySubmittedRef.current === attempt.id || submitLockRef.current || actionLockRef.current) return;
    expirySubmittedRef.current = attempt.id;
    void finishStation();
  }, [attempt, expired, now, finishStation]);

  useEffect(() => {
    if (!attempt || !active || entryReady !== attempt.id || !question) return;
    const key = `${attempt.id}:${questionIndex}`;
    if (spokenQuestionRef.current === key) return;
    spokenQuestionRef.current = key;
    const transition = attempt.stationSlug === "panel-interview" ? panelQuestionTransition(questionIndex, attempt.questions.length, attempt.questionIds?.[questionIndex] ?? "") : questionTransition(questionIndex, !originalQuestions.includes(question));
    if (transition) replaceAnswers(answersRef.current.map((answer) => answer.question === question ? { ...answer, interviewerIntro: transition } : answer));
    if (!readAloud || !voiceSupported) return;
    promptingRef.current = true;
    const finishPrompt = () => {
      if (spokenQuestionRef.current !== key) return;
      promptingRef.current = false;
      setPrompting(false);
    };
    if (transition) {
      void speak(transition, () => {
        if (spokenQuestionRef.current === key) void speak(question, finishPrompt, questionAudioSrc);
      }, getInterviewQuestionAudioSrc(null, transition, interviewerVoice));
    } else {
      void speak(question, finishPrompt, questionAudioSrc);
    }
  }, [attempt, active, entryReady, question, questionIndex, questionAudioSrc, readAloud, speak, voiceSupported, originalQuestions, replaceAnswers, interviewerVoice, micWanted]);

  useEffect(() => {
    if (!active || !micWanted || promptingRef.current || speech.speaking || speech.listening || (speech.error && !speech.error.startsWith("Read-aloud")) || document.hidden
      || actionLockRef.current || submitLockRef.current || completionLockRef.current || spokenQuestionRef.current !== `${attempt?.id}:${questionIndex}`) return;
    startListening();
  }, [active, micWanted, prompting, speech.speaking, speech.listening, speech.error, startListening, questionIndex, attempt?.id, awaitingDone, entryReady]);

  const startAttempt = async (options: StartOptions, asPreview = previewRef.current, plan = planRef.current) => {
    if (actionLockRef.current || submitLockRef.current) return;
    if (!requestFeatureAccess(asPreview ? "free" : options.mode === "free" ? "trial" : "premium", "AI interview practice")) return;
    actionLockRef.current = true;
    setBusy("Opening your Med interview…");
    setError("");
    setErrorStatus(0);
    setSaveWarning("");
    try {
      cancelMicrophoneRequest();
      stopMicCheck();
      // Invoke getUserMedia during the Start button gesture, before any await.
      // This also avoids consuming a fresh station's time in a permission prompt.
      const microphone = requestMicrophone();
      speech.stopSpeaking();
      await speech.stop();
      await microphone;
      if (!mountedRef.current || document.hidden) return;
      previewRef.current = asPreview;
      setPreview(asPreview);
      if (asPreview && plan) {
        planRef.current = plan;
        setRoomPlan(plan);
        clockOffsetRef.current = 0;
        const station = findInterviewStation(options.stationSlug ?? plan.stationSlugs[0])!;
        const panelQuestions = station.slug === "panel-interview" ? selectPanelQuestions(plan.stationSeconds, crypto.randomUUID()) : [];
        applyResponse({ attempt: {
          platform, id: `preview-${crypto.randomUUID()}`, mode: plan.mode, universitySlug: plan.universitySlug ?? null,
          stationSlug: station.slug, title: station.lobbyTitle, status: "in_progress", startedAt: new Date().toISOString(), completedAt: null,
          preparationSeconds: 0, stationSeconds: plan.stationSeconds, breakSeconds: 0,
          stationIndex: options.stationIndex ?? 0, stationCount: plan.stationSlugs.length,
          questions: plan.mode === "free" ? [WHY_MEDICINE_PROMPT] : panelQuestions.length ? panelQuestions.map(question => question.text) : [...station.questions],
          questionIds: plan.mode === "free" ? [WHY_MEDICINE_QUESTION_ID] : panelQuestions.length ? panelQuestions.map(question => question.id) : undefined,
          answers: [], feedback: null, metrics: {}, nextAvailableAt: null,
          circuitId: options.circuitId ?? `preview-${crypto.randomUUID()}`,
        } }, true);
        setReviewRequested(false);
      } else {
        const response = await requestSession("/api/interviews/session", "POST", options);
        if (response.attempt?.mode === "free") window.dispatchEvent(new Event("medicforest:entitlements-changed"));
        const resumed = response.attempt;
        if (resumed?.mode === "station" && plan?.mode === "free" && resumed.stationSlug === "why-medicine") plan = { ...plan, mode: "station" };
        const matchesPlan = resumed && plan && resumed.circuitId === options.circuitId && resumed.stationSlug === options.stationSlug && resumed.stationCount === plan.stationSlugs.length && resumed.mode === plan.mode && resumed.universitySlug === (plan.universitySlug ?? null);
        if (resumed && matchesPlan) {
          planRef.current = plan;
          setRoomPlan(plan);
          try { localStorage.setItem(planKey(resumed.circuitId), JSON.stringify(plan)); }
          catch { setSaveWarning("Your station selection is kept for this visit. Browser storage is unavailable, so return to setup if you reload before the next station."); }
        } else if (resumed && plan) {
          planRef.current = null;
          setRoomPlan(null);
          setSaveWarning("You already had an active Med interview, so we’ve resumed it with its saved settings.");
        }
        applyResponse(response, true);
        setReviewRequested(false);
      }
    } catch (failure) { showError(failure); }
    finally { actionLockRef.current = false; setBusy(""); setNow(Date.now() + clockOffsetRef.current); }
  };

  const moveQuestion = async (index: number) => {
    if (!active || actionLockRef.current || !attempt || index !== questionIndexRef.current + 1 || index >= attempt.questions.length) return;
    actionLockRef.current = true;
    try {
      speech.stopSpeaking();
      await stopListening();
      questionIndexRef.current = index;
      setQuestionIndex(index);
      setFollowUpNotice("");
      persistLocal(answersRef.current, index);
      // The next answer and station deadline stay responsive while the previous
      // transcript is saved. saveDraft serialises writes before final grading.
      void saveDraft().catch(() => setSaveWarning("Your answer is kept in this browser. Account autosave will retry shortly."));
    } catch { setSaveWarning("Your answer is kept in this browser. Account autosave will retry shortly."); }
    finally { actionLockRef.current = false; setNow(Date.now() + clockOffsetRef.current); }
  };

  const interruptQuestion = async (continuation = "") => {
    const current = attemptRef.current;
    const interruptedIndex = questionIndexRef.current;
    if (!current || !active || interruptedIndex <= 0 || resumeQuestionRef.current || awaitingDoneRef.current
      || answersRef.current[interruptedIndex]?.answer.trim() || !answersRef.current[interruptedIndex - 1]?.answer.trim()
      || actionLockRef.current || completionLockRef.current || submitLockRef.current) return;
    actionLockRef.current = true;
    // Stop the new question before changing the answer destination. Its saved
    // text is replayed after the candidate finishes adding to the previous turn.
    resumeQuestionRef.current = current.questions[interruptedIndex];
    const previousIndex = interruptedIndex - 1;
    questionIndexRef.current = previousIndex;
    spokenQuestionRef.current = `${current.id}:${previousIndex}`;
    stopSpeaking();
    promptingRef.current = false;
    setPrompting(false);
    try {
      if (!mountedRef.current || attemptRef.current?.id !== current.id || attemptRef.current.status !== "in_progress" || submitLockRef.current) return;
      setQuestionIndex(previousIndex);
      setResumeQuestion(resumeQuestionRef.current);
      if (continuation) replaceAnswers(answersRef.current.map((answer, index) => index === previousIndex
        ? { ...answer, answer: `${answer.answer} ${continuation}`.slice(0, 6_000) } : answer));
      persistLocal(answersRef.current, previousIndex);
      setFollowUpNotice("");
      void saveDraft().catch(() => setSaveWarning("Your addition is kept in this browser. Account autosave will retry shortly."));
    } finally { actionLockRef.current = false; }
  };

  const askFollowUp = async () => {
    const current = attemptRef.current;
    if (!current || !active || !followUpAvailable || followUpRequestRef.current || actionLockRef.current || submitLockRef.current) return;
    const sourceQuestion = current.questions[questionIndexRef.current];
    const controller = new AbortController();
    followUpRequestRef.current = controller;
    setFollowUpBusy(true);
    setFollowUpNotice("");
    try {
      cancelMicrophoneRequest();
      stopSpeaking();
      await flushListening();
      const answer = answersRef.current.find((item) => item.question === sourceQuestion)?.answer ?? "";
      if (getTranscriptHints(answer).wordCount < 20) return false;
      await saveDraft();
      if (controller.signal.aborted) return;
      const response = await requestSession("/api/interviews/follow-up", "POST", { attemptId: current.id, question: sourceQuestion }, controller.signal);
      if (controller.signal.aborted || attemptRef.current?.id !== current.id || attemptRef.current.status !== "in_progress" || submitLockRef.current) return;
      await stopListening();
      if (controller.signal.aborted || attemptRef.current?.id !== current.id || attemptRef.current.status !== "in_progress" || submitLockRef.current) return;
      applyResponse(response);
      const index = response.attempt?.questions.indexOf(response.followUp ?? "") ?? -1;
      if (index >= 0) {
        questionIndexRef.current = index;
        setQuestionIndex(index);
        persistLocal(answersRef.current, index);
      }
      setFollowUpNotice(response.source === "practice"
        ? "AI is unavailable, so this is a guided practice follow-up. Your answer has been saved."
        : "A follow-up on your answer.");
      return index >= 0;
    } catch (failure) {
      if (!controller.signal.aborted) setFollowUpNotice(failure instanceof Error ? failure.message : "A follow-up could not be prepared. You can continue with the station questions.");
    } finally {
      if (followUpRequestRef.current === controller) {
        followUpRequestRef.current = null;
        setFollowUpBusy(false);
      }
    }
  };

  const requestDone = async () => {
    if (!active || awaitingDoneRef.current || confirmationPendingRef.current || completionLockRef.current || promptingRef.current || document.hidden) return;
    const currentId = attemptRef.current?.id;
    const index = questionIndexRef.current;
    confirmationPendingRef.current = true;
    try {
      await flushListening(); // Commit pending answer words before yes/no confirmation.
      if (submitLockRef.current || attemptRef.current?.id !== currentId || attemptRef.current?.status !== "in_progress" || questionIndexRef.current !== index) return;
      if (!answersRef.current[index]?.answer.trim()) return;
      awaitingDoneRef.current = true;
      setAwaitingDone(true);
      if (readAloud && voiceSupported) {
        promptingRef.current = true;
        setPrompting(true);
        replaceAnswers(answersRef.current.map((answer, answerIndex) => answerIndex === index ? { ...answer, interviewerPrompts: [...(answer.interviewerPrompts ?? []), { text: DONE_PROMPT, answerOffset: answer.answer.length }].slice(0, 12) } : answer));
        void speak(DONE_PROMPT, () => { promptingRef.current = false; setPrompting(false); }, getInterviewQuestionAudioSrc(null, DONE_PROMPT, interviewerVoice));
      }
    } finally { confirmationPendingRef.current = false; }
  };

  const completeAnswer = async () => {
    if (!active || completionLockRef.current || actionLockRef.current || submitLockRef.current) return;
    completionLockRef.current = true;
    completingConfirmationRef.current = awaitingDoneRef.current;
    awaitingDoneRef.current = false;
    setAwaitingDone(false);
    promptingRef.current = false;
    setPrompting(false);
    try {
      rememberSpeechDelivery();
      stopSpeaking();
      await flushListening();
      const pendingQuestion = resumeQuestionRef.current;
      if (pendingQuestion) {
        resumeQuestionRef.current = null;
        setResumeQuestion(null);
        await moveQuestion(attemptRef.current?.questions.indexOf(pendingQuestion) ?? -1);
        return;
      }
      if (await askFollowUp()) return;
      if (questionIndexRef.current + 1 < (attemptRef.current?.questions.length ?? 0)) await moveQuestion(questionIndexRef.current + 1);
      else await finishStation();
    } finally { completingConfirmationRef.current = false; completionLockRef.current = false; }
  };

  const keepAnswering = () => {
    awaitingDoneRef.current = false;
    setAwaitingDone(false);
    stopSpeaking();
    promptingRef.current = false;
    setPrompting(false);
  };
  useEffect(() => {
    onSilenceRef.current = () => {
      if (!micWanted) return;
      // Some browsers leave even a short yes/no reply as interim text.
      // Flush it after the pause so confirmation never needs a button click.
      if (awaitingDoneRef.current) void flushListening();
      else void requestDone();
    };
    completeAnswerRef.current = () => { void completeAnswer(); };
    cancelPromptRef.current = () => { stopSpeaking(); promptingRef.current = false; setPrompting(false); };
    interruptQuestionRef.current = (continuation) => { void interruptQuestion(continuation); };
  });

  const saveAndExit = async () => {
    const current = attemptRef.current;
    if (!current || previewRef.current || actionLockRef.current || submitLockRef.current) return;
    actionLockRef.current = true;
    followUpRequestRef.current?.abort();
    setBusy("Saving your interview...");
    try {
      cancelMicrophoneRequest();
      await speech.stop();
      speech.stopSpeaking();
      setMicWanted(false);
      while (savePromiseRef.current) await savePromiseRef.current.catch(() => {});
      const snapshot = answersRef.current;
      const response = await requestSession("/api/interviews/session", "PATCH", {
        attemptId: current.id, action: "pause", answers: snapshot, metrics: stationMetrics(snapshot, true),
        questionIndex: questionIndexRef.current, resumePreviousAnswer: Boolean(resumeQuestionRef.current),
      });
      applyResponse(response);
      stopCamera();
      stopMicCheck();
      window.location.assign(medicForestPublicHref(window.location.pathname, "/medicforest/interview/progress"));
    } catch (failure) { showError(failure); }
    finally { actionLockRef.current = false; setBusy(""); }
  };

  const resumeAttempt = async () => {
    if (!attempt || actionLockRef.current || submitLockRef.current) return;
    actionLockRef.current = true;
    setBusy("Resuming your interview...");
    try {
      const response = await requestSession("/api/interviews/session", "PATCH", { attemptId: attempt.id, action: "resume", answers: [] });
      applyResponse(response, true);
      setReviewRequested(false);
      spokenQuestionRef.current = "";
    } catch (failure) { showError(failure); }
    finally { actionLockRef.current = false; setBusy(""); }
  };

  const leaveAttempt = async () => {
    if (!attempt || actionLockRef.current || submitLockRef.current) return;
    actionLockRef.current = true;
    followUpRequestRef.current?.abort();
    setBusy("Closing this station…");
    try {
      cancelMicrophoneRequest();
      await speech.stop();
      speech.stopSpeaking();
      if (savePromiseRef.current) await savePromiseRef.current.catch(() => {});
      stopCamera();
      stopMicCheck();
      if (attempt.status === "in_progress" && !previewRef.current) {
        // Keep the final typed and spoken words before closing this attempt.
        await saveDraft();
        await requestSession("/api/interviews/session", "DELETE", { attemptId: attempt.id });
      }
      if (!previewRef.current) {
        try { localStorage.removeItem(draftKey(attempt.id)); localStorage.removeItem(planKey(attempt.circuitId)); } catch { /* Optional browser storage. */ }
      }
      attemptRef.current = null;
      setAttempt(null);
      window.history?.replaceState(null, "", medicForestPublicHref(window.location.pathname, "/medicforest/interview/ai-interviews"));
      setReviewRequested(false);
      setError("");
      setErrorStatus(0);
      setSaveWarning("");
      previewRef.current = false;
      setPreview(false);
      planRef.current = null;
    } catch (failure) { showError(failure); }
    finally { actionLockRef.current = false; setBusy(""); }
  };

  const hints = useMemo(() => getTranscriptHints(answers.map((answer) => answer.answer).join(" ")), [answers]);
  const setVoiceEnabled = (enabled: boolean) => {
    setReadAloud(enabled);
    if (!enabled) { speech.stopSpeaking(); promptingRef.current = false; setPrompting(false); }
    else spokenQuestionRef.current = "";
  };
  const beginRoom = (plan: InterviewRoomPlan, asPreview: boolean) => {
    if (actionLockRef.current || submitLockRef.current) return;
    planRef.current = plan;
    setRoomPlan(plan);
    void startAttempt({ mode: plan.mode, universitySlug: plan.universitySlug, stationSlug: plan.stationSlugs[0], stationCount: plan.stationSlugs.length, circuitId: crypto.randomUUID() }, asPreview, plan);
  };
  const nextStation = () => {
    if (!attempt) return;
    const stationSlug = roomPlan?.stationSlugs[attempt.stationIndex + 1] ?? (continuationSlug || interviewStations[(attempt.stationIndex + 1) % interviewStations.length].slug);
    void startAttempt({ mode: attempt.mode, universitySlug: attempt.universitySlug ?? undefined, circuitId: attempt.circuitId, stationIndex: attempt.stationIndex + 1, stationSlug, stationCount: roomPlan?.stationSlugs.length });
    setContinuationSlug("");
  };
  const retryStation = () => {
    if (!attempt || attempt.status === "in_progress" || actionLockRef.current || submitLockRef.current) return;
    const challenge = attempt.stationSlug === "why-medicine" && (attempt.mode === "free" || (attempt.questions.length === 1 && attempt.questions[0] === WHY_MEDICINE_PROMPT));
    const plan: InterviewRoomPlan = {
      mode: challenge ? "free" : attempt.mode, universitySlug: attempt.universitySlug ?? undefined,
      stationSlugs: [attempt.stationSlug], preparationSeconds: attempt.preparationSeconds,
      stationSeconds: challenge ? WHY_MEDICINE_SECONDS : attempt.stationSeconds, breakSeconds: attempt.breakSeconds,
    };
    // Keep the current circuit plan intact if opening the retry fails.
    void startAttempt({ mode: plan.mode, universitySlug: plan.universitySlug, stationSlug: attempt.stationSlug, stationCount: 1, circuitId: crypto.randomUUID() }, previewRef.current, plan);
  };
  const step = !attempt ? 0 : reviewing ? 2 : 1;

  return <div className={styles.experience}>
    <nav aria-label="Med Interview steps" className={styles.steps}>
      <span data-active={step === 0} aria-current={step === 0 ? "step" : undefined}><span>01</span> Make it yours</span><i aria-hidden="true" />
      <span data-active={step === 1} aria-current={step === 1 ? "step" : undefined}><span>02</span> Your Med interview</span><i aria-hidden="true" />
      <span data-active={step === 2} aria-current={step === 2 ? "step" : undefined}><span>03</span> Reflect & grow</span>
    </nav>
    {error && <div role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
      <p>{error}</p>
      {errorStatus === 401 && <Link href="/medicforest/account" className="mt-2 inline-block font-bold underline">Sign in to start your scored Med interview</Link>}
      {errorStatus === 403 && <Link href="/medicforest/pricing" className="mt-2 inline-block font-bold underline">View membership options</Link>}
    </div>}
    {!configured && !preview && !reviewing && <p role="status" className={styles.previewBanner}>AI feedback is paused. Timed practice and saved answers are available.</p>}
    {!reviewing && (!attempt || followUpsEnabled(attempt.stationSlug)) && <div className={`${styles.probingSettings} mb-4 rounded-xl border border-[#d9e6e1] bg-white p-4 text-sm text-[#415b61]`}>
      <label className="flex items-center gap-3 font-semibold"><input type="checkbox" style={{ accentColor: "#b45142" }} checked={probingEnabled} disabled={followUpBusy} onChange={(event) => setProbingPreference(event.target.checked)} />Automatic follow-up questions</label>
      <p className="mt-2">{attempt ? "Ethics only · One probe per main answer · Up to three." : "For ethics stations only, the interviewer can ask one brief follow-up based on each main answer. Up to three per station. Your choice is remembered on this device."}</p>
    </div>}
    {loading ? <div className={styles.statusCard}><Loader2 size={19} className="animate-spin" /> Getting your {platform === "dentistry" ? "dentistry" : "Med"} interview space ready…</div> : !attempt ? <AIInterviewSetup
      initialUniversitySlug={initialUniversitySlug} initialStationSlug={initialStationSlug} initialPlan={roomPlan} initialMockCircuit={initialMockCircuit}
      devices={devices} readAloud={readAloud} setReadAloud={setVoiceEnabled} voiceRate={voiceRate} setVoiceRate={setVoiceRate}
      interviewerVoice={interviewerVoice} setInterviewerVoice={setInterviewerVoice}
      voiceSupported={speech.voiceSupported} speaking={speech.speaking} onStopVoice={speech.stopSpeaking} onTestVoice={() => { devices.stopMicCheck(); if (speech.speaking) speech.stopSpeaking(); else {
        const sample = platform === "dentistry" ? "Why do you want to study dentistry?" : "What has influenced your decision to pursue a career in medicine?";
        void speech.speak(sample, undefined, getInterviewQuestionAudioSrc(platform === "dentistry" ? "dq-01-001" : "iq-01-001-motivation-for-medicine", sample, interviewerVoice));
      } }}
      speechSupported={speech.supported}
      isPremium={isPremium} busy={Boolean(busy)} onStart={beginRoom}
    /> : paused ? <section className={styles.statusCard} aria-label="Paused interview"><div>
      <h2 className="text-xl font-bold">Your interview is saved and paused</h2>
      <p className="mt-3">Your answers and current question are saved. The timer will continue from where you left off.</p>
      <button type="button" className={styles.primaryButton} disabled={Boolean(busy)} onClick={() => void resumeAttempt()}>Resume interview <ArrowRight size={16} /></button>
      <Link href="/medicforest/interview/progress" className="mt-4 block text-sm font-bold underline">Back to Progress</Link>
    </div></section> : reviewing ? <AIInterviewReview key={attempt.id}
      attempt={{ ...attempt, answers }} preview={preview} configured={configured} onRetry={retryStation} onGenerate={() => void generateFeedback()}
      onNext={attempt.stationIndex + 1 < attempt.stationCount && roomPlan && attempt.completedAt ? nextStation : undefined}
      breakRemaining={breakRemaining} busy={Boolean(busy)}
    /> : <>
      {preview && <div className={styles.previewBanner}><Sparkles size={16} /><span><strong>You’re in preview.</strong> Explore the room and sample feedback. This won’t use an attempt or save anything to your account.</span></div>}
      <AIInterviewCall key={attempt.id} attempt={attempt} answers={answers} questionIndex={questionIndex}
        preparing={preparing} expired={expired} active={Boolean(active)} secondsRemaining={secondsRemaining}
        speech={speech} devices={devices} saved={saved} busy={busy} preview={preview} readAloud={readAloud}
        onToggleMicrophone={() => void toggleMicrophone()} setReadAloud={setVoiceEnabled}
        followUpBusy={followUpBusy} followUpNotice={followUpNotice} awaitingDone={awaitingDone} prompting={prompting || speech.speaking} micWanted={micWanted}
        resumingPrevious={Boolean(resumeQuestion)}
        canAddToPreviousAnswer={canAddToPreviousAnswer} onAddToPreviousAnswer={() => void interruptQuestion()}
        onReadQuestion={() => { if (speech.speaking) { stopSpeaking(); promptingRef.current = false; setPrompting(false); } else { promptingRef.current = true; setPrompting(true); void speak(question, () => { promptingRef.current = false; setPrompting(false); }, questionAudioSrc); } }}
        onDone={() => void requestDone()} onConfirmDone={() => void completeAnswer()} onKeepAnswering={keepAnswering}
        onAnswer={(value) => replaceAnswers(answersRef.current.map((answer, index) => index === questionIndex ? { ...answer, answer: value } : answer))}
        onSubmit={() => void finishStation()} onSaveExit={() => void saveAndExit()} onLeave={() => void leaveAttempt()} wordCount={hints.wordCount}
        onSkipPreparation={() => { if (preview) applyResponse({ attempt: { ...attempt, startedAt: new Date(Date.now() - attempt.preparationSeconds * 1000).toISOString() } }); }}
      />
    </>}
    {reviewing && attempt?.completedAt && attempt.stationIndex + 1 < attempt.stationCount && !roomPlan && <section className={styles.joinBar}><div><strong>Continue your circuit</strong><p>Your remaining topic choices aren’t available on this device. Choose a topic for your next station.</p><label className={styles.universityChoice}>Next station<select aria-label="Next station topic" value={continuationSlug || interviewStations[(attempt.stationIndex + 1) % interviewStations.length].slug} onChange={(event) => setContinuationSlug(event.target.value)}>{interviewStations.map((station) => <option key={station.slug} value={station.slug}>{station.title}</option>)}</select></label>{breakRemaining > 0 && <p>Scheduled break is optional now. Continue whenever you feel ready.</p>}</div><button type="button" className={styles.primaryButton} disabled={Boolean(busy)} onClick={nextStation}>Continue to next station <ArrowRight size={16} /></button></section>}
    {reviewing && attempt?.status === "in_progress" && !busy && <div role="status" className={styles.statusCard}><div><strong>Your transcript is still in this browser.</strong><p>Save the finished station before retrying or leaving this page.</p><button type="button" className={styles.primaryButton} onClick={() => void finishStation()}>Retry saving station</button></div></div>}
    {saveWarning && <div role="status" className={styles.previewBanner}><span>{saveWarning}</span>{attempt?.status === "in_progress" && <button type="button" disabled={Boolean(busy)} onClick={() => void saveDraft().catch(showError)}>Retry save</button>}</div>}
    {busy && <div role="status" className={styles.statusCard}><Loader2 size={18} className="animate-spin" />{busy}</div>}
    {!attempt && speech.error && <p role="status" className={styles.deviceError}>{speech.error}</p>}
  </div>;
}

export default AIInterviewRunner;
