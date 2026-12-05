import React, { useState, useEffect, useRef } from "react";
import {
  ArrowUp,
  ArrowLeft,
  ChevronDown,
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
  FileText,
  HelpCircle,
  Sparkles,
  RotateCw,
} from "lucide-react";
import { API_BASE, apiFetch } from "../lib/api";
import { FeatureTourPopover, TourStep } from "../components/FeatureTourPopover";
import { formatMatchQuestionMarkdown } from "../lib/matchTableHelper";
import { MathText } from "../lib/MathText";
import { Chiluka } from "../components/mascot/Chiluka";
import "../styles/play/copilot.css";

// ── Original Pariksha AI Animated Celestial Neural Core Logo ─────────────────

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
    badge: "Step 1 of 3: Your exam",
    title: "Pick the exam you are preparing for",
    description: "Choose UPSC, TSPSC or APPSC to get questions from that exam's papers, or keep All to search every paper.",
    icon: Sparkles,
  },
  {
    targetId: "tour-input-console",
    badge: "Step 2 of 3: Ask a topic",
    title: "Type any syllabus topic",
    description: "For example 'Gupta Empire', 'Article 21' or 'FRBM Act'. Press Enter and Pariksha AI finds previous-year questions on it.",
    icon: FileText,
  },
  {
    targetId: "tour-mic-btn",
    badge: "Step 3 of 3: Speak instead",
    title: "Ask by voice",
    description: "Tap the mic and say the topic in English or Hindi. Tap 'Listen' on an answer to hear it read aloud.",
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
}

export interface AICopilotViewProps {
  onBack?: () => void;
  setView?: (view: any) => void;
  defaultCommission?: string;
  isPremium?: boolean;
  onOpenPremium?: () => void;
}

