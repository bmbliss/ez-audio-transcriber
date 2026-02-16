/**
 * download.js — Create and trigger file downloads from in-memory text.
 */

/**
 * Triggers a browser download of the given text content as a .txt file.
 * @param {string} content - The text content to download
 * @param {string} filename - The desired filename (e.g. "transcript.txt")
 */
export function downloadTextFile(content, filename) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();

  // Cleanup
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
