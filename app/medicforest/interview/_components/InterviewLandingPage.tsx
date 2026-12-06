import { MEDICINE_QUESTIONS } from "../_data/medicine-bank";
import type { InterviewPlatform } from "@/utils/interviews/platform";
import Link from "@/app/medicforest/_components/MedicForestLink";
import {
  ArrowRight,
  AudioLines,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  CreditCard,
  ExternalLink,
  FileText,
  Mic,
  Phone,
  Sparkles,
  Target,
  VideoOff,
  Zap,
} from "lucide-react";
import { MedicForestLogo } from "../../_components/MedicForestLogo";
import { MedicForestLandingShell } from "../../ucat/_components/MedicForestLandingShell";
import styles from "../../interviews/page.module.css";

function practiceLinks(platform: InterviewPlatform) {
  const dental = platform === "dentistry";
  const bankHref = dental ? "/medicforest/dentistry/interviews/question-bank" : "/medicforest/interview/question-bank";
  return {
    bankHref,
    platformHref: dental ? "/medicforest/dentistry/interviews/dashboard" : "/interviews/dashboard",
    sampleHref: `${bankHref}?question=${dental ? "dq-01-001" : "course-medicine-v1-01"}`,
  };
}

const medicineFeatures = [
  {
    title: `${MEDICINE_QUESTIONS.length} free questions`,
    text: "Practise medicine interview questions across a wide range of topics and station styles.",
    icon: BookOpen,
    tone: "blue",
  },
  {
    title: "Markschemes included",
    text: "Know what makes a strong answer. Review clear marking points after every practice question.",
    icon: FileText,
    tone: "green",
  },
  {
    title: "Realistic AI interviews",
    text: "Go further with natural, timed interviews, live transcripts and structured marking criteria.",
    icon: AudioLines,
    tone: "purple",
  },
  {
    title: "Personalised feedback",
    text: "Understand your strengths, find areas to improve and put your AI Med interview feedback into practice.",
    icon: Target,
    tone: "gold",
  },
];

const steps = [
  {
    title: "Choose",
    text: "Open the free question bank and pick a topic or question. No payment or subscription needed.",
    icon: ClipboardCheck,
  },
  {
    title: "Practise",
    text: "Build your answer in your own words. Speak it aloud or write it down, at your own pace.",
    icon: Mic,
  },
  {
    title: "Improve",
    text: "Review the free markscheme, spot what you missed and make your next answer stronger.",
    icon: BarChart3,
  },
];

function Brand() {
  return <MedicForestLogo className={styles.brandLogo} warm priority />;
}

function Waves() {
  return (
    <svg
      className={styles.waves}
      viewBox="0 0 1440 600"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d={`M-100 ${410 + i * 12} C 220 ${130 + i * 13}, 320 ${740 - i * 9}, 710 ${340 + i * 10} S 1110 ${90 + i * 17}, 1540 ${215 + i * 12}`}
          stroke="currentColor"
          strokeWidth="0.8"
        />
      ))}
    </svg>
  );
}

function PracticeLinks({ platform = "medicine" }: { platform?: InterviewPlatform }) {
  const { bankHref, platformHref } = practiceLinks(platform);
  return (
    <div className={styles.actions}>
      <Link className={styles.primary} href={bankHref}>
        Start free {platform === "dentistry" ? "Dent" : "Med"} interview practice{" "}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
      <Link className={styles.secondary} href={platformHref}>
        Launch platform <ExternalLink size={14} aria-hidden="true" />
      </Link>
    </div>
  );
}

