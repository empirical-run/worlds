import { createHighlighter, type RegisteredHighlighter } from "@pierre/highlights/core";
import json from "@pierre/highlights/langs/json";
import shellscript from "@pierre/highlights/langs/shellscript";
import typescript from "@pierre/highlights/langs/typescript";
import githubDark from "@pierre/highlights/themes/github-dark-default";
import githubLight from "@pierre/highlights/themes/github-light-default";

import type { CodeLine } from "./components/CodeBlock";

export type CodeLang = "bash" | "curl" | "json" | "ts";

let highlighter: Promise<RegisteredHighlighter> | undefined;

export async function highlight(code: string, lang: CodeLang): Promise<CodeLine[]> {
  if (lang === "curl") {
    return highlightCurl(code);
  }
  highlighter ??= createHighlighter({
    langs: [json, shellscript, typescript],
    themes: [githubLight, githubDark],
  });
  const { tokens } = (await highlighter).codeToTokens(code, {
    lang,
    themes: { light: githubLight, dark: githubDark },
    defaultColor: "light-dark()",
  });
  return tokens.map((line) =>
    line.map(({ content, htmlStyle }) => ({ content, color: htmlStyle?.color })),
  );
}

async function highlightCurl(code: string): Promise<CodeLine[]> {
  const body = /^([\s\S]*-d )'([\s\S]*)'$/.exec(code);
  if (!body) {
    return highlight(code, "bash");
  }
  const [command, data] = await Promise.all([
    highlight(body[1], "bash"),
    highlight(body[2], "json"),
  ]);
  const quote = { content: "'" };
  data[0] = [quote, ...data[0]];
  data[data.length - 1] = [...data[data.length - 1], quote];
  const last = command.pop() ?? [];
  return [...command, [...last, ...data[0]], ...data.slice(1)];
}
