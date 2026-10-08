import React, { useState, useEffect, useRef } from "react";
import {
  ArrowUp,
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  Plus,
  RotateCcw,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Bookmark,
  BookmarkCheck,
  Mic,
  MicOff,
  Zap,
  History,
  AlertTriangle,
  FileText,
  BookOpen,
  HelpCircle,
  Sparkles,
  RotateCw,
} from "lucide-react";
import { API_BASE, apiFetch } from "../lib/api";
import { FeatureTourPopover, TourStep } from "../components/FeatureTourPopover";
import { formatMatchQuestionMarkdown } from "../lib/matchTableHelper";
import { MathText } from "../lib/MathText";

// ── Original Pariksha AI Animated Celestial Neural Core Logo ─────────────────

function ParikshaAiLogoSvg({ size = 66, isThinking = false }: { size?: number; isThinking?: boolean }) {
  return (
    <div className={`pat-hero-celestial-wrap ${isThinking ? "is-thinking" : ""}`} style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pat-hero-vector-art"
      >
        {/* Outer Gyro Orbit Ring */}
        <circle cx="60" cy="60" r="48" stroke="url(#hero-grad-outer)" strokeWidth="1.4" strokeDasharray="8 6" className="pat-ring-spin-cw" />
        
        {/* Middle Counter-rotating Ellipse Orbit */}
        <ellipse cx="60" cy="60" rx="42" ry="18" stroke="url(#hero-grad-mid1)" strokeWidth="1.4" className="pat-orbit-tilt-1" />
        
        {/* Complementary Ellipse Orbit */}
        <ellipse cx="60" cy="60" rx="18" ry="42" stroke="url(#hero-grad-mid2)" strokeWidth="1.4" className="pat-orbit-tilt-2" />

        {/* Inner Resonator Ring */}
        <circle cx="60" cy="60" r="26" stroke="url(#hero-grad-inner)" strokeWidth="1.2" strokeDasharray="4 4" className="pat-ring-spin-ccw" />

        {/* Central Radiant Intelligence Core Sphere */}
        <circle cx="60" cy="60" r="16" fill="url(#hero-core-radial)" className="pat-core-pulse" />
        <circle cx="60" cy="60" r="11" fill="url(#hero-core-inner-glow)" />
        <circle cx="60" cy="60" r="5" fill="#ffffff" opacity="0.9" />

        {/* Gradients */}
        <defs>
          <linearGradient id="hero-grad-outer" x1="12" y1="12" x2="108" y2="108" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38bdf8" />
            <stop offset="0.5" stopColor="#818cf8" />
            <stop offset="1" stopColor="#c084fc" />
          </linearGradient>
          <linearGradient id="hero-grad-mid1" x1="18" y1="40" x2="102" y2="80" gradientUnits="userSpaceOnUse">
            <stop stopColor="#6366f1" />
            <stop offset="1" stopColor="#ec4899" />
          </linearGradient>
          <linearGradient id="hero-grad-mid2" x1="40" y1="18" x2="80" y2="102" gradientUnits="userSpaceOnUse">
            <stop stopColor="#06b6d4" />
            <stop offset="1" stopColor="#3b82f6" />
          </linearGradient>
          <linearGradient id="hero-grad-inner" x1="34" y1="34" x2="86" y2="86" gradientUnits="userSpaceOnUse">
            <stop stopColor="#a855f7" />
            <stop offset="1" stopColor="#38bdf8" />
          </linearGradient>
          <radialGradient id="hero-core-radial" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(60 60) scale(16)">
            <stop stopColor="#60a5fa" />
            <stop offset="0.7" stopColor="#2563eb" />
            <stop offset="1" stopColor="#1d4ed8" />
          </radialGradient>
          <radialGradient id="hero-core-inner-glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(58 58) scale(11)">
            <stop stopColor="#ffffff" stopOpacity="0.8" />
            <stop offset="0.4" stopColor="#93c5fd" stopOpacity="0.6" />
            <stop offset="1" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

function NeuralCoreSvg({ isThinking = false, size = 22 }: { isThinking?: boolean; size?: number }) {
  return (
    <div className={`pat-neural-svg-wrap ${isThinking ? "is-thinking" : ""}`} style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pat-neural-svg"
      >
        <circle cx="22" cy="22" r="20" stroke="url(#copilot-grad-outer)" strokeWidth="1.2" strokeDasharray="3 3" className="pat-svg-ring-outer" />
        <ellipse cx="22" cy="22" rx="15" ry="7" stroke="url(#copilot-grad-mid)" strokeWidth="1.2" className="pat-svg-orbit-1" />
        <ellipse cx="22" cy="22" rx="7" ry="15" stroke="url(#copilot-grad-mid)" strokeWidth="1.2" className="pat-svg-orbit-2" />
        <circle cx="22" cy="22" r="5.5" fill="url(#copilot-grad-center)" className="pat-svg-center-glow" />
        <circle cx="22" cy="22" r="3" fill="#ffffff" />
        <defs>
          <linearGradient id="copilot-grad-outer" x1="2" y1="2" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38bdf8" />
            <stop offset="1" stopColor="#818cf8" />
          </linearGradient>
          <linearGradient id="copilot-grad-mid" x1="7" y1="7" x2="37" y2="37" gradientUnits="userSpaceOnUse">
            <stop stopColor="#6366f1" />
            <stop offset="1" stopColor="#ec4899" />
          </linearGradient>
          <radialGradient id="copilot-grad-center" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(22 22) scale(6)">
            <stop stopColor="#60a5fa" />
            <stop offset="1" stopColor="#2563eb" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

// ── Commission Scope & Modern Partitioned Topic Pills ────────────────────────

export type TargetCommission = "ALL" | "UPSC" | "TSPSC" | "APPSC";

export interface CommissionScope {
  id: TargetCommission;
  label: string;
  emoji: string;
  shortLabel: string;
  tagline: string;
  badge: string;
}

export const COMMISSION_SCOPES: CommissionScope[] = [
  {
    id: "ALL",
    label: "All Civil Services",
    emoji: "🌐",
    shortLabel: "All Services",
    tagline: "Unified Civil Services Reference Pool (UPSC & All State PSCs)",
    badge: "Unified Reference Pool",
  },
  {
    id: "UPSC",
    label: "UPSC CSE",
    emoji: "🏛️",
    shortLabel: "UPSC CSE",
    tagline: "Standard NCERTs, Laxmikanth Polity, Ramesh Singh Economy, Shankar IAS",
    badge: "National Standard",
  },
  {
    id: "TSPSC",
    label: "TSPSC (Telangana)",
    emoji: "🌾",
    shortLabel: "TSPSC",
    tagline: "Telugu Academy Telangana History & Movement, TS Socio-Economic Outlook",
    badge: "Telangana State Specific",
  },
  {
    id: "APPSC",
    label: "APPSC (Andhra)",
    emoji: "🌊",
    shortLabel: "APPSC",
    tagline: "AP Socio-Economic Survey, AP Reorganisation Act 2014, Telugu Academy",
    badge: "Andhra Pradesh Specific",
  },
];

const AI_COPILOT_TOUR_STEPS: TourStep[] = [
  {
    targetId: "tour-commission-selector",
    badge: "Step 1 of 4: Target Commission",
    title: "Civil Services Exam Scope",
    description: "Switch between UPSC CSE, TSPSC, and APPSC to ground your inquiry in state-specific materials and questions without cross-exam contamination.",
    icon: Sparkles,
  },
  {
    targetId: "tour-mode-selector",
    badge: "Step 2 of 4: Mode Toggle",
    title: "Explainer Mode vs Question Mode",
    description: "Choose Explainer Mode for ready-made revision notes, matrices & examiner traps, or switch to Question Mode to practice real exam MCQs & PYQs.",
    icon: BookOpen,
    hint: "Click Question Mode if you only want questions without long notes!",
  },
  {
    targetId: "tour-input-console",
    badge: "Step 3 of 4: Topic Query",
    title: "Ask Any Civil Services Topic",
    description: "Inquire about any syllabus concept, dynasty, constitutional article, or economic metric (e.g. 'Gupta Empire', 'Article 21', 'FRBM Act'). Press Enter to analyze.",
    icon: FileText,
  },
  {
    targetId: "tour-mic-btn",
    badge: "Step 4 of 4: Voice Input",
    title: "Hands-Free Voice Query",
    description: "Tap the mic icon to speak questions aloud naturally in English or Hindi. Tap 'Listen' on any generated answer for an audio briefing.",
    icon: Mic,
  },
];

// ── Types ───────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  sender: "user" | "agent";
  text: string;
  timestamp: Date;
  bookmarked?: boolean;
  isQuestionMode?: boolean;
  questionIds?: string[];
  queryTopic?: string;
  hasMore?: boolean;
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost_inr?: number;
    cost_paise?: number;
    duration_ms?: number;
    library_verified?: boolean;
  };
}

export interface AICopilotViewProps {
  onBack?: () => void;
  setView?: (view: any) => void;
  defaultCommission?: string;
}

export function AICopilotView({ onBack, setView, defaultCommission }: AICopilotViewProps = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputQuery, setInputQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMoreId, setLoadingMoreId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [chatMode, setChatMode] = useState<"explainer" | "questions">("explainer");
  const [modelEngine, setModelEngine] = useState<"gemini" | "sarvam">(() => {
    try {
      const saved = localStorage.getItem("pariksha_ai_model_engine");
      if (saved && ["gemini", "sarvam"].includes(saved)) {
        return saved as "gemini" | "sarvam";
      }
    } catch {}
    return "gemini";
  });
  const [questionBatchSize, setQuestionBatchSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("pariksha_ai_question_batch");
      if (saved && [5, 10, 15].includes(Number(saved))) return Number(saved);
    } catch {}
    return 5;
  });
  const [targetCommission, setTargetCommission] = useState<TargetCommission>(() => {
    if (defaultCommission && ["UPSC", "TSPSC", "APPSC"].includes(defaultCommission.toUpperCase())) {
      return defaultCommission.toUpperCase() as TargetCommission;
    }
    try {
      const saved = localStorage.getItem("pariksha_ai_commission");
      if (saved && ["ALL", "UPSC", "TSPSC", "APPSC"].includes(saved)) {
        return saved as TargetCommission;
      }
    } catch {}
    return "ALL";
  });
  const [showTour, setShowTour] = useState(false);

  // Auto-pop interactive feature tour ONLY on absolute first visit
  useEffect(() => {
    try {
      const seen =
        localStorage.getItem("pariksha_ai_tour_seen") ||
        localStorage.getItem("pariksha_ai_feature_tour_seen");
      if (!seen) {
        const timer = setTimeout(() => setShowTour(true), 500);
        return () => clearTimeout(timer);
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  const dismissTour = () => {
    try {
      localStorage.setItem("pariksha_ai_tour_seen", "true");
      localStorage.setItem("pariksha_ai_feature_tour_seen", "true");
    } catch {}
    setShowTour(false);
  };

  // Voice Mode states
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-scroll on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Auto-expand textarea height dynamically as user types or pastes text
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      const scrollH = inputRef.current.scrollHeight;
      inputRef.current.style.height = `${Math.min(Math.max(48, scrollH), 220)}px`;
    }
  }, [inputQuery]);

  // Web Speech API initialization
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-IN";

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInputQuery(transcript);
      };

      recognition.onerror = () => {
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const toggleListening = () => {
    if (!recognitionRef.current) {
      alert("Voice speech recognition is not supported in this browser. Please use Chrome or Safari.");
      return;
    }

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
      } catch (e) {
        recognitionRef.current.stop();
        setTimeout(() => recognitionRef.current.start(), 200);
      }
    }
  };

  const handleSendMessage = async (customText?: string) => {
    const query = (customText || inputQuery).trim();
    if (!query || isLoading) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: query,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputQuery("");
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }
    setIsLoading(true);

    try {
      const response = await apiFetch(`${API_BASE}/ai/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query,
          mode: chatMode,
          model_engine: modelEngine,
          question_limit: chatMode === "questions" ? questionBatchSize : 5,
          exclude_ids: chatMode === "questions" && messages.flatMap((m) => m.questionIds || []).length > 0
            ? messages.flatMap((m) => m.questionIds || [])
            : undefined,
          commission: targetCommission === "ALL" ? undefined : targetCommission,
          conversation_history: messages.slice(-4).map((m) => ({
            role: m.sender === "user" ? "user" : "assistant",
            content: m.text,
          })),
        }),
      });

      if (!response.ok) {
        let errDetail = "";
        try {
          const errJson = await response.json();
          errDetail = errJson?.detail || errJson?.message || "";
        } catch {}
        throw new Error(errDetail || `Server error ${response.status}`);
      }

      const data = await response.json();
      const responseText = data.response || "No response generated.";
      const qList = Array.isArray(data.questions) ? data.questions : [];
      const qIds = qList.map((q: any) => String(q.id || q.question_id || "")).filter(Boolean);

      const agentMessage: ChatMessage = {
        id: `agent-${Date.now()}`,
        sender: "agent",
        text: responseText,
        timestamp: new Date(),
        isQuestionMode: chatMode === "questions" && qIds.length > 0,
        questionIds: qIds,
        queryTopic: data.topic || query,
        hasMore: data.has_more ?? (qIds.length >= questionBatchSize),
        model: data.model,
        usage: data.usage,
      };

      setMessages((prev) => [...prev, agentMessage]);

      if (voiceModeActive && window.speechSynthesis) {
        handleSpeak(agentMessage.id, responseText);
      }
    } catch (err: any) {
      const isColdStart =
        err?.message?.includes("502") ||
        err?.message?.includes("504") ||
        err?.message?.includes("Failed to fetch");

      const errNotice = isColdStart
        ? "⏳ **Strategy Engine Waking Up**\nThe AI backend service is warming up from power-save. Please wait 15 seconds and try again."
        : `⚠️ **Strategy Engine Notice:**\n${err?.message || "Search request encountered a temporary timeout."}\n\n*Please try again in a few moments.*`;

      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: "agent",
          text: errNotice,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadMoreQuestions = async (msgId: string, topic: string, existingIds: string[]) => {
    if (loadingMoreId) return;
    setLoadingMoreId(msgId);
    try {
      const response = await apiFetch(`${API_BASE}/ai/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: topic,
          mode: "questions",
          question_limit: questionBatchSize,
          exclude_ids: existingIds,
          commission: targetCommission === "ALL" ? undefined : targetCommission,
        }),
      });

      if (!response.ok) throw new Error("Failed to load more questions");
      const data = await response.json();
      const newQuestions = Array.isArray(data.questions) ? data.questions : [];
      const newIds = newQuestions.map((q: any) => String(q.id || q.question_id || "")).filter(Boolean);

      if (newQuestions.length === 0) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId ? { ...m, hasMore: false } : m
          )
        );
      } else {
        const appendedText = `\n\n---\n\n${data.response || ""}`;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: m.text + appendedText,
                  questionIds: [...(m.questionIds || []), ...newIds],
                  hasMore: data.has_more ?? (newIds.length >= questionBatchSize),
                }
              : m
          )
        );
      }
    } catch (err) {
      console.error("Error loading more questions:", err);
    } finally {
      setLoadingMoreId(null);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleBookmark = (id: string) => {
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === id ? { ...msg, bookmarked: !msg.bookmarked } : msg
      )
    );
  };

  const handleSpeak = (id: string, text: string) => {
    if (!window.speechSynthesis) return;

    if (playingId === id) {
      window.speechSynthesis.cancel();
      setPlayingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const cleanText = text
      .replace(/[#*`|_\-]/g, " ")
      .replace(/\[\d+\]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.onend = () => setPlayingId(null);
    utterance.onerror = () => setPlayingId(null);

    setPlayingId(id);
    window.speechSynthesis.speak(utterance);
  };

  const handleResetSession = () => {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    setPlayingId(null);
    setMessages([]);
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (setView) {
      setView("home");
    } else if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    } else {
      window.location.href = "/";
    }
  };

  // ── SuperKalam-Style Bottom Composer ───────────────────────────────────────
  const renderSuperKalamComposer = () => (
    <div className="pat-sk-composer-wrap">
      {/* Mode Selector Tabs: Explainer Mode vs Question Mode + Question Batch Count */}
      <div className="pat-sk-mode-row">
        <div id="tour-mode-selector" className="pat-sk-mode-selector" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={chatMode === "explainer"}
            onClick={() => setChatMode("explainer")}
            className={`pat-sk-mode-tab ${chatMode === "explainer" ? "is-active" : ""}`}
            title="Explainer Mode: Detailed summary, core thematic notes, matrix & traps"
          >
            <BookOpen size={13} />
            <span>Explainer Mode</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chatMode === "questions"}
            onClick={() => setChatMode("questions")}
            className={`pat-sk-mode-tab ${chatMode === "questions" ? "is-active" : ""}`}
            title="Question Mode: Practice official exam questions from question bank"
          >
            <HelpCircle size={13} />
            <span>Question Mode</span>
          </button>
        </div>

        {/* AI Engine Model Toggle: Gemini 2.5 Flash vs Sarvam 105B */}
        <div className="pat-sk-engine-selector" role="radiogroup" aria-label="Select AI Model">
          <button
            type="button"
            onClick={() => {
              setModelEngine("gemini");
              try {
                localStorage.setItem("pariksha_ai_model_engine", "gemini");
              } catch {}
            }}
            className={`pat-sk-engine-pill ${modelEngine === "gemini" ? "is-selected-gemini" : ""}`}
            title="Google Gemini 2.5 Flash: Ultra fast, lowest token cost (~8 paise/query), grounded on GCP library books"
          >
            <Zap size={11} />
            <span>Gemini 2.5 Flash</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setModelEngine("sarvam");
              try {
                localStorage.setItem("pariksha_ai_model_engine", "sarvam");
              } catch {}
            }}
            className={`pat-sk-engine-pill ${modelEngine === "sarvam" ? "is-selected-sarvam" : ""}`}
            title="Sarvam AI 105B: Sovereign Indic LLM (~32 paise/query)"
          >
            <span>🇮🇳 Sarvam 105B</span>
          </button>
        </div>

        {chatMode === "questions" && (
          <div className="pat-sk-batch-selector" title="Choose number of questions per set">
            <span className="pat-sk-batch-label">Batch:</span>
            {[5, 10, 15].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => {
                  setQuestionBatchSize(count);
                  try {
                    localStorage.setItem("pariksha_ai_question_batch", String(count));
                  } catch {}
                }}
                className={`pat-sk-batch-pill ${questionBatchSize === count ? "is-selected" : ""}`}
              >
                {count} Qs
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Composer Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="pat-sk-composer-card"
      >
        {/* Clean Textarea */}
        <textarea
          id="tour-input-console"
          ref={inputRef}
          value={inputQuery}
          onChange={(e) => setInputQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSendMessage();
            }
          }}
          placeholder={
            isListening
              ? "Listening… speak your query aloud"
              : chatMode === "questions"
              ? "Ask any topic for exam questions (e.g. Indus Valley, Preamble)..."
              : "Ask any topic for detailed revision notes & traps (e.g. Gupta Empire, Inflation)..."
          }
          rows={messages.length === 0 ? 2 : 1}
          className="pat-sk-textarea"
          disabled={isLoading}
        />

        {/* Action Toolbar */}
        <div className="pat-sk-composer-bottom">
          <div className="pat-sk-bottom-left">
            {/* Commission Scope Badge with Quick Click-to-Cycle */}
            <button
              type="button"
              onClick={() => {
                const cycleOrder: TargetCommission[] = ["ALL", "UPSC", "TSPSC", "APPSC"];
                const currentIndex = cycleOrder.indexOf(targetCommission);
                const nextIndex = (currentIndex + 1) % cycleOrder.length;
                const nextComm = cycleOrder[nextIndex];
                setTargetCommission(nextComm);
                try {
                  localStorage.setItem("pariksha_ai_commission", nextComm);
                } catch {}
              }}
              className="pat-sk-comm-badge-btn"
              title="Click to cycle commission scope (All / UPSC / TSPSC / APPSC)"
            >
              <span>
                {targetCommission === "ALL"
                  ? "🌐 All Civil Services"
                  : targetCommission === "TSPSC"
                  ? "🌾 TSPSC Scope"
                  : targetCommission === "APPSC"
                  ? "🌊 APPSC Scope"
                  : "🏛️ UPSC Scope"}
              </span>
            </button>
          </div>

          <div className="pat-sk-bottom-right">
            {/* Voice Dictation Button */}
            <button
              id="tour-mic-btn"
              type="button"
              onClick={toggleListening}
              className={`pat-sk-mic-btn ${isListening ? "is-active-mic" : ""}`}
              title={isListening ? "Stop listening" : "Try asking by voice"}
              aria-label="Voice input"
            >
              {isListening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>

            {/* Circular Send Button with Up Arrow */}
            <button
              type="submit"
              onClick={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              disabled={!inputQuery.trim() || isLoading}
              className="pat-sk-send-btn"
              title="Send inquiry (Enter ↵)"
              aria-label="Send"
            >
              {isLoading ? (
                <div className="pat-sk-send-spinner" />
              ) : (
                <ArrowUp size={18} strokeWidth={2.8} />
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  return (
    <div className={`pat-sk-page ${messages.length === 0 ? "is-empty-state" : "has-active-chat"}`}>
      {/* Top Bar with Back, Queries Pill & History Controls */}
      <header className="pat-sk-topbar">
        <div className="pat-sk-topbar-left">
          <button
            type="button"
            onClick={handleBack}
            className="pat-sk-back-btn"
            title="Back"
            aria-label="Back"
          >
            <ArrowLeft size={17} />
            <span className="pat-sk-back-label">Back</span>
          </button>
        </div>

        <div className="pat-sk-topbar-center">
          {/* Purple Queries / Pro Badge Pill */}
          <div className="pat-sk-queries-pill">
            <Zap size={13} className="pat-sk-zap-icon" />
            <span className="pat-sk-pill-text-full">Unlimited Queries</span>
            <span className="pat-sk-pill-text-short">Unlimited</span>
          </div>
        </div>

        <div className="pat-sk-topbar-right">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetSession}
              className="pat-sk-topbar-action-btn"
              title="Start a fresh chat session"
            >
              <RotateCcw size={14} />
              <span className="pat-sk-topbar-btn-text">New chat</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (messages.length > 0) {
                navigator.clipboard.writeText(window.location.href);
                alert("Session URL copied to clipboard!");
              }
            }}
            className="pat-sk-topbar-action-btn pat-sk-history-btn"
            title="Session History"
          >
            <History size={14} />
            <span className="pat-sk-topbar-btn-text">History</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTour(true)}
            className="pat-sk-topbar-action-btn pat-sk-guide-btn"
            title="Interactive Feature Guide"
            aria-label="Interactive Feature Guide"
          >
            <HelpCircle size={14} />
            <span className="pat-sk-topbar-btn-text">Guide</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="pat-sk-main">
        {messages.length === 0 ? (
          <div className="pat-sk-hero-view">
            {/* Pariksha AI Animated Logo & Clean Title */}
            <div className="pat-sk-hero-branding">
              <ParikshaAiLogoSvg size={74} isThinking={isLoading} />
              <h1 className="pat-sk-hero-title">Ask Pariksha AI</h1>
              <p className="pat-sk-hero-tagline">
                Your dedicated intelligence engine for civil services strategy, PYQ pattern insights, and syllabus concepts.
              </p>
            </div>

            {/* Commission Scope Selector */}
            <div id="tour-commission-selector" className="pat-sk-commission-selector" role="tablist" aria-label="Select Target Commission">
              <div className="pat-sk-comm-tabs">
                {COMMISSION_SCOPES.map((comm) => {
                  const isActive = targetCommission === comm.id;
                  return (
                    <button
                      key={comm.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setTargetCommission(comm.id);
                        try {
                          localStorage.setItem("pariksha_ai_commission", comm.id);
                        } catch {}
                      }}
                      className={`pat-sk-comm-tab ${isActive ? "is-active" : ""}`}
                    >
                      <span className="pat-sk-comm-tab-emoji">{comm.emoji}</span>
                      <span className="pat-sk-comm-tab-label pat-sk-comm-desktop">{comm.label}</span>
                      <span className="pat-sk-comm-tab-label pat-sk-comm-mobile">{comm.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="pat-sk-chat-stream">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`pat-sk-message-row ${msg.sender === "user" ? "is-user-row" : "is-agent-row"}`}
              >
                {msg.sender === "user" ? (
                  <div className="pat-sk-user-bubble">
                    {msg.text}
                  </div>
                ) : (
                  <div className="pat-sk-agent-card">
                    {/* Header with Pariksha badge & Action buttons */}
                    <div className="pat-sk-agent-header">
                      <div className="pat-sk-agent-badge">
                        <NeuralCoreSvg size={22} />
                        <span className="pat-sk-agent-title">Pariksha Strategy Engine</span>
                      </div>

                      <div className="pat-sk-agent-actions">
                        <button
                          type="button"
                          onClick={() => handleSpeak(msg.id, msg.text)}
                          className={`pat-sk-action-btn ${playingId === msg.id ? "is-playing" : ""}`}
                          title={playingId === msg.id ? "Stop voice audio" : "Listen to audio briefing"}
                        >
                          {playingId === msg.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                          <span>{playingId === msg.id ? "Stop" : "Listen"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleBookmark(msg.id)}
                          className={`pat-sk-action-btn ${msg.bookmarked ? "is-bookmarked" : ""}`}
                          title={msg.bookmarked ? "Saved to Revision Binder" : "Save to Revision Binder"}
                        >
                          {msg.bookmarked ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                          <span>{msg.bookmarked ? "Saved" : "Save"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="pat-sk-action-btn"
                          title="Copy response"
                        >
                          {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    </div>

                    {/* Markdown Body */}
                    <div className="pat-sk-agent-content">
                      <FormattedExamContent content={msg.text} />
                      {msg.usage && !msg.isQuestionMode && (
                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            fontSize: "11.5px",
                            color: "var(--text-subtle, #64748b)",
                            marginTop: "10px",
                            padding: "4px 10px",
                            borderRadius: "16px",
                            background: "rgba(99, 102, 241, 0.06)",
                            border: "1px solid rgba(99, 102, 241, 0.15)",
                          }}
                        >
                          <span style={{ fontWeight: 600, color: msg.model?.includes("sarvam") ? "#ea580c" : "#2563eb" }}>
                            {msg.model?.includes("sarvam") ? "🇮🇳 Sarvam 105B" : "⚡ Gemini 2.5 Flash"}
                          </span>
                          <span>•</span>
                          <span>{msg.usage.total_tokens || 0} tokens ({msg.usage.prompt_tokens || 0} in / {msg.usage.completion_tokens || 0} out)</span>
                          {msg.usage.cost_paise !== undefined && (
                            <>
                              <span>•</span>
                              <span style={{ color: "#10b981", fontWeight: 600 }}>
                                ~{msg.usage.cost_paise < 100 ? `${msg.usage.cost_paise} paise` : `₹${(msg.usage.cost_paise / 100).toFixed(2)}`}
                              </span>
                            </>
                          )}
                          {msg.usage.library_verified && (
                            <>
                              <span>•</span>
                              <span style={{ color: "#0284c7", fontWeight: 600 }}>📚 GCP Library Grounded</span>
                            </>
                          )}
                          {msg.usage.duration_ms && (
                            <>
                              <span>•</span>
                              <span>{(msg.usage.duration_ms / 1000).toFixed(1)}s</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Question Mode Quick Actions: Load Next Batch & Explore Question Bank */}
                    {msg.isQuestionMode && (
                      <div className="pat-sk-questions-toolbar">
                        {msg.hasMore !== false ? (
                          <button
                            type="button"
                            disabled={loadingMoreId === msg.id}
                            onClick={() =>
                              handleLoadMoreQuestions(
                                msg.id,
                                msg.queryTopic || "",
                                msg.questionIds || []
                              )
                            }
                            className="pat-sk-qtool-btn pat-sk-load-more"
                            title={`Load next set of questions for ${msg.queryTopic || "this topic"}`}
                          >
                            <RotateCw
                              size={13}
                              className={loadingMoreId === msg.id ? "pat-sk-spin" : ""}
                            />
                            <span>
                              {loadingMoreId === msg.id
                                ? "Fetching More Questions..."
                                : "More Questions"}
                            </span>
                          </button>
                        ) : (
                          <span className="pat-sk-qtool-ended">
                            ✓ No more questions on this topic
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {/* SuperKalam-Style Animated "Thinking.." state */}
            {isLoading && (
              <div className="pat-sk-thinking-row">
                <span className="pat-sk-thinking-dot" />
                <span className="pat-sk-thinking-label">Thinking..</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {/* Docked Sticky Bottom Composer (Down at the bottom, exactly like SuperKalam) */}
      <footer className="pat-sk-sticky-footer">
        {renderSuperKalamComposer()}
      </footer>

      {/* Interactive Feature Walkthrough Popover anchored directly above features */}
      <FeatureTourPopover
        isOpen={showTour}
        onClose={dismissTour}
        onComplete={dismissTour}
        steps={AI_COPILOT_TOUR_STEPS}
      />
    </div>
  );
}

// ── Formatted Content Renderer with Custom Exam Tables & Traps ──────────────

// Emoji section heading prefixes used by the new prompt format
const EMOJI_HEADING_PREFIXES = ["📌", "🗓️", "📊", "⚠️", "🎯", "📝", "🔑", "💡", "🏛️", "🔮", "❓", "⚖️", "📈", "🎨", "🔬"];

function isEmojiHeading(line: string): boolean {
  return EMOJI_HEADING_PREFIXES.some((emoji) => line.startsWith(emoji));
}

function FormattedExamContent({ content }: { content: string }) {
  const formattedContent = formatMatchQuestionMarkdown(content);
  const lines = formattedContent.split("\n");
  const elements: React.ReactNode[] = [];
  let inTable = false;
  let tableRows: string[][] = [];
  let inMcqSection = false;

  const flushTable = (key: string) => {
    if (tableRows.length > 0) {
      const [headerRow, ...bodyRows] = tableRows.filter(
        (r) => !r.every((c) => /^[ -:]+$/.test(c))
      );
      elements.push(
        <div key={key} className="pat-table-wrap">
          <table className="pat-table">
            {headerRow && (
              <thead>
                <tr>
                  {headerRow.map((col, idx) => (
                    <th key={idx}>{renderInlineMarkdown(col)}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{renderInlineMarkdown(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      tableRows = [];
    }
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();

    // Table detection
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      inTable = true;
      tableRows.push(trimmed.slice(1, -1).split("|").map((c) => c.trim()));
      return;
    } else if (inTable) {
      inTable = false;
      flushTable(`table-${index}`);
    }

    // Empty lines
    if (!trimmed) {
      elements.push(<div key={`sp-${index}`} className="pat-spacer" />);
      return;
    }

    // ── Image detection (e.g. ![alt](url)) ──
    const imgMatch = trimmed.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      elements.push(
        <div key={`img-${index}`} className="pat-exam-image-card">
          <img src={imgMatch[2]} alt={imgMatch[1]} className="pat-exam-image" loading="lazy" />
          {imgMatch[1] && <div className="pat-exam-image-caption">{imgMatch[1]}</div>}
        </div>
      );
      return;
    }

    // ── Emoji Section Headings (📌 **At a Glance**, 🏛️ **Core Thematic Notes**, etc.) ──
    if (isEmojiHeading(trimmed)) {
      const isTrap = trimmed.startsWith("⚠️") || trimmed.toLowerCase().includes("trap") || trimmed.toLowerCase().includes("examiner");
      const isQuestion = trimmed.startsWith("🔮") || trimmed.startsWith("❓") || trimmed.toLowerCase().includes("question") || trimmed.toLowerCase().includes("forecast");
      const isThematic = trimmed.startsWith("🏛️") || trimmed.startsWith("🏛");
      const isFramework = trimmed.startsWith("📊") || trimmed.startsWith("📈") || trimmed.startsWith("🗓");
      inMcqSection = isTrap;
      // Strip **bold** wrappers for clean heading text
      const headingText = trimmed.replace(/\*\*(.*?)\*\*/g, "$1");
      const modifierClass = isTrap
        ? "is-trap-heading"
        : isQuestion
        ? "is-question-heading"
        : isThematic
        ? "is-thematic-heading"
        : isFramework
        ? "is-framework-heading"
        : "";
      elements.push(
        <div key={`eh-${index}`} className={`pat-emoji-heading ${modifierClass}`}>
          {headingText}
        </div>
      );
      return;
    }

    // ── Markdown `#` headings ──
    if (trimmed.startsWith("# ")) {
      elements.push(
        <h2 key={`h1-${index}`} className="pat-h3">
          {renderInlineMarkdown(trimmed.replace(/^#\s+/, ""))}
        </h2>
      );
      return;
    }
    if (trimmed.startsWith("### ")) {
      elements.push(
        <h4 key={`h3-${index}`} className="pat-h4">
          {renderInlineMarkdown(trimmed.replace(/^###\s+/, ""))}
        </h4>
      );
      return;
    }
    if (trimmed.startsWith("## ")) {
      elements.push(
        <h3 key={`h2-${index}`} className="pat-h3">
          {renderInlineMarkdown(trimmed.replace(/^##\s+/, ""))}
        </h3>
      );
      return;
    }

    // ── Bullet points: `- text`, `* text`, `*   text` (AI uses `*   `) ──
    const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (bulletMatch) {
      const bulletContent = bulletMatch[1];
      if (inMcqSection) {
        // MCQ trap bullets get amber highlight
        elements.push(
          <div key={`trap-li-${index}`} className="pat-trap-bullet">
            <span className="pat-trap-bullet-dot">⚡</span>
            <span className="pat-trap-bullet-text">{renderInlineMarkdown(bulletContent)}</span>
          </div>
        );
      } else {
        elements.push(
          <div key={`li-${index}`} className="pat-bullet">
            <span className="pat-bullet-dot" />
            <span className="pat-bullet-text">{renderInlineMarkdown(bulletContent)}</span>
          </div>
        );
      }
      return;
    }

    // ── Numbered lists ──
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={`num-${index}`} className="pat-numbered">
          <span className="pat-num-idx">{numMatch[1]}.</span>
          <span className="pat-numbered-text">{renderInlineMarkdown(numMatch[2])}</span>
        </div>
      );
      return;
    }

    // ── Phase / sub-group headings (bold-only lines like **Early Career**) ──
    if (trimmed.startsWith("**") && trimmed.endsWith("**") && !trimmed.slice(2, -2).includes("**")) {
      elements.push(
        <div key={`phase-${index}`} className="pat-phase-label">
          {trimmed.slice(2, -2)}
        </div>
      );
      return;
    }

    // ── Standard Paragraph ──
    elements.push(
      <p key={`p-${index}`} className="pat-p">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  });

  if (inTable) flushTable("table-end");
  return <>{elements}</>;
}

function renderInlineMarkdown(text: string): React.ReactNode {
  if (text.includes("$") || /\\(?:times|div|frac|sqrt|left|right|pm|le|ge|ne|approx|circ|overline|alpha|beta|theta|pi)\b/.test(text)) {
    return <MathText text={text} />;
  }

  // Handle **bold** and `code` inline
  const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="pat-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={i} className="pat-code">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}
