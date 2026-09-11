import React, { useState, useEffect, useRef } from "react";
import {
  Send,
  RotateCcw,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Bookmark,
  BookmarkCheck,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  AlertTriangle,
  FileText,
  Layers,
  Compass,
  Mic,
  MicOff,
  Radio,
} from "lucide-react";
import { API_BASE, apiFetch } from "../lib/api";
import { TypingDots } from "../components/ui/TypingDots";

// ── Custom Animated Vector SVGs & Strategic Intelligence Visual ─────────────

function NeuralCoreSvg({ isThinking = false, size = 38 }: { isThinking?: boolean; size?: number }) {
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

function StrategicHeroVisual({ isThinking = false, isListening = false }: { isThinking?: boolean; isListening?: boolean }) {
  return (
    <div className="pat-strategic-hero-visual">
      {/* Outer ambient radiant backdrop glow */}
      <div className={`pat-hero-backdrop-aurora ${isListening ? "is-listening-glow" : ""} ${isThinking ? "is-thinking-glow" : ""}`} />

      {/* Luminous Organic AI Celestial Core (Border-free) */}
      <div className="pat-hero-celestial-wrap">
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

        {/* Dynamic Voice Waveform Equalizer (shown below orb when listening) */}
        {isListening && (
          <div className="pat-hero-equalizer">
            <span className="pat-eq-bar eq-1" />
            <span className="pat-eq-bar eq-2" />
            <span className="pat-eq-bar eq-3" />
            <span className="pat-eq-bar eq-4" />
            <span className="pat-eq-bar eq-5" />
          </div>
        )}
      </div>

      {/* Sleek Status Capsule Pill */}
      <div className={`pat-hero-status-pill ${isListening ? "is-live-voice" : ""}`}>
        <span className="pat-hero-pulse-dot" />
        <span className="pat-hero-status-label">
          {isListening ? "Listening to Voice…" : isThinking ? "Synthesizing Intelligence…" : "AI Strategic Core • Active"}
        </span>
      </div>
    </div>
  );
}

// ── Types ───────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  sender: "user" | "agent";
  text: string;
  timestamp: Date;
  bookmarked?: boolean;
}

// ── Curated Bento Inquiry Prompts ───────────────────────────────────────────

const BENTO_CARDS = [
  {
    id: "movement",
    tag: "Telangana Movement",
    badge: "Paper VI",
    title: "1969 Movement Timeline",
    desc: "Key committees, Wanchoo report & G.O. 36 safeguards",
    prompt: "Explain the timeline, key committees (Bhargava, Wanchoo), and G.O. 36 of the 1969 Telangana Movement.",
    icon: FileText,
    accent: "blue",
  },
  {
    id: "dynasty",
    tag: "Ancient History",
    badge: "Paper II",
    title: "Dynastic Comparison",
    desc: "Ikshvakus vs Satavahanas governance & faith matrix",
    prompt: "Create a comparative matrix between Ikshvaku Dynasty and Satavahana Dynasty covering administration, religion, art, and key rulers.",
    icon: Layers,
    accent: "purple",
  },
  {
    id: "traps",
    tag: "Prelims Trap Radar",
    badge: "High Yield",
    title: "Mahayana Buddhism Traps",
    desc: "Nagarjuna period, royal patronage & MCQ distractors",
    prompt: "Who was associated with the Golden Era in the history of Mahayana Buddhism in South India, and what are common examiner traps?",
    icon: AlertTriangle,
    accent: "amber",
  },
  {
    id: "survey",
    tag: "Socio-Economic Outlook",
    badge: "Economy",
    title: "State Economic Survey",
    desc: "GSDP growth, per capita income & agriculture stats",
    prompt: "Summarize the latest Telangana Socio-Economic Outlook: Per Capita Income, GSDP growth, and sectoral contribution.",
    icon: Compass,
    accent: "emerald",
  },
];

export interface AICopilotViewProps {
  onBack?: () => void;
  setView?: (view: any) => void;
}

