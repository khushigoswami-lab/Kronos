import { readFileSync } from "node:fs";
import { expect } from "vitest";

export type Theme = "light" | "dark";
export const contrastPairs = new Map<string, number>();
const css = readFileSync("src/app/globals.css", "utf8");
const providers = readFileSync("src/app/providers.tsx", "utf8");
function declarations(block: string) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
}
const light = declarations(css.match(/:root\s*\{([^}]+)\}/)![1]);
const dark = { ...light, ...declarations(css.match(/\.dark\s*\{([^}]+)\}/)![1]) };
const colors = declarations(css.match(/@theme inline\s*\{([^}]+)\}/)![1]);
export function applyTheme(theme: Theme) {
  // The real app uses next-themes attribute="class" on document.documentElement.
  expect(providers).toMatch(/<ThemeProvider[\s\S]*?attribute="class"/);
  document.documentElement.classList.remove("light", "dark");
  document.documentElement.classList.add(theme);
}
function tokenColor(token: string, theme: Theme): string {
  const tokens = theme === "dark" ? dark : light;
  let value = colors[`color-${token}`] ?? `var(--${token})`;
  for (let depth = 0; value.startsWith("var(") && depth < 8; depth++) {
    value = tokens[value.slice(6, -1)];
    expect(value, `unresolved ${theme} token ${token}`).toBeDefined();
  }
  expect(value, `${theme} ${token} must resolve to a literal real CSS color`).toMatch(/^#[0-9a-f]{6}$/i);
  return value;
}
function luminance(hex: string) {
  const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
export function ratio(foreground: string, background: string, theme: Theme) {
  const a = luminance(tokenColor(foreground, theme));
  const b = luminance(tokenColor(background, theme));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
function classes(element: Element) { return (element.getAttribute("class") ?? "").split(/\s+/); }
function nearestToken(element: Element, kind: "text" | "bg", boundary: Element): string {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const candidates = classes(current).filter((item) => item.startsWith(`${kind}-`))
      .map((item) => item.slice(kind.length + 1)).filter((item) => colors[`color-${item}`]);
    if (candidates.length) return candidates.at(-1)!;
    if (current === boundary) break;
  }
  throw new Error(`No semantic ${kind} token for ${element.tagName}: ${element.getAttribute("class")}`);
}
export function assertLoaderContrast(loader: HTMLElement, theme: Theme) {
  expect(loader).toHaveClass("bg-card", "text-card-foreground");
  for (const element of [loader, ...loader.querySelectorAll("*")]) {
    const list = classes(element);
    // Reject every arbitrary/raw palette color, including hover/dark variants.
    expect(list.join(" ")).not.toMatch(/(?:^|:|\s)(?:text|bg|border)-(?:white|black|(?:red|green|gray|slate|zinc|neutral|stone|orange|amber|yellow|lime|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+|\[(?:#|rgb|hsl))/);
    expect(element.getAttribute("style") ?? "").not.toMatch(/(?:color|background)/i);
    const text = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    const icon = element.tagName.toLowerCase() === "svg";
    if (!text && !icon) continue;
    const fg = nearestToken(element, "text", loader);
    const bg = nearestToken(element, "bg", loader);
    contrastPairs.set(`${theme}: ${fg} on ${bg}`, ratio(fg, bg, theme));
    // spec 3.4: normal text >=4.5; non-text indicators >=3.0.
    expect(ratio(fg, bg, theme), `${theme}: ${fg} on ${bg} (${element.tagName})`).toBeGreaterThanOrEqual(icon ? 3 : 4.5);
    if (list.includes("hover:bg-accent")) {
      contrastPairs.set(`${theme}: accent-foreground on accent (hover)`, ratio("accent-foreground", "accent", theme));
      expect(ratio("accent-foreground", "accent", theme)).toBeGreaterThanOrEqual(4.5);
    }
  }
  // Outline controls must set their own foreground on bg-background. Otherwise
  // compact retry inherits status-error-text; test that real inherited pair too.
}
