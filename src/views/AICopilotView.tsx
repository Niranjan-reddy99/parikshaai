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
  Globe,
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

  // Scroll so the newest thing is readable: a new answer from its top, otherwise the end of the chat.
  const lastMessage = messages[messages.length - 1];
  useEffect(() => {
    if (!lastMessage) return;
    if (!isLoading && lastMessage.sender === "agent") {
      document.getElementById(`cp-msg-${lastMessage.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [lastMessage?.id, isLoading]);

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

  const pickCommission = (id: TargetCommission) => {
    setTargetCommission(id);
    try {
      localStorage.setItem("pariksha_ai_commission", id);
    } catch {}
  };

  const pickBatch = (size: number) => {
    setQuestionBatchSize(size);
    try {
      localStorage.setItem("pariksha_ai_question_batch", String(size));
    } catch {}
  };

  const lastUserTopic = [...messages].reverse().find((m) => m.sender === "user")?.text;

  return (
    <div className={`cp ${messages.length === 0 ? "cp-is-empty" : "cp-is-chat"}`}>
      <header className="cp-top">
        <button type="button" onClick={handleBack} className="cp-top-btn" aria-label="Back">
          <ArrowLeft size={17} />
          <span className="cp-top-btn-label">Back</span>
        </button>

        <div className="cp-top-title">
          <Sparkles size={15} aria-hidden="true" />
          <span>Ask Pariksha AI</span>
          <span className="cp-plan-pill" data-locked={!isPremium || undefined}>
            <Zap size={11} aria-hidden="true" />
            {isPremium ? "Unlimited" : "Premium"}
          </span>
        </div>

        <div className="cp-top-right">
          {messages.length > 0 && (
            <button type="button" onClick={handleResetSession} className="cp-top-btn" aria-label="New chat">
              <RotateCcw size={15} />
              <span className="cp-top-btn-label">New chat</span>
            </button>
          )}
          <button type="button" onClick={() => setShowTour(true)} className="cp-top-btn cp-top-icon" aria-label="How it works">
            <HelpCircle size={16} />
          </button>
        </div>
      </header>

      <main className="cp-main">
        {messages.length === 0 ? (
          <div className="cp-empty">
            <section className="cp-hero">
              <div className="cp-hero-copy">
                <span className="cp-hero-kicker"><Sparkles size={13} /> Real previous-year questions</span>
                <h1>What topic do you want to practise?</h1>
                <p>Type a syllabus topic. Pariksha AI finds real previous-year questions on it. Tap an option to check your answer.</p>
                <span className="cp-hero-mini">Real previous-year questions on any topic. Tap an option to check.</span>
              </div>
              <Chiluka mood="wave" size={108} className="cp-hero-mascot" />
              <ol className="cp-steps">
                <li><b>1</b>Type a topic</li>
                <li><b>2</b>Get real exam questions</li>
                <li><b>3</b>Tap to check</li>
              </ol>
            </section>

            {!isPremium && (
              <div className="cp-upsell">
                <span className="cp-upsell-badge" aria-hidden="true"><Sparkles size={18} /></span>
                <div className="cp-upsell-copy">
                  <h3>Ask Pariksha AI is part of Premium</h3>
                  <p>Premium lets you ask about any topic and practise its previous-year questions, with explanations.</p>
                </div>
                <button type="button" className="cp-btn" onClick={onOpenPremium || (() => setView?.("premium"))}>
                  See Premium plans
                </button>
              </div>
            )}

            <section className="cp-block">
              <h2 className="cp-label">Exam</h2>
              <div id="tour-commission-selector" className="cp-exams" role="tablist" aria-label="Exam">
                {COMMISSION_SCOPES.map((comm) => {
                  const isActive = targetCommission === comm.id;
                  return (
                    <button
                      key={comm.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-on={isActive || undefined}
                      onClick={() => pickCommission(comm.id)}
                      className="cp-exam"
                    >
                      <span className="cp-exam-emoji" aria-hidden="true">{comm.emoji}</span>
                      <span className="cp-exam-long">{comm.label}</span>
                      <span className="cp-exam-short">{comm.id === "ALL" ? "All" : comm.id}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="cp-block">
              <h2 className="cp-label">Popular topics</h2>
              <div className="cp-topics">
                {QUICK_TOPIC_PROMPTS.map((starter) => (
                  <button
                    key={starter.title}
                    type="button"
                    className="cp-topic"
                    onClick={() => void handleSendMessage(starter.query)}
                  >
                    <span className="cp-topic-emoji" aria-hidden="true">{starter.emoji}</span>
                    <span className="cp-topic-title">{starter.title}</span>
                    <ArrowUp size={15} className="cp-topic-go" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="cp-stream">
            {messages.map((msg) =>
              msg.sender === "user" ? (
                <div key={msg.id} id={`cp-msg-${msg.id}`} className="cp-row cp-row-user">
                  <div className="cp-user-bubble">{msg.text}</div>
                </div>
              ) : (
                <div key={msg.id} id={`cp-msg-${msg.id}`} className="cp-row cp-row-agent">
                  <article className="cp-answer">
                    <header className="cp-answer-head">
                      <div className="cp-answer-who">
                        <Chiluka mood="idle" size={34} />
                        <div>
                          <b>Pariksha AI</b>
                          {msg.isQuestionMode && (
                            <small>{msg.questionIds?.length ?? 0} previous-year question{(msg.questionIds?.length ?? 0) === 1 ? "" : "s"}</small>
                          )}
                        </div>
                      </div>
                      <div className="cp-answer-actions">
                        <button
                          type="button"
                          onClick={() => handleSpeak(msg.id, msg.text)}
                          className="cp-act"
                          data-on={playingId === msg.id || undefined}
                          aria-label={playingId === msg.id ? "Stop reading aloud" : "Read aloud"}
                        >
                          {playingId === msg.id ? <VolumeX size={14} /> : <Volume2 size={14} />}
                          <span>{playingId === msg.id ? "Stop" : "Listen"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleBookmark(msg.id)}
                          className="cp-act"
                          data-saved={msg.bookmarked || undefined}
                          aria-label={msg.bookmarked ? "Saved" : "Save"}
                        >
                          {msg.bookmarked ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                          <span>{msg.bookmarked ? "Saved" : "Save"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="cp-act"
                          aria-label="Copy"
                        >
                          {copiedId === msg.id ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    </header>

                    <div className="cp-md">
                      <FormattedExamContent content={msg.text} />
                    </div>

                    {msg.isQuestionMode && (
                      <footer className="cp-answer-foot">
                        {msg.hasMore !== false ? (
                          <button
                            type="button"
                            disabled={loadingMoreId === msg.id}
                            onClick={() => handleLoadMoreQuestions(msg.id, msg.queryTopic || "", msg.questionIds || [])}
                            className="cp-more"
                          >
                            <RotateCw size={15} className={loadingMoreId === msg.id ? "cp-spin" : ""} />
                            {loadingMoreId === msg.id ? "Finding more questions…" : `${questionBatchSize} more questions`}
                          </button>
                        ) : (
                          <span className="cp-ended"><Check size={15} /> That is every question we have on this topic</span>
                        )}
                      </footer>
                    )}
                  </article>
                </div>
              )
            )}

            {isLoading && (
              <div className="cp-row cp-row-agent">
                <div className="cp-thinking" role="status">
                  <div className="cp-thinking-head">
                    <Chiluka mood="think" size={38} />
                    <span>
                      Finding questions{lastUserTopic ? <> on <b>{lastUserTopic.length > 48 ? `${lastUserTopic.slice(0, 48)}…` : lastUserTopic}</b></> : null}
                      <span className="cp-dots" aria-hidden="true"><i /><i /><i /></span>
                    </span>
                  </div>
                  <span className="cp-skel" style={{ width: "92%" }} />
                  <span className="cp-skel" style={{ width: "76%" }} />
                  <span className="cp-skel" style={{ width: "58%" }} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} className="cp-stream-end" />
          </div>
        )}
      </main>

      <footer className="cp-dock">
        <form
          className="cp-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
        >
          <textarea
            id="tour-input-console"
            ref={inputRef}
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSendMessage();
              }
            }}
            placeholder={
              !isPremium
                ? "Ask Pariksha AI is part of Premium"
                : isListening
                ? "Listening… say the topic"
                : "Type a topic, like Repo Rate"
            }
            rows={1}
            className="cp-input"
            aria-label="Topic"
            disabled={isLoading || !isPremium}
          />
          <div className="cp-composer-bar">
            <label className="cp-select" title="Exam">
              <Globe size={14} aria-hidden="true" />
              <select value={targetCommission} onChange={(e) => pickCommission(e.target.value as TargetCommission)} aria-label="Exam">
                {COMMISSION_SCOPES.map((c) => (
                  <option key={c.id} value={c.id}>{c.id === "ALL" ? "All exams" : c.shortLabel}</option>
                ))}
              </select>
              <ChevronDown size={13} aria-hidden="true" />
            </label>
            <label className="cp-select" title="Questions per answer">
              <Zap size={14} aria-hidden="true" />
              <select value={questionBatchSize} onChange={(e) => pickBatch(Number(e.target.value))} aria-label="Questions per answer">
                {[5, 10, 15].map((n) => (
                  <option key={n} value={n}>{n} questions</option>
                ))}
              </select>
              <ChevronDown size={13} aria-hidden="true" />
            </label>
            {isListening && <span className="cp-listening"><i /> Listening</span>}
            <span className="cp-bar-gap" />
            <button
              id="tour-mic-btn"
              type="button"
              onClick={toggleListening}
              className="cp-mic"
              data-on={isListening || undefined}
              aria-label={isListening ? "Stop listening" : "Ask by voice"}
            >
              {isListening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="cp-send"
              aria-label="Find questions"
            >
              {isLoading ? <span className="cp-send-spinner" /> : <ArrowUp size={18} strokeWidth={2.8} />}
            </button>
          </div>
        </form>
      </footer>

      <FeatureTourPopover
        isOpen={showTour}
        onClose={dismissTour}
        onComplete={dismissTour}
        steps={AI_COPILOT_TOUR_STEPS}
      />
    </div>
  );
}

// ── Answer renderer ─────────────────────────────────────────────────────────
// Turns the AI's markdown into the answer card. Multiple-choice questions
// ("**Q1.** …", options "(a) …", "✅ **Answer: (c) …**") become a tappable
// question: the student picks an option first, then the answer is shown.

const EMOJI_HEADING_PREFIXES = ["📌", "🗓️", "📊", "⚠️", "🎯", "📝", "🔑", "💡", "🏛️", "🔮", "❓", "⚖️", "📈", "🎨", "🔬", "⏳"];

const QUESTION_START = /^(?:\*\*)?\s*Q\.?\s*(\d+)\s*[.):]?\s*(?:\*\*)?\s*(.*)$/i;
const OPTION_LINE = /^(?:\*\*)?\(?([a-eA-E])[).](?:\*\*)?\s+(.+?)(?:\*\*)?$/;
const ANSWER_LINE = /answer[^a-z0-9]*\(?([a-e])(?:\)|\.|\b)/i;

function isEmojiHeading(line: string): boolean {
  return EMOJI_HEADING_PREFIXES.some((emoji) => line.startsWith(emoji));
}

interface McqData {
  number: string | null;
  stemLines: string[];
  options: { letter: string; text: string }[];
  answer: string | null;
  answerLine: string | null;
}

/** Reads one multiple-choice question starting at `start`. Returns null when the lines there are not one. */
function readMcq(lines: string[], start: number): { mcq: McqData; end: number } | null {
  const first = lines[start].trim();
  const qMatch = first.match(QUESTION_START);
  const startsWithOption = OPTION_LINE.test(first);
  if (!qMatch && !startsWithOption) return null;

  const mcq: McqData = { number: qMatch ? qMatch[1] : null, stemLines: [], options: [], answer: null, answerLine: null };
  let i = start;
  if (qMatch) {
    if (qMatch[2]) mcq.stemLines.push(qMatch[2]);
    i += 1;
    // Stem continues until the first option line.
    while (i < lines.length) {
      const t = lines[i].trim();
      if (OPTION_LINE.test(t)) break;
      if (QUESTION_START.test(t) || isEmojiHeading(t) || t === "---" || ANSWER_LINE.test(t)) return null;
      mcq.stemLines.push(lines[i]);
      i += 1;
    }
  }

  // Options, allowing blank lines between them.
  let lastUsed = i - 1;
  while (i < lines.length) {
    const t = lines[i].trim();
    const opt = t.match(OPTION_LINE);
    if (opt) {
      mcq.options.push({ letter: opt[1].toLowerCase(), text: opt[2] });
      lastUsed = i;
      i += 1;
      continue;
    }
    if (!t) { i += 1; continue; }
    break;
  }
  if (mcq.options.length < 2) return null;

  // Optional answer line right after the options.
  let j = lastUsed + 1;
  while (j < lines.length && !lines[j].trim()) j += 1;
  if (j < lines.length) {
    const t = lines[j].trim();
    const a = t.match(ANSWER_LINE);
    if (a && !QUESTION_START.test(t) && t.length < 240) {
      const letter = a[1].toLowerCase();
      if (mcq.options.some((o) => o.letter === letter)) {
        mcq.answer = letter;
        mcq.answerLine = t;
        lastUsed = j;
      }
    }
  }
  return { mcq, end: lastUsed };
}

function McqBlock({ mcq }: { mcq: McqData }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const canPlay = Boolean(mcq.answer);
  const shown = canPlay && (revealed || picked !== null);
  const correctOption = mcq.options.find((o) => o.letter === mcq.answer);
  const gotIt = picked !== null && picked === mcq.answer;

  return (
    <div className="cp-q" data-done={shown || undefined}>
      <div className="cp-q-stem">
        {mcq.number && <span className="cp-q-num">Q{mcq.number}</span>}
        <div className="cp-q-stem-body">{renderMarkdownLines(mcq.stemLines, `stem-${mcq.number ?? "x"}`, false)}</div>
      </div>
      <div className="cp-q-options" role={canPlay ? "radiogroup" : undefined}>
        {mcq.options.map((o) => {
          let state: string | undefined;
          if (shown) {
            if (o.letter === mcq.answer) state = "right";
            else if (o.letter === picked) state = "wrong";
            else state = "dim";
          }
          const body = (
            <>
              <span className="cp-q-letter">{o.letter.toUpperCase()}</span>
              <span className="cp-q-text">{renderInlineMarkdown(o.text)}</span>
              {state === "right" && <Check size={16} strokeWidth={3} className="cp-q-mark" aria-hidden="true" />}
            </>
          );
          return canPlay ? (
            <button
              key={o.letter}
              type="button"
              role="radio"
              aria-checked={picked === o.letter}
              className="cp-q-opt"
              data-state={state}
              disabled={shown}
              onClick={() => setPicked(o.letter)}
            >
              {body}
            </button>
          ) : (
            <div key={o.letter} className="cp-q-opt" data-static>
              {body}
            </div>
          );
        })}
      </div>
      {canPlay && !shown && (
        <div className="cp-q-hint">
          <span>Tap an option to check your answer</span>
          <button type="button" onClick={() => setRevealed(true)}>Show answer</button>
        </div>
      )}
      {shown && correctOption && (
        <div className="cp-q-result" data-good={gotIt || undefined} role="status">
          <b>{picked === null ? "Answer" : gotIt ? "Correct!" : "Not quite."}</b>
          <span>
            {picked !== null && !gotIt ? "The answer is " : ""}<span className="cp-q-result-letter">{correctOption.letter.toUpperCase()}</span> {renderInlineMarkdown(correctOption.text)}
          </span>
        </div>
      )}
      {!canPlay && mcq.answerLine && <p className="cp-md-p">{renderInlineMarkdown(mcq.answerLine)}</p>}
    </div>
  );
}

function renderMarkdownLines(lines: string[], keyPrefix: string, detectMcq: boolean): React.ReactNode[] {
  const elements: React.ReactNode[] = [];
  let tableRows: string[][] = [];
  let inTrapSection = false;

  const flushTable = (key: string) => {
    if (tableRows.length === 0) return;
    const [headerRow, ...bodyRows] = tableRows.filter((r) => !r.every((c) => /^[ -:]+$/.test(c)));
    elements.push(
      <div key={key} className="cp-md-table-wrap">
        <table className="cp-md-table">
          {headerRow && (
            <thead>
              <tr>{headerRow.map((col, idx) => <th key={idx}>{renderInlineMarkdown(col)}</th>)}</tr>
            </thead>
          )}
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx}>{row.map((cell, cIdx) => <td key={cIdx}>{renderInlineMarkdown(cell)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableRows = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    const key = `${keyPrefix}-${index}`;

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      tableRows.push(trimmed.slice(1, -1).split("|").map((c) => c.trim()));
      continue;
    }
    flushTable(`${key}-table`);

    if (!trimmed) continue;

    if (detectMcq) {
      const read = readMcq(lines, index);
      if (read) {
        elements.push(<McqBlock key={`${key}-q`} mcq={read.mcq} />);
        index = read.end;
        continue;
      }
    }

    if (trimmed === "---" || trimmed === "***") {
      elements.push(<hr key={key} className="cp-md-rule" />);
      inTrapSection = false;
      continue;
    }

    const imgMatch = trimmed.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      elements.push(
        <figure key={key} className="cp-md-figure">
          <img src={imgMatch[2]} alt={imgMatch[1]} loading="lazy" />
          {imgMatch[1] && <figcaption>{imgMatch[1]}</figcaption>}
        </figure>
      );
      continue;
    }

    if (isEmojiHeading(trimmed)) {
      const lower = trimmed.toLowerCase();
      const isTrap = trimmed.startsWith("⚠️") || lower.includes("trap");
      inTrapSection = isTrap;
      const headingText = trimmed.replace(/\*\*(.*?)\*\*/g, "$1");
      elements.push(
        <div key={key} className="cp-md-heading" data-trap={isTrap || undefined}>
          {headingText}
        </div>
      );
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      elements.push(
        <h3 key={key} className="cp-md-h">{renderInlineMarkdown(hMatch[2])}</h3>
      );
      continue;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      elements.push(
        <div key={key} className="cp-md-li" data-trap={inTrapSection || undefined}>
          <span className="cp-md-dot" aria-hidden="true" />
          <span>{renderInlineMarkdown(bulletMatch[1])}</span>
        </div>
      );
      continue;
    }

    const numMatch = trimmed.match(/^(\d+)[.)]\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={key} className="cp-md-li cp-md-num">
          <span className="cp-md-idx">{numMatch[1]}</span>
          <span>{renderInlineMarkdown(numMatch[2])}</span>
        </div>
      );
      continue;
    }

    if (trimmed.startsWith("**") && trimmed.endsWith("**") && !trimmed.slice(2, -2).includes("**")) {
      elements.push(<div key={key} className="cp-md-sub">{trimmed.slice(2, -2)}</div>);
      continue;
    }

    elements.push(
      <p key={key} className="cp-md-p" data-trap={inTrapSection || undefined}>
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  }
  flushTable(`${keyPrefix}-table-end`);
  return elements;
}

function FormattedExamContent({ content }: { content: string }) {
  const lines = formatMatchQuestionMarkdown(content).split("\n");
  return <>{renderMarkdownLines(lines, "md", true)}</>;
}

function renderInlineMarkdown(text: string): React.ReactNode {
  if (text.includes("$") || /\\(?:times|div|frac|sqrt|left|right|pm|le|ge|ne|approx|circ|overline|alpha|beta|theta|pi)\b/.test(text)) {
    return <MathText text={text} />;
  }
  const parts = text.split(/(\*\*.*?\*\*|`.*?`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={i} className="cp-md-code">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}
