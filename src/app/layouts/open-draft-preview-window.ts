/**
 * Open the preview synchronously from the user gesture, so popup policy does
 * not turn a draft preview into a navigation of the editor tab. The opener is
 * removed after retaining the reference used to load the rendered PNG.
 */
export function openDraftPreviewWindow(
  openWindow: typeof window.open = window.open.bind(window),
): Window | null {
  const previewWindow = openWindow("", "_blank");
  if (previewWindow) previewWindow.opener = null;
  return previewWindow;
}
