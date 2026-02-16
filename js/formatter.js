/**
 * formatter.js — Format normalized transcript results for display and download.
 */

/**
 * Formats seconds into MM:SS string.
 * @param {number} seconds
 * @returns {string} Formatted time string like "01:23"
 */
function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Formats a normalized transcript result into plain text for download.
 * If segments with speakers exist (diarization), formats with timestamps and speaker labels.
 * Otherwise, returns the plain transcript text.
 *
 * @param {object} result - Normalized transcript result
 * @param {string} result.text - Full transcript text
 * @param {Array} result.segments - Array of { speaker, start, end, text }
 * @returns {string} Formatted transcript text
 */
export function formatTranscriptForDownload(result) {
  // If we have diarized segments, format with speaker labels and timestamps
  if (result.segments && result.segments.length > 0) {
    return result.segments
      .map((seg) => {
        const timeRange = `[${formatTime(seg.start)} - ${formatTime(seg.end)}]`;
        return `${timeRange} ${seg.speaker}:\n${seg.text}`;
      })
      .join("\n\n");
  }

  // No diarization — just return the plain text
  return result.text;
}

/**
 * Formats a normalized transcript result into HTML for display in the UI.
 *
 * @param {object} result - Normalized transcript result
 * @param {string} result.text - Full transcript text
 * @param {Array} result.segments - Array of { speaker, start, end, text }
 * @returns {string} HTML string for display
 */
export function formatTranscriptForDisplay(result) {
  // If we have diarized segments, render with styling
  if (result.segments && result.segments.length > 0) {
    const segmentHtml = result.segments
      .map((seg) => {
        const timeRange = `${formatTime(seg.start)} - ${formatTime(seg.end)}`;
        return `
          <div class="mb-3">
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-mono text-gray-400">${timeRange}</span>
              <span class="text-sm font-semibold text-indigo-400">${seg.speaker}</span>
            </div>
            <p class="text-gray-200 pl-2 border-l-2 border-gray-700">${escapeHtml(seg.text)}</p>
          </div>`;
      })
      .join("");

    return segmentHtml;
  }

  // No diarization — render plain text with line breaks preserved
  return `<p class="text-gray-200 whitespace-pre-wrap">${escapeHtml(result.text)}</p>`;
}

/**
 * Escapes HTML special characters to prevent XSS.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
