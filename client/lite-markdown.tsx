import { Fragment, memo, useMemo } from "react";
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useHubPalette } from "./theme";

const MONO_FONT = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
});

type Block =
  | { readonly type: "heading"; readonly level: number; readonly text: string }
  | { readonly type: "code"; readonly lang: string; readonly code: string }
  | { readonly type: "quote"; readonly lines: readonly string[] }
  | { readonly type: "list"; readonly ordered: boolean; readonly items: readonly { marker: string; text: string }[] }
  | { readonly type: "table"; readonly headers: readonly string[]; readonly rows: readonly (readonly string[])[] }
  | { readonly type: "hr" }
  | { readonly type: "paragraph"; readonly text: string };

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function parseMarkdownBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    // Fenced code block (handles unclosed block cleanly during streaming)
    const fenceMatch = trimmed.match(/^```([\w.+-]*)/);
    if (fenceMatch) {
      const lang = fenceMatch[1] ?? "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^\s{0,3}(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1]?.length ?? 2,
        text: (headingMatch[2] ?? "").replace(/\s+#+\s*$/, ""),
      });
      i += 1;
      continue;
    }

    // Table (header + separator + rows)
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = (lines[i] ?? "").trim();
        if (!rowLine || !rowLine.includes("|")) break;
        rows.push(splitTableRow(rowLine));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i] ?? "")) {
        quoteLines.push((lines[i] ?? "").replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", lines: quoteLines });
      continue;
    }

    // List (unordered or ordered)
    const ulMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    const olMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const items: { marker: string; text: string }[] = [];
      while (i < lines.length) {
        const cur = lines[i] ?? "";
        const m = ordered ? cur.match(/^\s*(\d+\.)\s+(.+)$/) : cur.match(/^\s*[-*+]\s+(.+)$/);
        if (!m) break;
        items.push({
          marker: ordered ? (m[1] ?? "•") : "•",
          text: ordered ? (m[2] ?? "") : (m[1] ?? ""),
        });
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    // Paragraph (stop before structural markers)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i] ?? "";
      const nextTrim = next.trim();
      if (
        !nextTrim ||
        nextTrim.startsWith("```") ||
        /^\s{0,3}#{1,4}\s+/.test(next) ||
        /^\s*>\s?/.test(next) ||
        /^\s*[-*+]\s+/.test(next) ||
        /^\s*\d+\.\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        (nextTrim.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? ""))
      ) {
        break;
      }
      paraLines.push(nextTrim);
      i += 1;
    }
    blocks.push({ type: "paragraph", text: paraLines.join("\n") });
  }

  return blocks;
}

type InlineToken =
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "code"; readonly value: string }
  | { readonly kind: "bold"; readonly value: string }
  | { readonly kind: "italic"; readonly value: string }
  | { readonly kind: "link"; readonly label: string; readonly url: string };

const INLINE_RE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*)/g;

function tokenizeInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  INLINE_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = INLINE_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: "text", value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push({ kind: "code", value: raw.slice(1, -1) });
    } else if (
      (raw.startsWith("**") && raw.endsWith("**")) ||
      (raw.startsWith("__") && raw.endsWith("__"))
    ) {
      tokens.push({ kind: "bold", value: raw.slice(2, -2) });
    } else if (raw.startsWith("[")) {
      const closeBracket = raw.indexOf("](");
      const label = raw.slice(1, closeBracket);
      const url = raw.slice(closeBracket + 2, -1);
      tokens.push({ kind: "link", label, url });
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push({ kind: "italic", value: raw.slice(1, -1) });
    } else {
      tokens.push({ kind: "text", value: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: "text", value: text.slice(lastIndex) });
  }
  return tokens;
}

function openSafeUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  void Linking.openURL(url).catch(() => {});
}

function InlineText({
  text,
  style,
}: {
  readonly text: string;
  readonly style?: object;
}) {
  const palette = useHubPalette();
  const tokens = useMemo(() => tokenizeInline(text), [text]);

  return (
    <Text selectable style={[styles.bodyText, { color: palette.text }, style]}>
      {tokens.map((tok, idx) => {
        if (tok.kind === "code") {
          return (
            <Text
              key={idx}
              style={[
                styles.inlineCode,
                {
                  backgroundColor: palette.subtleFill,
                  color: palette.text,
                  fontFamily: MONO_FONT,
                },
              ]}
            >
              {` ${tok.value} `}
            </Text>
          );
        }
        if (tok.kind === "bold") {
          return (
            <Text key={idx} style={styles.bold}>
              {tok.value}
            </Text>
          );
        }
        if (tok.kind === "italic") {
          return (
            <Text key={idx} style={styles.italic}>
              {tok.value}
            </Text>
          );
        }
        if (tok.kind === "link") {
          const isWebLink = /^https?:\/\//i.test(tok.url);
          return (
            <Text
              key={idx}
              onPress={isWebLink ? () => openSafeUrl(tok.url) : undefined}
              style={[
                styles.link,
                {
                  color: palette.accent || palette.text,
                },
              ]}
            >
              {tok.label}
            </Text>
          );
        }
        return <Fragment key={idx}>{tok.value}</Fragment>;
      })}
    </Text>
  );
}