export function AICopilotView({
  onBack,
  setView,
  defaultCommission,
  isPremium = false,
  onOpenPremium,
}: AICopilotViewProps = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputQuery, setInputQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMoreId, setLoadingMoreId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const chatMode = "questions";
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
    if (!isPremium) {
      if (onOpenPremium) onOpenPremium();
      else if (setView) setView("premium");
      return;
    }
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

  // ── Quick Topic Prompts for One-Tap Mobile / Desktop Inquiry ──────────────
  const QUICK_TOPIC_PROMPTS = [
    { emoji: "📜", title: "Indus Valley Sites", query: "Indus Valley Civilization town planning, Great Bath, seals and archaeological sites" },
    { emoji: "⚖️", title: "Preamble & Writs", query: "Fundamental Rights, Writs under Article 32 vs 226, and Basic Structure doctrine" },
    { emoji: "🏛️", title: "Telangana 1969", query: "1969 Telangana Agitation, GO 36, Wanchoo Committee, and Gentlemen's Agreement" },
    { emoji: "🏦", title: "RBI Monetary Policy", query: "RBI Monetary Policy, Repo Rate, Inflation-Indexed Bonds, and SLR/CRR" },
    { emoji: "🌿", title: "Biodiversity Reserves", query: "Biodiversity Hotspots, Biosphere Reserves, and Wildlife Protection Act" },
    { emoji: "⚡", title: "Optics & Lens Traps", query: "Ray Optics, lens formula sign conventions, defect corrections, and mirrors" },
  ];

  // ── Ultra-Modern Floating AI Query Composer ────────────────────────────────
  const renderSuperKalamComposer = () => (
    <div className="pat-sk-composer-wrap">
      {/* Prompt Starters (Shown when query is empty on empty state) */}
      {messages.length === 0 && !inputQuery.trim() && (
        <div className="pat-sk-starters-ribbon">
          <div className="pat-sk-starters-label">Try one of these</div>
          <div className="pat-sk-starters-scroll">
            {QUICK_TOPIC_PROMPTS.map((starter, i) => (
              <button
                key={i}
                type="button"
                className="pat-sk-starter-chip"
                onClick={() => {
                  setInputQuery(starter.query);
                  if (inputRef.current) {
                    inputRef.current.focus();
                  }
                }}
              >
                <span>{starter.emoji}</span>
                <span>{starter.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Slim Micro-Controls Accessory Bar */}
      <div className="pat-sk-micro-bar">
        {/* Commission Scope Switcher Pill */}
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
          className="pat-sk-micro-pill pat-sk-scope-pill"
          title="Change exam: All, UPSC, TSPSC or APPSC"
        >
          <span className="pat-sk-pill-text">
            {targetCommission === "ALL"
              ? "🌐 All exams"
              : targetCommission === "TSPSC"
              ? "🌾 TSPSC"
              : targetCommission === "APPSC"
              ? "🌊 APPSC"
              : "🏛️ UPSC"}
          </span>
          <ChevronDown size={11} className="pat-sk-pill-chevron" />
        </button>

        {/* Batch Size Switcher Pill */}
        <button
          type="button"
          onClick={() => {
            const nextBatch = questionBatchSize === 5 ? 10 : questionBatchSize === 10 ? 15 : 5;
            setQuestionBatchSize(nextBatch);
            try {
              localStorage.setItem("pariksha_ai_question_batch", String(nextBatch));
            } catch {}
          }}
          className="pat-sk-micro-pill pat-sk-batch-pill-btn"
          title="Questions per answer: 5, 10 or 15"
        >
          <Zap size={11} className="pat-sk-zap-icon" />
          <span><strong>{questionBatchSize}</strong> questions at a time</span>
        </button>

        {/* Mode Tag */}
        <div className="pat-sk-micro-pill pat-sk-mode-pill-tag">
          <span className="pat-sk-green-pulse" />
          <span>Previous-year questions</span>
        </div>
      </div>

      {/* Main Unified Input Capsule */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="pat-sk-composer-card"
      >
        <textarea
          id="tour-input-console"
          ref={inputRef}
          value={inputQuery}
          onChange={(e) => {
            setInputQuery(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSendMessage();
            }
          }}
          placeholder={
            !isPremium
              ? "Ask Pariksha AI is part of Premium"
              : isListening
              ? "Listening… speak your query aloud"
              : "Type a topic, like Indus Valley, Preamble or Repo Rate"
          }
          rows={1}
          className="pat-sk-textarea"
          disabled={isLoading || !isPremium}
        />

        {/* Bottom Actions Cluster */}
        <div className="pat-sk-composer-bottom">
          <div className="pat-sk-bottom-left">
            <span className="pat-sk-composer-hint">
              {isListening ? (
                <span className="pat-sk-listening-tag">
                  <span className="pat-sk-pulse-dot" /> Listening...
                </span>
              ) : (
                <span className="pat-sk-hint-desktop">Press <kbd>Enter</kbd> to find questions</span>
              )}
            </span>
          </div>

          <div className="pat-sk-bottom-right">
            {/* Voice Dictation Button */}
            <button
              id="tour-mic-btn"
              type="button"
              onClick={toggleListening}
              className={`pat-sk-mic-btn ${isListening ? "is-active-mic" : ""}`}
              title={isListening ? "Stop listening" : "Ask by voice"}
              aria-label="Voice input"
            >
              {isListening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            {/* Circular Send Button with Up Arrow */}
            <button
              type="submit"
              onClick={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              disabled={!inputQuery.trim() || isLoading}
              className={`pat-sk-send-btn ${inputQuery.trim() ? "is-ready" : ""}`}
              title="Send inquiry (Enter ↵)"
              aria-label="Send"
            >
              {isLoading ? (
                <div className="pat-sk-send-spinner" />
              ) : (
                <ArrowUp size={17} strokeWidth={2.8} />
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  return (
    <div className={`pat-sk-page cp ${messages.length === 0 ? "is-empty-state" : "has-active-chat"}`}>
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
          <div className="pat-sk-queries-pill" data-locked={!isPremium || undefined}>
            <Zap size={13} className="pat-sk-zap-icon" />
            <span className="pat-sk-pill-text-full">{isPremium ? "Premium · unlimited questions" : "Premium feature"}</span>
            <span className="pat-sk-pill-text-short">{isPremium ? "Unlimited" : "Premium"}</span>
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
            onClick={() => setShowTour(true)}
            className="pat-sk-topbar-action-btn pat-sk-guide-btn"
            title="How it works"
            aria-label="How it works"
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
              <Chiluka mood={isLoading ? "think" : "wave"} size={96} className="cp-hero-mascot" />
              <span className="cp-kicker"><Sparkles size={13} /> Ask Pariksha AI</span>
              <h1 className="pat-sk-hero-title">What topic do you want to practise?</h1>
              <p className="pat-sk-hero-tagline">
                Type any syllabus topic. Pariksha AI finds real previous-year questions on it, with answers and explanations.
              </p>
            </div>

            {!isPremium && (
              <div className="cp-upsell">
                <span className="cp-upsell-badge" aria-hidden="true"><Sparkles size={18} /></span>
                <div>
                  <h3>Ask Pariksha AI is part of Premium</h3>
                  <p>Premium lets you ask about any topic and practise its previous-year questions, with explanations.</p>
                </div>
                <button type="button" className="cp-btn" onClick={onOpenPremium || (() => setView?.('premium'))}>
                  See Premium plans
                </button>
              </div>
            )}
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
                        <Chiluka mood="idle" size={30} className="cp-agent-mascot" />
                        <span className="pat-sk-agent-title">Pariksha AI</span>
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
                                ? "Finding more questions…"
                                : "More questions"}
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
                <Chiluka mood="think" size={34} className="cp-agent-mascot" />
                <span className="pat-sk-thinking-label">Finding questions<span className="cp-dots" aria-hidden="true"><i /><i /><i /></span></span>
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
      const isMcq = trimmed.includes("⚠️") || trimmed.toLowerCase().includes("mcq") || trimmed.toLowerCase().includes("trap");
      const isQuestion = trimmed.includes("🔮") || trimmed.includes("❓") || trimmed.toLowerCase().includes("question") || trimmed.toLowerCase().includes("forecast");
      inMcqSection = isMcq;
      // Strip **bold** wrappers for clean heading text
      const headingText = trimmed.replace(/\*\*(.*?)\*\*/g, "$1");
      const modifierClass = isMcq ? "is-trap-heading" : isQuestion ? "is-question-heading" : "";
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
