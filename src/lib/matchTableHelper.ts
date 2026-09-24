/**
 * Utility to convert raw __MATCH__:{col1: [...], col2: [...]} question payloads
 * into clean, formatted Markdown comparison tables.
 */

export function sanitizeJsonString(raw: string): string {
  let inString = false;
  let escaped = false;
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
        out += ch;
      } else if (ch === "\\") {
        escaped = true;
        out += ch;
      } else if (ch === "\"") {
        inString = false;
        out += ch;
      } else if (ch === "\n" || ch === "\r" || ch === "\t") {
        out += " ";
      } else {
        out += ch;
      }
    } else {
      if (ch === "\"") {
        inString = true;
      }
      out += ch;
    }
  }
  return out;
}

export function parseMatchPayload(jsonStr: string): { col1: string[]; col2: string[] } {
  const trimmed = (jsonStr || "").trim();
  if (!trimmed) return { col1: [], col2: [] };

  // 1. Direct JSON parse
  try {
    const data = JSON.parse(trimmed);
    if (data && (Array.isArray(data.col1) || Array.isArray(data.col2))) {
      return {
        col1: Array.isArray(data.col1) ? data.col1 : [],
        col2: Array.isArray(data.col2) ? data.col2 : [],
      };
    }
  } catch {}

  // 2. Sanitized string (replaces raw unescaped newlines/tabs inside quotes) + strip trailing commas
  try {
    const sanitized = sanitizeJsonString(trimmed).replace(/,\s*([\]}])/g, "$1");
    const data = JSON.parse(sanitized);
    if (data && (Array.isArray(data.col1) || Array.isArray(data.col2))) {
      return {
        col1: Array.isArray(data.col1) ? data.col1 : [],
        col2: Array.isArray(data.col2) ? data.col2 : [],
      };
    }
  } catch {}

  // 3. Fallback regex extraction of col1 and col2
  const res = { col1: [] as string[], col2: [] as string[] };
  for (const col of ["col1", "col2"] as const) {
    const m = new RegExp(`["']?${col}["']?\\s*:\\s*\\[(.*?)(?:\\]\\s*,\\s*["']|\\]\\s*\\}|\\]|$)`, "s").exec(trimmed);
    if (m && m[1]) {
      const block = m[1];
      const items: string[] = [];
      const quoteMatches = block.matchAll(/"(.*?)(?<!\\)"/gs);
      for (const qm of quoteMatches) {
        if (qm[1].trim()) items.push(qm[1].trim());
      }
      if (items.length === 0) {
        const singleMatches = block.matchAll(/'(.*?)(?<!\\)'/gs);
        for (const sm of singleMatches) {
          if (sm[1].trim()) items.push(sm[1].trim());
        }
      }
      res[col] = items.map((it) => it.replace(/\s+/g, " ").trim());
    }
  }
  return res;
}

export function formatMatchQuestionMarkdown(raw: string): string {
  if (!raw || !raw.includes("__MATCH__:")) return raw;

  const parts = raw.split("__MATCH__:");
  let result = parts[0];

  for (let p = 1; p < parts.length; p++) {
    const chunk = parts[p].trimStart();
    let depth = 0;
    let endIdx = -1;
    let inStr = false;
    let esc = false;

    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (inStr) {
        if (esc) {
          esc = false;
        } else if (ch === "\\") {
          esc = true;
        } else if (ch === "\"") {
          inStr = false;
        }
      } else {
        if (ch === "\"") {
          inStr = true;
        } else if (ch === "{") {
          depth++;
        } else if (ch === "}") {
          depth--;
          if (depth === 0) {
            endIdx = i + 1;
            break;
          }
        }
      }
    }

    const jsonStr = endIdx !== -1 ? chunk.slice(0, endIdx) : chunk;
    const trailingText = endIdx !== -1 ? chunk.slice(endIdx).trim() : "";

    try {
      const data = parseMatchPayload(jsonStr);
      const col1: string[] = data.col1;
      const col2: string[] = data.col2;

      if (col1.length === 0 && col2.length === 0) {
        result += "\n\n" + trailingText;
        continue;
      }

      let header1 = "List I";
      let header2 = "List II";

      // Pattern: Match List-I (Cases) with List-II (Articles of Indian Constitution)
      const headerMatch = /((?:List|Column|Group|Table)\s*[-–:]?\s*(?:I|1|A)(?:\s*\([^)]+\))?)\s*(?:with|and|&|\/)\s*((?:List|Column|Group|Table)\s*[-–:]?\s*(?:II|2|B)(?:\s*\([^)]+\))?)/i.exec(result);
      if (headerMatch) {
        header1 = headerMatch[1].trim();
        header2 = headerMatch[2].trim();
      }

      const introLines = result.split("\n").map((l) => l.trim()).filter(Boolean);
      const keptIntroLines: string[] = [];

      for (const line of introLines) {
        if (!headerMatch && /^(?:group|list|column|table)\s*[-–:]?\s*(?:i|1|a)\b/i.test(line)) {
          header1 = line;
        } else if (!headerMatch && /^(?:group|list|column|table)\s*[-–:]?\s*(?:ii|2|b)\b/i.test(line)) {
          header2 = line;
        } else if (/^(?:codes?|common codes?)[\s/:-]*$/i.test(line)) {
          continue;
        } else {
          keptIntroLines.push(line);
        }
      }

      const maxRows = Math.max(col1.length, col2.length);
      const tableLines = [
        `| ${header1} | ${header2} |`,
        `| :--- | :--- |`,
      ];

      for (let r = 0; r < maxRows; r++) {
        // Flatten newlines into spaces so Markdown tables don't break across lines
        const c1 = (col1[r] || "").replace(/\s+/g, " ").replace(/\|/g, "\\|");
        const c2 = (col2[r] || "").replace(/\s+/g, " ").replace(/\|/g, "\\|");
        tableLines.push(`| ${c1} | ${c2} |`);
      }

      const tableMd = tableLines.join("\n");
      const cleanIntro = keptIntroLines.join("\n\n");

      result = (cleanIntro ? cleanIntro + "\n\n" : "") + tableMd;
      if (trailingText) {
        result += "\n\n" + trailingText;
      }
    } catch {
      result += "\n\n__MATCH__:" + chunk;
    }
  }

  return result.trim();
}