export const LiteMarkdown = memo(function LiteMarkdown({ text }: { readonly text: string }) {
  const palette = useHubPalette();
  const blocks = useMemo(() => parseMarkdownBlocks(text), [text]);

  return (
    <View style={styles.container}>
      {blocks.map((block, idx) => {
        if (block.type === "heading") {
          const headingStyle =
            block.level === 1
              ? styles.h1
              : block.level === 2
                ? styles.h2
                : styles.h3;
          return <InlineText key={idx} text={block.text} style={headingStyle} />;
        }

        if (block.type === "code") {
          return (
            <View
              key={idx}
              style={[
                styles.codeBox,
                {
                  backgroundColor: palette.subtleFill,
                  borderColor: palette.hairline,
                },
              ]}
            >
              <View style={[styles.codeHeader, { borderBottomColor: palette.hairline }]}>
                <Text style={[styles.codeLang, { color: palette.textFaint }]}>
                  {block.lang || "code"}
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <Text
                  selectable
                  style={[
                    styles.codeText,
                    { color: palette.text, fontFamily: MONO_FONT },
                  ]}
                >
                  {block.code}
                </Text>
              </ScrollView>
            </View>
          );
        }

        if (block.type === "quote") {
          return (
            <View
              key={idx}
              style={[styles.quoteBox, { borderLeftColor: palette.hairlineHover }]}
            >
              <InlineText
                text={block.lines.join("\n")}
                style={{ color: palette.textMuted }}
              />
            </View>
          );
        }

        if (block.type === "list") {
          return (
            <View key={idx} style={styles.listBox}>
              {block.items.map((item, j) => (
                <View key={j} style={styles.listRow}>
                  <Text style={[styles.listMarker, { color: palette.textMuted }]}>
                    {item.marker}
                  </Text>
                  <View style={styles.listContent}>
                    <InlineText text={item.text} />
                  </View>
                </View>
              ))}
            </View>
          );
        }

        if (block.type === "table") {
          return (
            <ScrollView key={idx} horizontal showsHorizontalScrollIndicator={false}>
              <View style={[styles.tableBox, { borderColor: palette.hairline }]}>
                <View
                  style={[
                    styles.tableRow,
                    {
                      backgroundColor: palette.subtleFill,
                      borderBottomColor: palette.hairline,
                    },
                  ]}
                >
                  {block.headers.map((h, cIdx) => (
                    <View key={cIdx} style={styles.tableCell}>
                      <InlineText text={h} style={styles.tableHeaderText} />
                    </View>
                  ))}
                </View>
                {block.rows.map((row, rIdx) => (
                  <View
                    key={rIdx}
                    style={[
                      styles.tableRow,
                      rIdx < block.rows.length - 1
                        ? { borderBottomWidth: 1, borderBottomColor: palette.hairline }
                        : null,
                    ]}
                  >
                    {block.headers.map((_, cIdx) => (
                      <View key={cIdx} style={styles.tableCell}>
                        <InlineText text={row[cIdx] ?? ""} style={styles.tableCellText} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          );
        }

        if (block.type === "hr") {
          return <View key={idx} style={[styles.hr, { backgroundColor: palette.hairline }]} />;
        }

        return <InlineText key={idx} text={block.text} />;
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    gap: 7,
  },
  bodyText: {
    fontSize: 13,
    lineHeight: 20,
  },
  h1: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "600",
    marginTop: 2,
  },
  h2: {
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: "600",
    marginTop: 2,
  },
  h3: {
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: "600",
  },
  bold: {
    fontWeight: "600",
  },
  italic: {
    fontStyle: "italic",
  },
  inlineCode: {
    fontSize: 12,
    borderRadius: 3,
  },
  link: {
    textDecorationLine: "underline",
  },
  codeBox: {
    borderRadius: 6,
    borderWidth: 1,
    overflow: "hidden",
  },
  codeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderBottomWidth: 1,
  },
  codeLang: {
    fontSize: 11,
    lineHeight: 14,
  },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  copyText: {
    fontSize: 11,
    lineHeight: 14,
  },
  codeText: {
    fontSize: 12,
    lineHeight: 18,
    padding: 10,
  },
  quoteBox: {
    borderLeftWidth: 2,
    paddingLeft: 10,
    paddingVertical: 2,
  },
  listBox: {
    gap: 4,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  listMarker: {
    fontSize: 13,
    lineHeight: 20,
    minWidth: 14,
  },
  listContent: {
    flex: 1,
  },
  tableBox: {
    borderWidth: 1,
    borderRadius: 6,
    overflow: "hidden",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
  },
  tableCell: {
    minWidth: 110,
    maxWidth: 220,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  tableHeaderText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  tableCellText: {
    fontSize: 12,
    lineHeight: 17,
  },
  hr: {
    height: 1,
    marginVertical: 2,
  },
});
