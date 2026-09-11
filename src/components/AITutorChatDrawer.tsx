import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  X,
  Send,
  RotateCcw,
  Copy,
  Check,
  BookOpen,
  AlertTriangle,
  ChevronRight,
  Maximize2,
  Minimize2,
  Zap,
  Shield,
} from "lucide-react";
import { API_BASE, apiFetch } from "../lib/api";
import { TypingDots } from "./ui/TypingDots";

interface MessageSource {
  title: string;
  uri?: string;
}

interface ChatMessage {
  id: string;
  sender: "user" | "tutor";
  text: string;
  sources?: MessageSource[];
  grounded?: boolean;
  timestamp: Date;
}

const QUICK_PROMPTS = [
  {
    title: "Telangana GSDP & Vision 2047",
    prompt: "What are Telangana's GSDP growth targets, key macro numbers, and the Vision 2047 roadmap as per Socio Economic Outlook 2026?",
    commission: "TSPSC",
    icon: "📊",
  },
  {
    title: "CURE–PURE–RARE Model",
    prompt: "Explain the CURE–PURE–RARE spatial planning model of Telangana with economic zones and exam significance.",
    commission: "TSPSC",
    icon: "🗺️",
  },
  {
    title: "G.O. 610 & Telangana Movement",
    prompt: "Explain the significance of G.O. 610, the Girglani Commission recommendations, and safeguards violated during the 1980s.",
    commission: "TSPSC",
    icon: "⚖️",
  },
  {
    title: "Article 32 vs Article 226",
    prompt: "Compare writ jurisdictions under Article 32 and Article 226. Highlight common Prelims trap statements.",
    commission: "UPSC",
    icon: "📜",
  },
];

