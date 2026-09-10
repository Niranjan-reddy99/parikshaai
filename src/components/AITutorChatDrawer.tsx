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
  },
  {
    title: "CURE–PURE–RARE Model",
    prompt: "Explain the CURE–PURE–RARE spatial planning model of Telangana with economic zones and exam significance.",
    commission: "TSPSC",
  },
  {
    title: "G.O. 610 & Telangana Movement",
    prompt: "Explain the significance of G.O. 610, the Girglani Commission recommendations, and safeguards violated during the 1980s.",
    commission: "TSPSC",
  },
  {
    title: "Article 32 vs Article 226",
    prompt: "Compare writ jurisdictions under Article 32 and Article 226. Highlight common Prelims trap statements.",
    commission: "UPSC",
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
      text: "👋 **Welcome to Pariksha AI Tutor!**\n\nI am your grounded Civil Services Mentor. Ask me any syllabus topic, government report, or socio-economic question.\n\n🎯 **Exam-Oriented Guarantee:**\n- Direct high-yield facts & numbers (no generic AI filler)\n- Clean tables & spatial models\n- Common **Examiner Traps** & Prelims pitfalls highlighted\n- Grounded in official reports (e.g., *Telangana Socio Economic Outlook 2026*)",
      timestamp: new Date(),
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-scroll when new messages arrive
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, isLoading]);

  // Focus input when drawer opens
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
        throw new Error(`Server returned ${response.status}`);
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
      console.error("AI Tutor error:", err);
      const errorMessage: ChatMessage = {
        id: `err-${Date.now()}`,
        sender: "tutor",
        text: "⚠️ **Connection Notice:**\nUnable to reach the AI Knowledge Layer right now. Please ensure the backend is running with Vertex AI Search configured.",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMessage]);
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

  return (
    <>
      {/* Floating Action Launcher Button */}
      <button
        id="ai-tutor-launcher"
        onClick={() => setIsOpen(true)}
        className="ai-tutor-fab"
        title="Ask Pariksha AI Tutor"
        aria-label="Open Pariksha AI Tutor"
      >
        <div className="ai-tutor-fab-icon-wrap">
          <Sparkles size={20} className="ai-tutor-fab-icon" />
          <span className="ai-tutor-fab-pulse" />
        </div>
        <span className="ai-tutor-fab-text">Ask AI Tutor</span>
        <span className="ai-tutor-fab-badge">2026 Staged</span>
      </button>

      {/* Backdrop */}
      {isOpen && (
        <div
          className="ai-tutor-backdrop"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Slide-out Drawer */}
      <aside
        id="ai-tutor-drawer"
        className={`ai-tutor-drawer ${isOpen ? "open" : ""} ${isExpanded ? "expanded" : ""}`}
        aria-label="AI Tutor Chat Window"
      >
        {/* Drawer Header */}
        <div className="ai-tutor-header">
          <div className="ai-tutor-header-top">
            <div className="ai-tutor-brand">
              <div className="ai-tutor-avatar">
                <Sparkles size={18} />
              </div>
              <div>
                <h3 className="ai-tutor-title">Pariksha AI Tutor</h3>
                <span className="ai-tutor-subtitle">Official Reports Grounded</span>
              </div>
            </div>
            <div className="ai-tutor-header-actions">
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="ai-tutor-icon-btn hidden-mobile"
                title={isExpanded ? "Collapse width" : "Expand width"}
                aria-label="Toggle width"
              >
                {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
              <button
                onClick={handleResetChat}
                className="ai-tutor-icon-btn"
                title="Reset conversation"
                aria-label="Reset chat"
              >
                <RotateCcw size={16} />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="ai-tutor-icon-btn"
                title="Close AI Tutor"
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Exam Context Selector */}
          <div className="ai-tutor-chips-bar">
            <span className="ai-tutor-chips-label">Context:</span>
            {(["TSPSC", "APPSC", "UPSC", "All"] as const).map((comm) => (
              <button
                key={comm}
                onClick={() => setSelectedCommission(comm)}
                className={`ai-tutor-chip ${selectedCommission === comm ? "active" : ""}`}
              >
                {comm}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Messages Area */}
        <div className="ai-tutor-messages">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`ai-tutor-msg-row ${msg.sender === "user" ? "user-row" : "tutor-row"}`}
            >
              <div className={`ai-tutor-bubble ${msg.sender === "user" ? "user-bubble" : "tutor-bubble"}`}>
                <div className="ai-tutor-bubble-header">
                  <span className="ai-tutor-sender-name">
                    {msg.sender === "user" ? "You" : "Pariksha AI Mentor"}
                  </span>
                  {msg.sender === "tutor" && (
                    <button
                      onClick={() => handleCopy(msg.id, msg.text)}
                      className="ai-tutor-copy-btn"
                      title="Copy notes"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check size={12} /> Copied
                        </>
                      ) : (
                        <>
                          <Copy size={12} /> Copy
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="ai-tutor-text-body">
                  <FormattedExamContent content={msg.text} />
                </div>

                {/* Grounded Sources Badge */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="ai-tutor-sources-badge">
                    <BookOpen size={13} className="ai-tutor-source-icon" />
                    <span>
                      <strong>Grounded in Library:</strong>{" "}
                      {msg.sources.map((s) => s.title).join(", ")}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="ai-tutor-msg-row tutor-row">
              <div className="ai-tutor-bubble tutor-bubble loading-bubble">
                <div className="ai-tutor-loading-wrap">
                  <TypingDots color="var(--blue)" />
                  <span className="ai-tutor-loading-text">
                    Consulting Socio Economic Outlook & verified references...
                  </span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick Suggestion Chips (Shown on bottom when few messages) */}
        {messages.length <= 2 && !isLoading && (
          <div className="ai-tutor-quick-prompts">
            <span className="ai-tutor-quick-label">⚡ High-Yield Exam Topics:</span>
            <div className="ai-tutor-quick-grid">
              {QUICK_PROMPTS.map((qp, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setSelectedCommission(qp.commission as any);
                    handleSendMessage(qp.prompt);
                  }}
                  className="ai-tutor-quick-btn"
                >
                  <span>{qp.title}</span>
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Drawer Input Box */}
        <div className="ai-tutor-input-container">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="ai-tutor-form"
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
              placeholder={`Ask any ${selectedCommission} concept or official report question...`}
              rows={2}
              className="ai-tutor-textarea"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={!inputQuery.trim() || isLoading}
              className="ai-tutor-send-btn"
              title="Send question (Enter)"
            >
              <Send size={16} />
            </button>
          </form>
          <div className="ai-tutor-footnote">
            <span>Press <strong>Enter ↵</strong> to send • High-yield exam notes synthesized instantly</span>
          </div>
        </div>
      </aside>
    </>
  );
}

// ── Formatted Content Renderer ──────────────────────────────────────────────
// Parses markdown headers, tables, bold text, bullets, and trap alert boxes cleanly.

function FormattedExamContent({ content }: { content: string }) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let inTable = false;
  let tableRows: string[][] = [];

  const flushTable = (key: string) => {
    if (tableRows.length > 0) {
      const [headerRow, ...bodyRows] = tableRows.filter(
        (r) => !r.every((c) => /^[ -:]+$/.test(c)) // filter markdown divider
      );
      elements.push(
        <div key={key} className="ai-tutor-table-wrapper">
          <table className="ai-tutor-table">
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

    // Markdown Table Detection
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      inTable = true;
      const cols = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      tableRows.push(cols);
      return;
    } else if (inTable) {
      inTable = false;
      flushTable(`table-${index}`);
    }

    // Empty lines
    if (!trimmed) {
      elements.push(<div key={`sp-${index}`} className="ai-tutor-spacer" />);
      return;
    }

    // Traps / Warning Alerts
    if (
      trimmed.includes("⚠️") ||
      trimmed.toLowerCase().includes("examiner trap") ||
      trimmed.toLowerCase().includes("pitfall")
    ) {
      elements.push(
        <div key={`trap-${index}`} className="ai-tutor-trap-box">
          <AlertTriangle size={16} className="ai-tutor-trap-icon" />
          <div>{renderInlineMarkdown(trimmed)}</div>
        </div>
      );
      return;
    }

    // Headers
    if (trimmed.startsWith("### ")) {
      elements.push(
        <h4 key={`h3-${index}`} className="ai-tutor-h4">
          {renderInlineMarkdown(trimmed.replace(/^###\s+/, ""))}
        </h4>
      );
      return;
    }
    if (trimmed.startsWith("## ")) {
      elements.push(
        <h3 key={`h2-${index}`} className="ai-tutor-h3">
          {renderInlineMarkdown(trimmed.replace(/^##\s+/, ""))}
        </h3>
      );
      return;
    }

    // Bullets
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      elements.push(
        <div key={`li-${index}`} className="ai-tutor-bullet">
          <span className="ai-tutor-bullet-dot">•</span>
          <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
        </div>
      );
      return;
    }

    // Numbered lists
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      elements.push(
        <div key={`num-${index}`} className="ai-tutor-numbered">
          <span className="ai-tutor-num-idx">{numMatch[1]}.</span>
          <span>{renderInlineMarkdown(numMatch[2])}</span>
        </div>
      );
      return;
    }

    // Standard Paragraph
    elements.push(
      <p key={`p-${index}`} className="ai-tutor-p">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  });

  if (inTable) {
    flushTable("table-end");
  }

  return <>{elements}</>;
}

// Inline Markdown Parser (bold, italic, code pills)
function renderInlineMarkdown(text: string): React.ReactNode {
  // Split by bold (**text**)
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="ai-tutor-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    // Check for inline code (`code`)
    const codeParts = part.split(/(`.*?`)/g);
    if (codeParts.length > 1) {
      return codeParts.map((cPart, cIdx) => {
        if (cPart.startsWith("`") && cPart.endsWith("`")) {
          return (
            <code key={`${i}-${cIdx}`} className="ai-tutor-code">
              {cPart.slice(1, -1)}
            </code>
          );
        }
        return cPart;
      });
    }
    return part;
  });
}
