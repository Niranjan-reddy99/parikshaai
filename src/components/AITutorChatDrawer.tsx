import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Send,
  RotateCcw,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Bookmark,
  BookmarkCheck,
  Maximize2,
  Minimize2,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  FileText,
  Layers,
  Compass,
  BookOpen,
  HelpCircle,
  RotateCw,
  Zap,
} from "lucide-react";
import { API_BASE, apiFetch } from "../lib/api";
import { isMobileUI } from "../lib/platform";
import { FeatureTourPopover, TourStep } from "./FeatureTourPopover";
import { TypingDots } from "./ui/TypingDots";
import { formatMatchQuestionMarkdown } from "../lib/matchTableHelper";
import { MathText } from "../lib/MathText";

const DRAWER_TOUR_STEPS: TourStep[] = [
  {
    targetId: "drawer-tour-mode-selector",
    badge: "Step 1 of 2: Mode Toggle",
    title: "Explainer Mode vs Question Mode",
    description: "Choose Explainer Mode for structured revision notes and examiner traps, or switch to Question Mode to practice real MCQs & PYQs.",
    icon: BookOpen,
  },
  {
    targetId: "drawer-tour-input-console",
    badge: "Step 2 of 2: Topic Query",
    title: "Type Any Syllabus Topic",
    description: "Ask questions on any subject, committee, or state economic stat while studying. Press Enter to analyze.",
    icon: Sparkles,
  },
];

// ── Custom Animated Vector SVGs ─────────────────────────────────────────────

function NeuralCoreSvg({ isThinking = false }: { isThinking?: boolean }) {
  return (
    <div className={`pat-neural-svg-wrap ${isThinking ? "is-thinking" : ""}`}>
      <svg
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="pat-neural-svg"
      >
        <circle cx="22" cy="22" r="20" stroke="url(#core-grad-outer)" strokeWidth="1.2" strokeDasharray="3 3" className="pat-svg-ring-outer" />
        <ellipse cx="22" cy="22" rx="15" ry="7" stroke="url(#core-grad-mid)" strokeWidth="1.2" className="pat-svg-orbit-1" />
        <ellipse cx="22" cy="22" rx="7" ry="15" stroke="url(#core-grad-mid)" strokeWidth="1.2" className="pat-svg-orbit-2" />
        <circle cx="22" cy="22" r="5.5" fill="url(#core-grad-center)" className="pat-svg-center-glow" />
        <circle cx="22" cy="22" r="3" fill="#ffffff" />
        <defs>
          <linearGradient id="core-grad-outer" x1="2" y1="2" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38bdf8" />
            <stop offset="1" stopColor="#818cf8" />
          </linearGradient>
          <linearGradient id="core-grad-mid" x1="7" y1="7" x2="37" y2="37" gradientUnits="userSpaceOnUse">
            <stop stopColor="#6366f1" />
            <stop offset="1" stopColor="#ec4899" />
          </linearGradient>
          <radialGradient id="core-grad-center" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(22 22) scale(6)">
            <stop stopColor="#60a5fa" />
            <stop offset="1" stopColor="#2563eb" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

function GroundingRadarSvg() {
  return (
    <svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" className="pat-radar-svg">
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.3" />
      <circle cx="10" cy="10" r="4.5" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.5" />
      <circle cx="10" cy="10" r="2" fill="currentColor" />
      <line x1="10" y1="10" x2="16" y2="6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" className="pat-radar-sweep" />
    </svg>
  );
}

// ── Types ───────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  sender: "user" | "agent";
  text: string;
  grounded?: boolean;
  timestamp: Date;
  bookmarked?: boolean;
  isQuestionMode?: boolean;
  hasMore?: boolean;
  queryTopic?: string;
  questionIds?: string[];
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost_inr?: number;
    cost_paise?: number;
    duration_ms?: number;
    library_verified?: boolean;
    sources_count?: number;
  };
}