function InterviewPreview({ platform = "medicine" }: { platform?: InterviewPlatform }) {
  const dental = platform === "dentistry";
  return (
    <div className={styles.previewWrap}>
      <div className={styles.preview}>
        <div className={styles.previewBar}>
          <Brand />
          <span className={styles.previewLabel}>Platform preview</span>
        </div>
        <div className={styles.room}>
          <div className={styles.roomHeading}>
            <div>
              <h2>{dental ? "Why dentistry?" : "Background to medicine"}</h2>
              <p>
                Station 1 of {dental ? 5 : 7} <span>&middot;</span> AI {dental ? "Dent" : "Med"} interview
              </p>
            </div>
            <span className={styles.timer}>
              <Clock3 size={14} aria-hidden="true" />
              5:01
            </span>
          </div>
          <div className={styles.roomGrid}>
            <div className={styles.call}>
              <div className={styles.callTiles}>
                <div className={styles.candidateTile}>
                  <div className={styles.audioCircle}>
                    <Mic size={24} strokeWidth={1.3} aria-hidden="true" />
                  </div>
                  <div>
                    <strong>Your answer</strong>
                    <span>
                      Voice practice <VideoOff size={11} aria-hidden="true" />
                    </span>
                  </div>
                </div>
                <div className={styles.aiTile}>
                  <div className={styles.aiCircle}>
                    <AudioLines
                      size={28}
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <strong>AI interviewer</strong>
                    <span>
                      MedicForest <i />
                    </span>
                  </div>
                </div>
              </div>
              <div className={styles.listening}>
                {Array.from({ length: 17 }, (_, i) => (
                  <span key={i} />
                ))}
              </div>
              <p className={styles.callCaption}>
                Space to think. Confidence to answer.
              </p>
              <div className={styles.callControls} aria-hidden="true">
                <span>
                  <Mic size={18} />
                </span>
                <span>
                  <VideoOff size={18} />
                </span>
                <span>
                  <Phone size={18} />
                </span>
              </div>
            </div>
            <div className={styles.transcript}>
              <div className={styles.tabs}>
                <span>
                  <FileText size={11} aria-hidden="true" />
                  Live transcript
                </span>
                <span>Notes</span>
              </div>
              <div className={styles.message}>
                <span className={styles.speaker}>
                  <AudioLines size={13} aria-hidden="true" />
                  AI interviewer
                </span>
                <p>
                  {dental ? "Why do you want to study dentistry?" : MEDICINE_QUESTIONS[0].text}
                </p>
              </div>
              <div className={styles.message}>
                <span className={styles.speaker}>
                  <Mic size={12} aria-hidden="true" />
                  Your answer
                </span>
                <p>
                  My interest developed through volunteering, where I saw how
                  careful listening can make a difference to a patient...
                </p>
              </div>
              <span className={styles.transcriptNote}>
                <span />A conversation, built around you
              </span>
            </div>
          </div>
        </div>
        <div className={styles.previewFooter}>
          <CheckCircle2 size={12} aria-hidden="true" />
          Realistic stations <span>&middot;</span> Structured feedback{" "}
          <span>&middot;</span> Clear next steps
        </div>
      </div>
    </div>
  );
}