export function AICopilotView({ onBack, setView }: AICopilotViewProps = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputQuery, setInputQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  // Voice Mode states
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechTranscript, setSpeechTranscript] = useState("");
  const recognitionRef = useRef<any>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-scroll on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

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
        setSpeechTranscript(transcript);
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
      setSpeechTranscript("");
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
    setSpeechTranscript("");
    setIsLoading(true);

    try {
      const response = await apiFetch(`${API_BASE}/ai/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: query,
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

      const agentMessage: ChatMessage = {
        id: `agent-${Date.now()}`,
        sender: "agent",
        text: responseText,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, agentMessage]);

      // If voice mode is active, automatically read the briefing back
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

  // ── Ultra-Clean Command Console (ChatGPT / Claude style) ───────────────────
  const renderCommandConsole = () => (
    <div className="pat-console-wrapper">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="pat-console-card"
      >
        {/* Textarea Input */}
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
            isListening
              ? "Listening… speak your query aloud"
              : "Ask any civil services question, syllabus concept, or strategy query…"
          }
          rows={2}
          className="pat-clean-textarea"
          disabled={isLoading}
        />

        {/* Bottom Actions Toolbar */}
        <div className="pat-console-card-bottom">
          <div className="pat-console-bottom-left">
            <span className="pat-console-hints-text">
              {isListening ? (
                <span className="pat-voice-pulse-status">🎙️ Listening to your voice… Speak clearly</span>
              ) : (
                <>Press <span className="pat-hint-key">Enter ↵</span> to analyze <span className="pat-hint-dot">•</span> <span className="pat-hint-key">Shift + Enter</span> for new line</>
              )}
            </span>
          </div>

          <div className="pat-console-actions-right">
            {/* Voice Dictation Button */}
            <button
              type="button"
              onClick={toggleListening}
              className={`pat-mic-action-btn ${isListening ? "is-active-mic" : ""}`}
              title={isListening ? "Stop listening" : "Click to speak with voice"}
              aria-label="Voice input"
            >
              {isListening ? <MicOff size={14} /> : <Mic size={14} />}
              <span className="pat-mic-action-label">{isListening ? "Listening…" : "Voice"}</span>
            </button>

            {/* Send Button */}
            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="pat-clean-send-btn"
              title="Send inquiry (Enter ↵)"
              aria-label="Send inquiry"
            >
              <Send size={15} />
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  return (
    <div className={`pat-page-container ${messages.length === 0 ? "is-empty-hero" : "has-messages"}`}>
      {/* Ambient background glow */}
      <div className="pat-page-ambient-glow" />

      {/* Top Navigation Strip with Back Button & Session Controls */}
      <div className="pat-top-bar">
        <div className="pat-top-left">
          <button
            type="button"
            onClick={handleBack}
            className="pat-back-btn"
            title="Back to previous page"
            aria-label="Back"
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
        </div>

        <div className="pat-top-branding">
          <div className="pat-top-badge">
            <Sparkles size={12} className="pat-badge-sparkle" />
            <span>AI Strategy Copilot</span>
          </div>
        </div>

        <div className="pat-top-actions">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleResetSession}
              className="pat-new-chat-btn"
              title="Start a fresh inquiry session"
            >
              <RotateCcw size={12} />
              <span>New Session</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Workspace Body */}
      <main className="pat-page-body">
        {messages.length === 0 ? (
          <div className="pat-page-hero">
            <StrategicHeroVisual isThinking={isLoading} isListening={isListening} />

            <h1 className="pat-hero-headline">Where would you like to strategize today?</h1>
            <p className="pat-hero-subtitle">
              Deconstruct civil services syllabus concepts, explore comparative frameworks, or detect examiner MCQ traps.
            </p>

            {/* Prime Command Console */}
            {renderCommandConsole()}

            {/* Suggested Inquiry Starters */}
            <div className="pat-starters-section">
              <div className="pat-starters-header">
                <span className="pat-starters-title">Explore High-Yield Frameworks</span>
              </div>

              <div className="pat-bento-grid">
                {BENTO_CARDS.map((card) => {
                  const IconComp = card.icon;
                  return (
                    <div
                      key={card.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSendMessage(card.prompt)}
                      className={`pat-bento-card theme-${card.accent}`}
                    >
                      <div className="pat-bento-card-top">
                        <div className="pat-bento-tag-wrap">
                          <span className={`pat-bento-tag tag-${card.accent}`}>
                            <span className={`pat-bento-dot dot-${card.accent}`} />
                            <span>{card.tag}</span>
                          </span>
                          <span className="pat-bento-badge">{card.badge}</span>
                        </div>

                        <div className={`pat-bento-icon-cell icon-${card.accent}`}>
                          <IconComp size={13} />
                        </div>
                      </div>

                      <div className="pat-bento-card-body">
                        <h3 className="pat-bento-title">{card.title}</h3>
                        <p className="pat-bento-desc">{card.desc}</p>
                      </div>

                      <div className="pat-bento-card-footer">
                        <span className="pat-bento-action-label">Strategize with AI</span>
                        <div className="pat-bento-arrow-circle">
                          <ArrowRight size={11} className="pat-bento-arrow" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="pat-card-stream">
            {messages.map((msg) => (
              <article
                key={msg.id}
                className={`pat-stream-card ${msg.sender === "user" ? "pat-user-card" : "pat-agent-card"}`}
              >
                {msg.sender === "agent" && (
                  <div className="pat-card-header">
                    <div className="pat-agent-badge">
                      <NeuralCoreSvg size={20} />
                      <span className="pat-agent-name">Pariksha Strategy Synthesis</span>
                    </div>

                    <div className="pat-card-actions">
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg.id, msg.text)}
                        className={`pat-action-btn ${playingId === msg.id ? "active-audio" : ""}`}
                        title={playingId === msg.id ? "Stop voice review" : "Listen to audio briefing"}
                      >
                        {playingId === msg.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                        <span>{playingId === msg.id ? "Stop" : "Listen"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(msg.id)}
                        className={`pat-action-btn ${msg.bookmarked ? "active-bookmark" : ""}`}
                        title={msg.bookmarked ? "Saved to Binder" : "Save to Revision Binder"}
                      >
                        {msg.bookmarked ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                        <span>{msg.bookmarked ? "Saved" : "Save"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        className="pat-action-btn"
                        title="Copy formatted markdown"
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
              </article>
            ))}

            {isLoading && (
              <div className="pat-stream-card pat-agent-card pat-loading-card">
                <div className="pat-loading-indicator">
                  <NeuralCoreSvg isThinking={true} size={24} />
                  <div className="pat-loading-text-stack">
                    <span className="pat-loading-primary">Synthesizing Official Intelligence…</span>
                    <span className="pat-loading-sub">Cross-referencing syllabus archives & scanning Prelims traps</span>
                  </div>
                  <TypingDots />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </main>

      {/* Docked Sticky Command Console - ONLY active during conversation */}
      {messages.length > 0 && (
        <footer className="pat-page-footer is-chat-footer">
          {renderCommandConsole()}
        </footer>
      )}
    </div>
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