// ── Rotating Ticker Prompts for Launcher ────────────────────────────────────

const TICKER_PROMPTS = [
  "Ask about Telangana GSDP & Vision 2047…",
  "Analyze G.O. 610 & Girglani Commission…",
  "Compare Article 32 vs 226 Prelims traps…",
  "Break down CURE–PURE–RARE spatial model…",
  "Press ⌘K to activate AI Strategy Agent",
];

// ── Strategy Action Pods (Hero State) ───────────────────────────────────────

const STRATEGY_PODS = [
  {
    id: "data-brief",
    title: "Executive Data Brief",
    desc: "Per Capita Income, GSDP & official economic reports",
    prompt: "Provide an executive data brief on Telangana's latest Per Capita Income (PCI), GSDP growth, and sectoral shares as per official survey records. Include comparison with the national average and highlight common Prelims traps.",
    badge: "Official Data",
    color: "blue",
    icon: FileText,
  },
  {
    id: "comparative-matrix",
    title: "Comparative Matrix",
    desc: "Structured multi-metric tables & provision comparisons",
    prompt: "Create a detailed comparative matrix between Article 32 and Article 226 writ jurisdictions. Compare scope, discretion, territorial jurisdiction, and common MCQ pitfalls.",
    badge: "Matrix Synthesis",
    color: "purple",
    icon: Layers,
  },
  {
    id: "trap-radar",
    title: "Prelims Trap Radar",
    desc: "Extract examiner misdirections, year traps & negation tricks",
    prompt: "Explain the historical significance of G.O. 610, the Girglani Commission, and the 1980s safeguards violations in Telangana. Specifically point out how examiners frame trick questions around these dates and bodies.",
    badge: "Trap Analysis",
    color: "amber",
    icon: AlertTriangle,
  },
  {
    id: "model-flow",
    title: "Spatial & Policy Model",
    desc: "Deconstruct government planning & constitutional models",
    prompt: "Explain the CURE–PURE–RARE spatial planning model of Telangana with its economic zones, focus sectors, and expected exam significance.",
    badge: "Model Breakdown",
    color: "emerald",
    icon: Compass,
  },
];

// ── Main Component ──────────────────────────────────────────────────────────

interface AITutorChatDrawerProps {
  onOpenCopilot?: () => void;
  currentView?: string;
}

