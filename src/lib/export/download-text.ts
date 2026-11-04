/**
 * Browser only. Saves text as a file through a temporary Blob link, then releases the object URL.
 * Call it from a click handler.
 */
export function downloadTextFile(fileName: string, text: string, mimeType = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Revoke after the click has been handed to the browser; revoking in the same tick can cancel the save.
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
