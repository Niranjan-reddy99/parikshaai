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
} from "lucide-react";
import { API_BASE, apiFetch } from "../lib/api";
import { TypingDots } from "./ui/TypingDots";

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

export function AITutorChatDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [inputQuery, setInputQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [tickerIndex, setTickerIndex] = useState(0);
  const [studyMode, setStudyMode] = useState<"standard" | "matrix" | "trap">("standard");

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    return [
      {
        id: "welcome-agent",
        sender: "agent",
        text: "🏛️ **Pariksha AI Strategy Agent Active**\n\nI am your grounded Civil Services research studio. I synthesize authoritative, exam-ready intelligence with zero conversational fluff.\n\n🎯 **Core Capabilities:**\n- **Verified Data Points**: Extracted directly from official state surveys and standard curriculum material.\n- **Comparative Matrices**: High-contrast tables designed for rapid prelims & mains revision.\n- **Examiner Trap Alerts**: Specific callouts flagging the exact trick statements examiners use.\n\n*Choose a strategy pod below or ask any syllabus topic to begin.*",
        grounded: true,
        timestamp: new Date(),
      },
    ];
  });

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

  // Rotating prompt ticker for the capsule launcher
  useEffect(() => {
    const interval = setInterval(() => {
      setTickerIndex((prev) => (prev + 1) % TICKER_PROMPTS.length);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  // Global Keyboard Shortcuts (⌘K / Ctrl+K to toggle, Esc to close)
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
    if (!customPrompt) setInputQuery("");
    setIsLoading(true);

    try {
      const response = await apiFetch(`${API_BASE}/ai/grounded-tutor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: enrichedPrompt,
          exam_context: "Civil Services Examination",
          max_sources: 3,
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
      const agentMessage: ChatMessage = {
        id: `agent-${Date.now()}`,
        sender: "agent",
        text: data.response || "No response generated.",
        grounded: data.grounded ?? Boolean(data.sources?.length),
        timestamp: new Date(),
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
    setMessages([
      {
        id: "welcome-reset",
        sender: "agent",
        text: "🏛️ **Session Reset**\n\nAI Strategy Agent is ready for your next syllabus inquiry or official document analysis.",
        grounded: true,
        timestamp: new Date(),
      },
    ]);
  };

  return (
    <>
      {/* ── Floating Capsule Launcher ──────────────────────────────────────── */}
      <div
        id="ai-agent-launcher"
        onClick={() => setIsOpen(true)}
        className="pat-agent-capsule"
        role="button"
        tabIndex={0}
        aria-label="Open Pariksha AI Strategy Agent"
      >
        <div className="pat-capsule-glass">
          <NeuralCoreSvg isThinking={isLoading} />
          <div className="pat-capsule-content">
            <div className="pat-capsule-tag">
              <span className="pat-capsule-dot" />
              <span className="pat-capsule-title">PARIKSHA AI</span>
              <span className="pat-capsule-shield">VERIFIED</span>
            </div>
            <div className="pat-capsule-ticker">
              <span key={tickerIndex} className="pat-ticker-text">
                {TICKER_PROMPTS[tickerIndex]}
              </span>
            </div>
          </div>
          <div className="pat-capsule-kbadge" title="Keyboard Shortcut">
            <span>⌘K</span>
          </div>
        </div>
      </div>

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
                  <h3 className="pat-brand-name">Pariksha Strategy Studio</h3>
                  <span className="pat-version-chip">Agent 2.0</span>
                </div>
                <div className="pat-grounded-status">
                  <GroundingRadarSvg />
                  <span>Grounded in Official Civil Services Repository</span>
                </div>
              </div>
            </div>

            <div className="pat-header-window-tools">
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="pat-tool-btn hidden-mobile"
                title={isExpanded ? "Collapse to standard width" : "Expand to widescreen matrix (⌘E)"}
                aria-label="Expand Width"
              >
                {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                onClick={handleResetSession}
                className="pat-tool-btn"
                title="Reset conversation session"
                aria-label="Reset Session"
              >
                <RotateCcw size={15} />
              </button>
              <button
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
                onClick={() => setStudyMode("standard")}
                className={`pat-mode-btn ${studyMode === "standard" ? "active" : ""}`}
              >
                <Sparkles size={11} />
                <span>Executive Notes</span>
              </button>
              <button
                onClick={() => setStudyMode("matrix")}
                className={`pat-mode-btn ${studyMode === "matrix" ? "active" : ""}`}
              >
                <Layers size={11} />
                <span>Comparative Matrix</span>
              </button>
              <button
                onClick={() => setStudyMode("trap")}
                className={`pat-mode-btn ${studyMode === "trap" ? "active" : ""}`}
              >
                <AlertTriangle size={11} />
                <span>Trap Radar</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Studio Canvas / Message Stream ── */}
        <div className="pat-studio-canvas">
          {/* Strategy Action Pods (Show on initial state) */}
          {messages.length <= 1 && (
            <div className="pat-strategy-pods-section">
              <div className="pat-pods-header">
                <span className="pat-pods-title">Curated Strategy Inquiries</span>
                <span className="pat-pods-sub">1-Click Official Research</span>
              </div>
              <div className="pat-pods-grid">
                {STRATEGY_PODS.map((pod) => {
                  const IconComp = pod.icon;
                  return (
                    <button
                      key={pod.id}
                      onClick={() => handleSendMessage(pod.prompt)}
                      className={`pat-pod-card pat-pod-${pod.color}`}
                    >
                      <div className="pat-pod-top">
                        <div className="pat-pod-icon-wrap">
                          <IconComp size={16} />
                        </div>
                        <span className="pat-pod-badge">{pod.badge}</span>
                      </div>
                      <h4 className="pat-pod-heading">{pod.title}</h4>
                      <p className="pat-pod-desc">{pod.desc}</p>
                      <div className="pat-pod-action">
                        <span>Execute analysis</span>
                        <ArrowRight size={12} className="pat-pod-arrow" />
                      </div>
                    </button>
                  );
                })}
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
                        onClick={() => handleSpeak(msg.id, msg.text)}
                        className={`pat-action-btn ${playingId === msg.id ? "active-audio" : ""}`}
                        title={playingId === msg.id ? "Stop voice review" : "Listen to audio brief"}
                      >
                        {playingId === msg.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                        <span>{playingId === msg.id ? "Stop" : "Listen"}</span>
                      </button>

                      <button
                        onClick={() => handleToggleBookmark(msg.id)}
                        className={`pat-action-btn ${msg.bookmarked ? "active-bookmark" : ""}`}
                        title={msg.bookmarked ? "Bookmarked to Binder" : "Save to Revision Binder"}
                      >
                        {msg.bookmarked ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                        <span>{msg.bookmarked ? "Saved" : "Save"}</span>
                      </button>

                      <button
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
                </div>

                {msg.grounded && msg.sender === "agent" && (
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
                    <span className="pat-loading-sub">Scanning knowledge store & checking Prelims traps</span>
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
            className="pat-console-form"
          >
            <div className="pat-console-box">
              <textarea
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
                  studyMode === "matrix"
                    ? "Ask to compare any two civil services concepts, periods, or economic metrics…"
                    : studyMode === "trap"
                    ? "Ask about common examiner traps, tricky MCQ statements, or year confusions…"
                    : "Ask any civil services syllabus topic, economic survey stat, or state movement question…"
                }
                rows={2}
                className="pat-console-textarea"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={!inputQuery.trim() || isLoading}
                className="pat-console-send-btn"
                title="Analyze (Enter ↵)"
              >
                <Send size={15} />
              </button>
            </div>
          </form>

          <div className="pat-console-hints">
            <div className="pat-hint-item">
              <span className="pat-key-badge">Enter ↵</span>
              <span>to analyze</span>
            </div>
            <span className="pat-hint-sep">•</span>
            <div className="pat-hint-item">
              <span className="pat-key-badge">Shift + Enter</span>
              <span>for new line</span>
            </div>
            <span className="pat-hint-sep">•</span>
            <div className="pat-hint-item">
              <span className="pat-key-badge">⌘K</span>
              <span>toggle studio</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

// ── Formatted Content Renderer ──────────────────────────────────────────────

function FormattedExamContent({ content }: { content: string }) {
  const lines = content.split("\n");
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
