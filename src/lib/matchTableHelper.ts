/**
 * Utility to convert raw __MATCH__:{col1: [...], col2: [...]} question payloads
 * into clean, formatted Markdown comparison tables.
 */
export function formatMatchQuestionMarkdown(raw: string): string {
  if (!raw || !raw.includes("__MATCH__:")) return raw;

  const parts = raw.split("__MATCH__:");
  let result = parts[0];

  for (let p = 1; p < parts.length; p++) {
    const chunk = parts[p].trimStart();
    let depth = 0;
    let endIdx = -1;

    for (let i = 0; i < chunk.length; i++) {
      if (chunk[i] === "{") depth++;
      else if (chunk[i] === "}") {
        depth--;
        if (depth === 0) {
          endIdx = i + 1;
          break;
        }
      }
    }

    if (endIdx === -1) {
      result += "\n\n__MATCH__:" + chunk;
      continue;
    }

    const jsonStr = chunk.slice(0, endIdx);
    const trailingText = chunk.slice(endIdx).trim();

    try {
      const data = JSON.parse(jsonStr);
      const col1: string[] = Array.isArray(data?.col1) ? data.col1 : [];
      const col2: string[] = Array.isArray(data?.col2) ? data.col2 : [];

      if (col1.length === 0 && col2.length === 0) {
        result += "\n\n" + trailingText;
        continue;
      }

      // Try to identify header lines from the preceding intro
      const introLines = result.split("\n").map((l) => l.trim()).filter(Boolean);
      let header1 = "List I";
      let header2 = "List II";
      const keptIntroLines: string[] = [];

      for (const line of introLines) {
        if (/^(?:group|list|column|table)\s*[-–:]?\s*(?:i|1|a)\b/i.test(line)) {
          header1 = line;
        } else if (/^(?:group|list|column|table)\s*[-–:]?\s*(?:ii|2|b)\b/i.test(line)) {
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
        const c1 = (col1[r] || "").replace(/\|/g, "\\|");
        const c2 = (col2[r] || "").replace(/\|/g, "\\|");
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
