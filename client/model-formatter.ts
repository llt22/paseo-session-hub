/**
 * Normalizes technical/raw model strings into human-friendly short badges.
 * Handles newer families such as:
 *   "gemini-4-hydrogen" -> "Gemini 4 Hydrogen"
 *   "gemini-4-neon" -> "Gemini 4 Neon"
 *   "gpt-6.2-sol" -> "GPT-6.2"
 *   "gpt-6.2-astra" -> "GPT-6.2 Astra"
 *   "claude-opus-5-5" -> "Opus 5.5"
 *   "claude-fable-5-2" -> "Fable 5.2"
 *   "ollama-cloud/deepseek-v4.1-flash:1017" -> "DeepSeek V4.1"
 */
export function formatModelName(rawModel?: string | null, provider?: string): string | null {
  const target = rawModel || provider;
  if (!target) return null;
  const trimmed = target.trim();
  if (trimmed.length === 0) return null;

  const slashIdx = trimmed.lastIndexOf("/");
  const afterSlash = slashIdx !== -1 ? trimmed.slice(slashIdx + 1) : trimmed;
  const colonIdx = afterSlash.indexOf(":");
  const modelPart = colonIdx !== -1 ? afterSlash.slice(0, colonIdx) : afterSlash;
  const lower = modelPart.toLowerCase();

  // 1. Claude / Anthropic
  if (lower.includes("opus")) {
    const ver = lower.match(/(\d+)[._-](\d+)/);
    return ver ? `Opus ${ver[1]}.${ver[2]}` : "Opus";
  }
  if (lower.includes("fable")) {
    const ver = lower.match(/(\d+)[._-](\d+)/);
    return ver ? `Fable ${ver[1]}.${ver[2]}` : "Fable";
  }
  if (lower.includes("sonnet")) {
    const ver = lower.match(/(\d+)[._-](\d+)/);
    return ver ? `Sonnet ${ver[1]}.${ver[2]}` : "Sonnet";
  }
  if (lower.includes("haiku")) {
    const ver = lower.match(/(\d+)[._-](\d+)/);
    return ver ? `Haiku ${ver[1]}.${ver[2]}` : "Haiku";
  }
  if (lower.startsWith("claude")) {
    const ver = lower.match(/(\d+)[._-](\d+)/);
    return ver ? `Claude ${ver[1]}.${ver[2]}` : "Claude";
  }

  // 2. Gemini / Google (supports gemini-4-neon, gemini-4-hydrogen, gemini-3.7-flash)
  if (lower.includes("gemini")) {
    const decVer = lower.match(/gemini[._-]?(\d+)[._-](\d+)/);
    const majVer = decVer ? null : lower.match(/gemini[._-]?(\d+)/);
    const ver = decVer ? ` ${decVer[1]}.${decVer[2]}` : majVer ? ` ${majVer[1]}` : "";
    if (lower.includes("hydrogen")) return `Gemini${ver} Hydrogen`;
    if (lower.includes("neon")) return `Gemini${ver} Neon`;
    if (lower.includes("carbon")) return `Gemini${ver} Carbon`;
    if (lower.includes("argon")) return `Gemini${ver} Argon`;
    if (lower.includes("flash")) return `Gemini${ver} Flash`;
    return `Gemini${ver}`;
  }

  // 3. DeepSeek
  if (lower.includes("deepseek")) {
    const ver = lower.match(/v?(\d+)[._-](\d+)/);
    return ver ? `DeepSeek V${ver[1]}.${ver[2]}` : "DeepSeek";
  }

  // 4. OpenAI GPT (supports gpt-6.2-sol, gpt-6.2-astra, gpt-6-astra, gpt-5.6-sol)
  if (lower.includes("gpt")) {
    const decVer = lower.match(/gpt[._-]?(\d+)[._-](\d+)/);
    const majVer = decVer ? null : lower.match(/gpt[._-]?(\d+)/);
    const base = decVer ? `GPT-${decVer[1]}.${decVer[2]}` : majVer ? `GPT-${majVer[1]}` : "GPT";
    if (lower.includes("astra")) return `${base} Astra`;
    if (lower.includes("terra")) return `${base} Terra`;
    if (lower.includes("luna")) return `${base} Luna`;
    if (lower.includes("4o")) return "GPT-4o";
    if (lower.includes("4-turbo")) return "GPT-4 Turbo";
    return base;
  }

  // 5. Qwen / Llama
  if (lower.includes("qwen")) {
    const ver = lower.match(/(\d+)[._-](\d+)/);
    return ver ? `Qwen ${ver[1]}.${ver[2]}` : "Qwen";
  }
  if (lower.includes("llama")) {
    const ver = lower.match(/(\d+)/);
    return ver ? `Llama ${ver[1]}` : "Llama";
  }

  const clean = modelPart.split(/[-_]/)[0] || modelPart;
  return clean.length <= 12 ? clean.toUpperCase() : clean.slice(0, 10);
}