export function InterviewLandingPage({ platform = "medicine" }: { platform?: InterviewPlatform }) {
  const dental = platform === "dentistry";
  const subject = dental ? "Dentistry" : "Medicine";
  const shortName = dental ? "Dent" : "Med";
  const questionCount = dental ? "110" : String(MEDICINE_QUESTIONS.length);
  const { sampleHref } = practiceLinks(platform);
  const features = dental ? [
    { ...medicineFeatures[0], title: "110 free questions", text: "Practise dentistry interview questions across 11 topics, from motivation and ethics to access to care." },
    medicineFeatures[1],
    { ...medicineFeatures[2], text: "Practise timed dentistry stations with live transcripts and structured feedback. AI interviews require Premium." },
    { ...medicineFeatures[3], text: "Understand your strengths, find areas to improve and put your dentistry interview feedback into practice." },
  ] : medicineFeatures;
  return (
    <MedicForestLandingShell activeLabel={dental ? "Dent Interviews" : undefined}>
      <div className={styles.page}>
        <section className={styles.hero}>
          <Waves />
          <div className={`${styles.container} ${styles.heroGrid}`}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrowPill}>
                <Sparkles size={15} aria-hidden="true" />
                <span>{subject} interview preparation</span>
              </p>
              <h1>
                {subject} interview practice,
                <br />
                <span>made for you.</span>
              </h1>
              <p className={styles.heroDescription}>
                Realistic practice, clear markschemes and personalised AI
                feedback. Feel more confident at your {dental ? "dental" : "medical"} school
                interviews.
              </p>
              <div className={styles.freePromise}>
                <BookOpen size={20} aria-hidden="true" />
                <p>
                  <strong>
                    {questionCount} FREE {shortName} interview questions with markschemes.
                  </strong>
                  <span>
                    Start practising immediately. Completely free of charge.
                  </span>
                </p>
              </div>
              <PracticeLinks platform={platform} />
              <ul className={styles.heroChecks}>
                {[
                  "Instant access",
                  "Free questions & markschemes",
                  "No payment needed",
                ].map((text) => (
                  <li key={text}>
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
            <InterviewPreview platform={platform} />
          </div>
        </section>

        <section
          id="features"
          className={styles.features}
          aria-label={`${shortName} Interview preparation features`}
        >
          <div className={`${styles.container} ${styles.featureGrid}`}>
            {features.map(({ title, text, icon: Icon, tone }) => (
              <article className={styles.feature} data-tone={tone} key={title}>
                <span className={styles.featureIcon}>
                  <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <h2>{title}</h2>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.how}>
          <div className={styles.container}>
            <div className={styles.sectionHeading}>
              <p className={styles.eyebrow}>
                A clearer path to {shortName} interview success
              </p>
              <h2>How it works</h2>
              <p>
                From your first question to a more confident answer - in
                three free steps.
              </p>
            </div>
            <ol className={styles.steps}>
              {steps.map(({ title, text, icon: Icon }, index) => (
                <li key={title}>
                  <div className={styles.stepIcon}>
                    <span>{index + 1}</span>
                    <Icon size={26} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={styles.freeBank}>
          <div className={`${styles.container} ${styles.bankGrid}`}>
            <div>
              <p className={styles.eyebrow}>
                A strong start. Without the cost.
              </p>
              <h2>
                {questionCount} questions.
                <br />
                One less thing to worry about.
              </h2>
              <p className={styles.bankDescription}>
                Your {shortName} interview preparation starts here. Open the question bank,
                choose a topic and practise with a markscheme to guide you.
              </p>
              <div className={styles.stats}>
                <div>
                  <strong>{questionCount}</strong>
                  <span>Free questions</span>
                </div>
                <div>
                  <strong>&pound;0</strong>
                  <span>With markschemes</span>
                </div>
                <div>
                  <strong>Right now</strong>
                  <span>Start practising</span>
                </div>
              </div>
            </div>
            <article className={styles.questionCard}>
              <div className={styles.questionHeader}>
                <span>TRY YOUR FIRST QUESTION</span>
                <span>FREE</span>
              </div>
              <h3>
                {dental ? "Why do you want to study dentistry?" : MEDICINE_QUESTIONS[0].text}
              </h3>
              <p>{dental ? "Personal & Motivation" : MEDICINE_QUESTIONS[0].category}</p>
              <div className={styles.markingPreview}>
                <span>
                  <ClipboardCheck size={16} aria-hidden="true" />
                  Inside the markscheme
                </span>
                <ul>
                  <li>
                    <Check size={14} aria-hidden="true" />
                    {dental ? "Explain a personal, informed motivation." : "Identify an experience or conversation truthfully."}
                  </li>
                  <li>
                    <Check size={14} aria-hidden="true" />
                    {dental ? "Reflect on experience and what you learnt." : "Explain what it taught you about medical work."}
                  </li>
                  <li>
                    <Check size={14} aria-hidden="true" />
                    {dental ? "Show insight into a career in dentistry." : "Connect the insight to your motivation and next steps."}
                  </li>
                </ul>
              </div>
              <Link href={sampleHref}>
                Practise this question free{" "}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>

        <section className={styles.closing}>
          <Waves />
          <div className={styles.container}>
            <p className={styles.eyebrow}>Ready to practise?</p>
            <h2>Start your free {shortName} interview practice today</h2>
            <p>
              Get immediate access to {questionCount} FREE {shortName} interview questions with
              markschemes.
              <br />
              No subscription. No payment. Just open the bank and start.
            </p>
            <PracticeLinks platform={platform} />
            <ul className={styles.closingChecks}>
              <li>
                <CreditCard size={17} aria-hidden="true" />
                No payment required
              </li>
              <li>
                <Zap size={17} aria-hidden="true" />
                Instant access
              </li>
              <li>
                <ClipboardCheck size={17} aria-hidden="true" />
                Free markschemes included
              </li>
            </ul>
          </div>
        </section>

        <footer className={styles.footer}>
          <div className={styles.container}>
            <Link href="/medicforest">
              <Brand />
            </Link>
            <p>&copy; MedicForest. Prepare with purpose.</p>
            <Link href="/privacy-policy">Privacy</Link>
            <Link href="/terms-and-conditions">Terms</Link>
          </div>
        </footer>
      </div>
    </MedicForestLandingShell>
  );
}