export function AITutorChatDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedCommission, setSelectedCommission] = useState<"TSPSC" | "APPSC" | "UPSC" | "All">("TSPSC");
  const [inputQuery, setInputQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "intro-1",
      sender: "tutor",
      text: "👋 **Welcome to Pariksha AI Tutor!**\n\nI'm your grounded Civil Services mentor. Ask me any syllabus topic, government report, or socio-economic question.\n\n🎯 **What I deliver:**\n- Direct high-yield facts & numbers (no generic AI filler)\n- Clean tables & spatial models\n- Common **Examiner Traps** & Prelims pitfalls highlighted\n- Grounded in official reports (e.g., *Telangana Socio Economic Outlook 2026*)",
      timestamp: new Date(),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 200);
    }
  }, [isOpen]);

  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = customPrompt || inputQuery.trim();
    if (!textToSend || isLoading) return;

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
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
          prompt: textToSend,
          exam_context: selectedCommission === "All" ? "Civil Services Examination" : `${selectedCommission} Exam`,
          max_sources: 3,
        }),
      });

      if (!response.ok) {
        let errDetail = "";
        try {
          const errJson = await response.json();
          errDetail = errJson?.detail || errJson?.message || "";
        } catch {}
        throw new Error(errDetail || `Server status ${response.status}`);
      }

      const data = await response.json();
      const tutorMessage: ChatMessage = {
        id: `tutor-${Date.now()}`,
        sender: "tutor",
        text: data.response || "No response generated.",
        sources: data.sources || [],
        grounded: data.grounded ?? Boolean(data.sources?.length),
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, tutorMessage]);
    } catch (err: any) {
      const isColdStart = err?.message?.includes("502") || err?.message?.includes("504") || err?.message?.includes("Failed to fetch");
      const errNotice = isColdStart
        ? "⏳ **AI Service is Waking Up:**\nThe staging backend was in standby mode. Please wait 15–20 seconds and send your question again!"
        : `⚠️ **Notice:**\n${err?.message || "Could not complete search."}\n\n*If the staging backend just restarted, please try again in a few moments.*`;

      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: "tutor",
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

  const handleResetChat = () => {
    setMessages([
      {
        id: "intro-reset",
        sender: "tutor",
        text: "💬 Chat reset. What civil services topic or official report would you like to master today?",
        timestamp: new Date(),
      },
    ]);
  };

  const commissions = ["TSPSC", "APPSC", "UPSC", "All"] as const;

  return (
    <>
      {/* Floating Action Button */}
      <button
        id="ai-tutor-launcher"
        onClick={() => setIsOpen(true)}
        className="pat-fab"
        title="Ask Pariksha AI Tutor"
        aria-label="Open Pariksha AI Tutor"
      >
        <div className="pat-fab-inner">
          <div className="pat-fab-orb">
            <Sparkles size={17} className="pat-fab-icon" />
            <span className="pat-fab-pulse-dot" />
          </div>
          <div className="pat-fab-text-block">
            <span className="pat-fab-label">Ask AI Tutor</span>
            <span className="pat-fab-sublabel">Exam-Grounded</span>
          </div>
          <span className="pat-fab-arrow">›</span>
        </div>
      </button>

      {/* Backdrop */}
      {isOpen && (
        <div
          className="pat-backdrop"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Drawer */}
      <aside
        id="ai-tutor-drawer"
        className={`pat-drawer ${isOpen ? "open" : ""} ${isExpanded ? "expanded" : ""}`}
        aria-label="AI Tutor Chat Window"
      >
        {/* Header */}
        <div className="pat-header">
          <div className="pat-header-glow" />
          <div className="pat-header-top">
            <div className="pat-brand">
              <div className="pat-avatar">
                <div className="pat-avatar-hex">
                  <Sparkles size={18} className="pat-avatar-icon" />
                </div>
                <div className="pat-avatar-rings">
                  <span /><span /><span />
                </div>
              </div>
              <div className="pat-brand-info">
                <h3 className="pat-title">Pariksha AI</h3>
                <div className="pat-status-line">
                  <span className="pat-status-dot" />
                  <span className="pat-subtitle">Official Reports Grounded</span>
                </div>
              </div>
            </div>
            <div className="pat-header-actions">
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="pat-icon-btn hidden-mobile"
                title={isExpanded ? "Collapse" : "Expand"}
              >
                {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button onClick={handleResetChat} className="pat-icon-btn" title="Reset chat">
                <RotateCcw size={14} />
              </button>
              <button onClick={() => setIsOpen(false)} className="pat-icon-btn pat-close-btn" title="Close">
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Commission Tabs */}
          <div className="pat-commission-row">
            <div className="pat-commission-tabs">
              {commissions.map((comm) => (
                <button
                  key={comm}
                  onClick={() => setSelectedCommission(comm)}
                  className={`pat-ctab ${selectedCommission === comm ? "active" : ""}`}
                >
                  {comm}
                </button>
              ))}
            </div>
            <div className="pat-grounded-pill">
              <Shield size={9} />
              <span>Verified</span>
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="pat-messages">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`pat-msg-row ${msg.sender === "user" ? "user-row" : "tutor-row"}`}
            >
              {msg.sender === "tutor" && (
                <div className="pat-ai-orb">
                  <Sparkles size={10} />
                </div>
              )}

              <div className={`pat-bubble ${msg.sender === "user" ? "user-bubble" : "tutor-bubble"}`}>
                {msg.sender === "tutor" && (
                  <div className="pat-bubble-meta">
                    <span className="pat-sender-label">
                      <Zap size={9} />
                      AI Mentor
                    </span>
                    <button
                      onClick={() => handleCopy(msg.id, msg.text)}
                      className="pat-copy-btn"
                      title="Copy notes"
                    >
                      {copiedId === msg.id ? (
                        <><Check size={10} /> Copied</>
                      ) : (
                        <><Copy size={10} /> Copy</>
                      )}
                    </button>
                  </div>
                )}

                <div className="pat-bubble-body">
                  <FormattedExamContent content={msg.text} />
                </div>

                {msg.sources && msg.sources.length > 0 && (
                  <div className="pat-source-tag">
                    <BookOpen size={10} />
                    <span>{msg.sources.map((s) => s.title).join(", ")}</span>
                    <span className="pat-verified-badge">✓ Verified</span>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="pat-msg-row tutor-row">
              <div className="pat-ai-orb pat-ai-orb-pulse">
                <Sparkles size={10} />
              </div>
              <div className="pat-bubble tutor-bubble">
                <div className="pat-loading-row">
                  <TypingDots color="#818cf8" />
                  <span className="pat-loading-text">Consulting official references…</span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Prompts */}
        {messages.length <= 2 && !isLoading && (
          <div className="pat-quick-section">
            <div className="pat-quick-header">
              <Zap size={11} />
              <span>High-Yield Exam Topics</span>
            </div>
            <div className="pat-quick-grid">
              {QUICK_PROMPTS.map((qp, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setSelectedCommission(qp.commission as any);
                    handleSendMessage(qp.prompt);
                  }}
                  className="pat-quick-card"
                >
                  <span className="pat-quick-emoji">{qp.icon}</span>
                  <span className="pat-quick-title">{qp.title}</span>
                  <ChevronRight size={12} className="pat-quick-arrow" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input Area */}
        <div className="pat-input-zone">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="pat-input-form"
          >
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
              placeholder={`Ask any ${selectedCommission} concept, stat, or report…`}
              rows={2}
              className="pat-textarea"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="pat-send-btn"
              title="Send (Enter)"
            >
              <Send size={14} />
            </button>
          </form>
          <div className="pat-input-footer">
            <span className="pat-footer-hint">Enter ↵ to send</span>
            <div className="pat-footer-badge">
              <Shield size={9} />
              <span>GenAI App Builder</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

// ── Formatted Content Renderer ─────────────────────────────────────────────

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

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      inTable = true;
      tableRows.push(trimmed.slice(1, -1).split("|").map((c) => c.trim()));
      return;
    } else if (inTable) {
      inTable = false;
      flushTable(`table-${index}`);
    }

    if (!trimmed) {
      elements.push(<div key={`sp-${index}`} className="pat-spacer" />);
      return;
    }

    if (
      trimmed.includes("⚠️") ||
      trimmed.toLowerCase().includes("examiner trap") ||
      trimmed.toLowerCase().includes("pitfall")
    ) {
      elements.push(
        <div key={`trap-${index}`} className="pat-trap-box">
          <AlertTriangle size={13} className="pat-trap-icon" />
          <div>{renderInlineMarkdown(trimmed)}</div>
        </div>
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

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      elements.push(
        <div key={`li-${index}`} className="pat-bullet">
          <span className="pat-bullet-dot" />
          <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
        </div>
      );
      return;
    }

    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={`num-${index}`} className="pat-numbered">
          <span className="pat-num-idx">{numMatch[1]}.</span>
          <span>{renderInlineMarkdown(numMatch[2])}</span>
        </div>
      );
      return;
    }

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
