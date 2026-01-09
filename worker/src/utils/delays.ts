/**
 * Human-like delay utilities to avoid bot detection
 */

/**
 * Wait for a random duration between min and max milliseconds
 */
export function randomDelay(minMs: number, maxMs: number): Promise<void> {
  const delay = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Short delay between form field interactions (1-2 seconds)
 */
export function shortDelay(): Promise<void> {
  return randomDelay(1000, 2000);
}

/**
 * Medium delay between page actions (2-4 seconds)
 */
export function mediumDelay(): Promise<void> {
  return randomDelay(2000, 4000);
}

/**
 * Long delay between major navigation steps (3-6 seconds)
 */
export function longDelay(): Promise<void> {
  return randomDelay(3000, 6000);
}

/**
 * Human-like typing delay between keystrokes (50-150ms)
 */
export function typingDelay(): Promise<void> {
  return randomDelay(50, 150);
}

/**
 * Type text with human-like delays between characters
 */
export async function humanType(
  page: { keyboard: { type: (char: string) => Promise<void> } },
  text: string
): Promise<void> {
  for (const char of text) {
    await page.keyboard.type(char);
    await typingDelay();
  }
}