export function AITutorChatDrawer({ onOpenCopilot, currentView }: AITutorChatDrawerProps = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [inputQuery, setInputQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [tickerIndex, setTickerIndex] = useState(0);
  const [studyMode, setStudyMode] = useState<"standard" | "matrix" | "trap">("standard");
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
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [loadingMoreId, setLoadingMoreId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-scroll on message updates
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 250);
    }
  }, [isOpen]);

  // Dynamically auto-expand textarea height as user types
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
      const scrollH = inputRef.current.scrollHeight;
      inputRef.current.style.height = `${Math.min(Math.max(48, scrollH), 200)}px`;
    }
  }, [inputQuery]);

  // Rotating prompt ticker for the capsule launcher
  useEffect(() => {
    const interval = setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % TICKER_PROMPTS.length);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // Global Keyboard Shortcuts (⌘K / Ctrl+K to toggle or open copilot, Esc to close)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Stop Text-to-Speech when unmounting or closing
  useEffect(() => {
    if (!isOpen && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setPlayingId(null);
    }
  }, [isOpen]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = customPrompt || inputQuery.trim();
    if (!textToSend || isLoading) return;

    let enrichedPrompt = textToSend;
    if (studyMode === "matrix") {
      enrichedPrompt = `${textToSend}\n\n(FORMAT INSTRUCTION: Present this analysis primarily as a clean, structured comparative markdown table with key parameters).`;
    } else if (studyMode === "trap") {
      enrichedPrompt = `${textToSend}\n\n(FORMAT INSTRUCTION: Specifically emphasize Examiner Traps, common confusion areas, and misdirection statements used in Prelims MCQs).`;
    }

    const userMessage: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: "user",
      text: textToSend,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!customPrompt) {
      setInputQuery("");
      if (inputRef.current) inputRef.current.style.height = "auto";
    }
    setIsLoading(true);

    try {
      // Gather previously loaded question IDs across this session
      const existingQuestionIds = messages.flatMap((m) => m.questionIds || []);

      const response = await apiFetch(`${API_BASE}/ai/grounded-tutor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: enrichedPrompt,
          exam_context: "Civil Services Examination",
          max_sources: 3,
          mode: chatMode,
          model_engine: modelEngine,
          question_limit: 5,
          exclude_ids: chatMode === "questions" && existingQuestionIds.length > 0 ? existingQuestionIds : undefined,
          conversation_history: messages.slice(-6).map((m) => ({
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
        throw new Error(errDetail || `Server responded with status ${response.status}`);
      }

      const data = await response.json();
      const qList = Array.isArray(data.questions) ? data.questions : [];
      const qIds = qList.map((q: any) => String(q.id || q.question_id || "")).filter(Boolean);
      const isQuestions = chatMode === "questions" || (data.questions_count && data.questions_count > 0);

      const agentMessage: ChatMessage = {
        id: `agent-${Date.now()}`,
        sender: "agent",
        text: data.response || "No response generated.",
        grounded: data.grounded ?? Boolean(data.sources?.length),
        timestamp: new Date(),
        isQuestionMode: Boolean(isQuestions),
        hasMore: data.has_more ?? (qIds.length >= 5),
        queryTopic: data.topic || textToSend,
        questionIds: qIds,
        model: data.model,
        usage: data.usage,
      };
      setMessages((prev) => [...prev, agentMessage]);
    } catch (err: any) {
      const isColdStart =
        err?.message?.includes("502") ||
        err?.message?.includes("504") ||
        err?.message?.includes("Failed to fetch");
      const errNotice = isColdStart
        ? "⏳ **AI Strategy Engine is Waking Up**\nThe staging backend service was in power-save mode. Please wait 15–20 seconds and press send again!"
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
          question_limit: 5,
          exclude_ids: existingIds,
          conversation_history: messages.slice(-6).map((m) => ({
            role: m.sender === "user" ? "user" : "assistant",
            content: m.text,
          })),
        }),
      });

      if (!response.ok) throw new Error("Failed to load more questions");
      const data = await response.json();
      const newQuestions = Array.isArray(data.questions) ? data.questions : [];
      const newIds = newQuestions.map((q: any) => String(q.id || q.question_id || "")).filter(Boolean);

      if (newQuestions.length === 0 || data.has_more === false && newQuestions.length === 0) {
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
                  hasMore: data.has_more ?? (newIds.length >= 5),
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
    // Clean markdown characters for pleasant audio delivery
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

  if (currentView === "ai-copilot") {
    return null;
  }

  return (
    <>
      {/* ── Mobile-Only Floating Action Button (Like Ask SuperKalam) ───────────── */}
      {isMobileUI && (
        <div
          id="ai-agent-launcher"
          onClick={() => {
            if (onOpenCopilot) {
              onOpenCopilot();
            } else {
              setIsOpen(true);
            }
          }}
          className="pat-agent-capsule"
          role="button"
          tabIndex={0}
          aria-label="Ask Pariksha AI"
        >
          <div className="pat-capsule-glass">
            <Sparkles style={{ width: 16, height: 16, color: '#14b8a6', flexShrink: 0 }} />
            <span className="pat-mobile-ask-text">Ask Pariksha AI</span>
          </div>
        </div>
      )}

      {/* ── Backdrop Overlay ───────────────────────────────────────────────── */}
      {isOpen && (
        <div
          className="pat-studio-backdrop"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Pariksha AI Strategy Studio Drawer ─────────────────────────────── */}
      <aside
        id="ai-strategy-studio"
        className={`pat-studio-drawer ${isOpen ? "is-open" : ""} ${isExpanded ? "is-expanded" : ""}`}
        aria-label="Pariksha AI Strategy Studio"
      >
        {/* Ambient Top Glow Mesh */}
        <div className="pat-studio-glow-mesh" />

        {/* ── Studio Header ── */}
        <div className="pat-studio-header">
          <div className="pat-header-brand-row">
            <div className="pat-brand-cell">
              <NeuralCoreSvg isThinking={isLoading} />
              <div className="pat-brand-meta">
                <div className="pat-brand-name-wrap">
                  <h3 className="pat-brand-name">Pariksha Strategy Copilot</h3>
                  <span className="pat-version-chip">AI Agent</span>
                </div>
              </div>
            </div>

            <div className="pat-header-window-tools">
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="pat-tool-btn hidden-mobile"
                title={isExpanded ? "Collapse to standard width" : "Expand to widescreen canvas (⌘E)"}
                aria-label="Expand Width"
              >
                {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(true)}
                className="pat-tool-btn"
                title="Interactive Pariksha AI Guide"
                aria-label="How to use Guide"
              >
                <HelpCircle size={15} />
              </button>
              <button
                type="button"
                onClick={handleResetSession}
                className="pat-tool-btn"
                title="Reset conversation session"
                aria-label="Reset Session"
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="pat-tool-btn pat-close-tool"
                title="Close Studio (Esc)"
                aria-label="Close Studio"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* ── Strategy Output Mode Selector ── */}
          <div className="pat-mode-selector-bar">
            <span className="pat-mode-label">Analysis Mode:</span>
            <div className="pat-mode-pill-group">
              <button
                type="button"
                onClick={() => setStudyMode("standard")}
                className={`pat-mode-btn ${studyMode === "standard" ? "active" : ""}`}
              >
                <Sparkles size={12} />
                <span>Executive Notes</span>
              </button>
              <button
                type="button"
                onClick={() => setStudyMode("matrix")}
                className={`pat-mode-btn ${studyMode === "matrix" ? "active" : ""}`}
              >
                <Layers size={12} />
                <span>Comparative Matrix</span>
              </button>
              <button
                type="button"
                onClick={() => setStudyMode("trap")}
                className={`pat-mode-btn ${studyMode === "trap" ? "active" : ""}`}
              >
                <AlertTriangle size={12} />
                <span>Trap Radar</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Studio Canvas / Message Stream ── */}
        <div className="pat-studio-canvas">
          {/* Welcoming Interactive AI Hero */}
          {messages.length === 0 && (
            <div className="pat-hero-welcome">
              <div className="pat-hero-avatar-wrap">
                <div className="pat-hero-glow-ring" />
                <NeuralCoreSvg isThinking={isLoading} />
              </div>

              <h2 className="pat-hero-greeting">
                What would you like to analyze?
              </h2>
              <p className="pat-hero-subtitle">
                Synthesizing syllabus concepts, comparative matrices, and Prelims trap analysis directly from official Civil Services archives.
              </p>

              {/* 2x2 Bento Cards Grid */}
              <div className="pat-bento-grid">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    handleSendMessage(
                      "Explain the timeline, key committees (Bhargava, Wanchoo), and G.O. 36 of the 1969 Telangana Movement."
                    )
                  }
                  className="pat-bento-card"
                >
                  <div className="pat-bento-top">
                    <div className="pat-bento-icon-cell icon-blue">
                      <FileText size={16} />
                    </div>
                    <ArrowRight size={13} className="pat-bento-arrow" />
                  </div>
                  <h4 className="pat-bento-title">1969 Movement Timeline</h4>
                  <p className="pat-bento-desc">Key committees, Wanchoo report & G.O. 36 safeguards</p>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    handleSendMessage(
                      "Create a comparative matrix between Ikshvaku Dynasty and Satavahana Dynasty covering administration, religion, art, and key rulers."
                    )
                  }
                  className="pat-bento-card"
                >
                  <div className="pat-bento-top">
                    <div className="pat-bento-icon-cell icon-purple">
                      <Layers size={16} />
                    </div>
                    <ArrowRight size={13} className="pat-bento-arrow" />
                  </div>
                  <h4 className="pat-bento-title">Dynastic Comparison</h4>
                  <p className="pat-bento-desc">Ikshvakus vs Satavahanas governance & faith matrix</p>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    handleSendMessage(
                      "Who was associated with the Golden Era in the history of Mahayana Buddhism in South India, and what are common examiner traps?"
                    )
                  }
                  className="pat-bento-card"
                >
                  <div className="pat-bento-top">
                    <div className="pat-bento-icon-cell icon-amber">
                      <AlertTriangle size={16} />
                    </div>
                    <ArrowRight size={13} className="pat-bento-arrow" />
                  </div>
                  <h4 className="pat-bento-title">Prelims Trap Radar</h4>
                  <p className="pat-bento-desc">Mahayana Buddhism, Nagarjuna & exam traps</p>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    handleSendMessage(
                      "Summarize the latest Telangana Socio-Economic Outlook: Per Capita Income, GSDP growth, and sectoral contribution."
                    )
                  }
                  className="pat-bento-card"
                >
                  <div className="pat-bento-top">
                    <div className="pat-bento-icon-cell icon-emerald">
                      <Compass size={16} />
                    </div>
                    <ArrowRight size={13} className="pat-bento-arrow" />
                  </div>
                  <h4 className="pat-bento-title">State Economic Survey</h4>
                  <p className="pat-bento-desc">GSDP growth, per capita income & agriculture stats</p>
                </div>
              </div>
            </div>
          )}

          {/* Messages Flow */}
          <div className="pat-card-stream">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`pat-stream-card ${msg.sender === "user" ? "pat-user-card" : "pat-agent-card"}`}
              >
                {msg.sender === "agent" && (
                  <div className="pat-card-header">
                    <div className="pat-agent-badge">
                      <NeuralCoreSvg />
                      <span className="pat-agent-name">Pariksha Strategy Engine</span>
                    </div>

                    <div className="pat-card-actions">
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg.id, msg.text)}
                        className={`pat-action-btn ${playingId === msg.id ? "active-audio" : ""}`}
                        title={playingId === msg.id ? "Stop voice review" : "Listen to audio brief"}
                      >
                        {playingId === msg.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                        <span>{playingId === msg.id ? "Stop" : "Listen"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(msg.id)}
                        className={`pat-action-btn ${msg.bookmarked ? "active-bookmark" : ""}`}
                        title={msg.bookmarked ? "Bookmarked to Binder" : "Save to Revision Binder"}
                      >
                        {msg.bookmarked ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                        <span>{msg.bookmarked ? "Saved" : "Save"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        className="pat-action-btn"
                        title="Copy formatted markdown notes"
                      >
                        {copiedId === msg.id ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="pat-card-body">
                  <FormattedExamContent content={msg.text} />
                  {msg.usage && !msg.isQuestionMode && msg.sender === "agent" && (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "11px",
                        color: "var(--text-subtle, #94a3b8)",
                        marginTop: "8px",
                        padding: "3px 8px",
                        borderRadius: "12px",
                        background: "rgba(148, 163, 184, 0.08)",
                        border: "1px solid rgba(148, 163, 184, 0.12)",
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

                {msg.isQuestionMode && msg.sender === "agent" && (
                  <div
                    className="pat-card-footer"
                    style={{
                      borderTop: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
                      paddingTop: "0.6rem",
                      marginTop: "0.6rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.5rem"
                    }}
                  >
                    {msg.hasMore !== false ? (
                      <button
                        type="button"
                        disabled={loadingMoreId === msg.id}
                        onClick={() => handleLoadMoreQuestions(msg.id, msg.queryTopic || "", msg.questionIds || [])}
                        className="pat-action-btn"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "6px 14px",
                          borderRadius: "8px",
                          fontSize: "0.8125rem",
                          fontWeight: 600,
                          background: "rgba(59, 130, 246, 0.12)",
                          color: "#3b82f6",
                          border: "1px solid rgba(59, 130, 246, 0.28)",
                          cursor: loadingMoreId === msg.id ? "not-allowed" : "pointer",
                          transition: "all 0.15s ease"
                        }}
                      >
                        <RotateCw size={13} className={loadingMoreId === msg.id ? "pat-spin" : ""} />
                        <span>{loadingMoreId === msg.id ? "Loading Questions..." : "More Questions"}</span>
                      </button>
                    ) : (
                      <span
                        style={{
                          fontSize: "0.8125rem",
                          color: "var(--muted-text, #94a3b8)",
                          fontWeight: 500,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px"
                        }}
                      >
                        ✓ No more questions on this topic
                      </span>
                    )}
                  </div>
                )}

                {msg.grounded && msg.sender === "agent" && !msg.isQuestionMode && (
                  <div className="pat-card-footer">
                    <div className="pat-grounded-badge">
                      <GroundingRadarSvg />
                      <span>Grounded in Official Civil Services Reference</span>
                      <span className="pat-verified-dot" />
                      <span className="pat-verified-text">Authoritative Citation</span>
                    </div>
                  </div>
                )}
              </article>
            ))}

            {isLoading && (
              <div className="pat-stream-card pat-agent-card pat-loading-card">
                <div className="pat-loading-indicator">
                  <NeuralCoreSvg isThinking={true} />
                  <div className="pat-loading-text-stack">
                    <span className="pat-loading-primary">Synthesizing Official Intelligence…</span>
                    <span className="pat-loading-sub">Scanning knowledge archive & checking Prelims traps</span>
                  </div>
                  <TypingDots />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* ── Command Input Console ── */}
        <div className="pat-studio-console">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="pat-console-card"
          >
            {/* Mode Selector Tabs: Explainer Mode vs Question Mode + AI Engine Selector */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.5rem" }}>
              <div id="drawer-tour-mode-selector" className="pat-sk-mode-selector" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={chatMode === "explainer"}
                  onClick={() => setChatMode("explainer")}
                  className={`pat-sk-mode-tab ${chatMode === "explainer" ? "is-active" : ""}`}
                  title="Explainer Mode: Detailed summary, core thematic notes, matrix & traps"
                >
                  <BookOpen size={12} />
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
                  <HelpCircle size={12} />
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
            </div>

            <textarea
              id="drawer-tour-input-console"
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
                chatMode === "questions"
                  ? "Ask any topic for official exam questions (e.g. Indus Valley, Mauryan Kingdom)..."
                  : studyMode === "matrix"
                  ? "Compare dynasties, constitutional articles, or economic metrics…"
                  : studyMode === "trap"
                  ? "Ask about tricky MCQ statements or common examiner traps…"
                  : "Ask any civil services syllabus topic, economic stat, or exam query…"
              }
              rows={2}
              className="pat-clean-textarea"
              disabled={isLoading}
            />

            <div className="pat-console-card-bottom">
              <div className="pat-console-hints-clean">
                <span>Press <span className="pat-hint-key">Enter ↵</span> to analyze</span>
              </div>

              <button
                type="submit"
                disabled={!inputQuery.trim() || isLoading}
                className="pat-clean-send-btn"
                title="Send inquiry (Enter ↵)"
                aria-label="Send"
              >
                <Send size={14} />
              </button>
            </div>
          </form>

          <div className="pat-console-hints-clean">
            <span>Press <span className="pat-hint-key">Enter ↵</span> to analyze</span>
            <span className="pat-hint-dot">•</span>
            <span><span className="pat-hint-key">Shift + Enter</span> for new line</span>
            <span className="pat-hint-dot">•</span>
            <span><span className="pat-hint-key">⌘K</span> to toggle</span>
          </div>
        </div>
      </aside>

      {/* Interactive Feature Walkthrough Popover */}
      <FeatureTourPopover
        isOpen={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        steps={DRAWER_TOUR_STEPS}
      />
    </>
  );
}

const EMOJI_HEADING_PREFIXES = ["📌", "🗓️", "📊", "⚠️", "🎯", "📝", "🔑", "💡", "🏛️", "🔮", "❓", "⚖️", "📈", "🎨", "🔬"];

function isEmojiHeading(line: string): boolean {
  return EMOJI_HEADING_PREFIXES.some((emoji) => line.startsWith(emoji));
}

// ── Formatted Content Renderer ──────────────────────────────────────────────

function FormattedExamContent({ content }: { content: string }) {
  const formattedContent = formatMatchQuestionMarkdown(content);
  const lines = formattedContent.split("\n");
  const elements: React.ReactNode[] = [];
  let inTable = false;
  let tableRows: string[][] = [];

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

    // Emoji Section Headings (📌 At a Glance, 🏛️ Core Notes, 🎯 Questions, etc.)
    if (isEmojiHeading(trimmed)) {
      const isMcq = trimmed.includes("⚠️") || trimmed.toLowerCase().includes("mcq") || trimmed.toLowerCase().includes("trap");
      const isQuestion = trimmed.includes("🔮") || trimmed.includes("❓") || trimmed.includes("🎯") || trimmed.toLowerCase().includes("question") || trimmed.toLowerCase().includes("forecast");
      const headingText = trimmed.replace(/\*\*(.*?)\*\*/g, "$1");
      const modifierClass = isMcq ? "is-trap-heading" : isQuestion ? "is-question-heading" : "";
      elements.push(
        <div key={`eh-${index}`} className={`pat-emoji-heading ${modifierClass}`}>
          {headingText}
        </div>
      );
      return;
    }

    // Traps / Warning Alerts
    if (
      trimmed.includes("⚠️") ||
      trimmed.toLowerCase().includes("examiner trap") ||
      trimmed.toLowerCase().includes("pitfall")
    ) {
      elements.push(
        <div key={`trap-${index}`} className="pat-trap-box">
          <div className="pat-trap-icon-cell">
            <AlertTriangle size={15} className="pat-trap-icon" />
          </div>
          <div className="pat-trap-text">{renderInlineMarkdown(trimmed)}</div>
        </div>
      );
      return;
    }

    // Section Headers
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

    // Bullet points
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      elements.push(
        <div key={`li-${index}`} className="pat-bullet">
          <span className="pat-bullet-dot" />
          <span className="pat-bullet-text">{renderInlineMarkdown(trimmed.slice(2))}</span>
        </div>
      );
      return;
    }

    // Numbered lists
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

    // Standard Paragraph
    elements.push(
      <p key={`p-${index}`} className="pat-p">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  });

  if (inTable) flushTable("table-end");
  return <>{elements}</>;
}

// Inline Markdown Parser
function renderInlineMarkdown(text: string): React.ReactNode {
  if (text.includes("$") || /\\(?:times|div|frac|sqrt|left|right|pm|le|ge|ne|approx|circ|overline|alpha|beta|theta|pi)\b/.test(text)) {
    return <MathText text={text} />;
  }

  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="pat-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const codeParts = part.split(/(`.*?`)/g);
    if (codeParts.length > 1) {
      return codeParts.map((cPart, cIdx) => {
        if (cPart.startsWith("`") && cPart.endsWith("`")) {
          return <code key={`${i}-${cIdx}`} className="pat-code">{cPart.slice(1, -1)}</code>;
        }
        return cPart;
      });
    }
    return part;
  });
}
