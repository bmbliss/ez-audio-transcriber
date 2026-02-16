/**
 * app.js — Main orchestration for EZ Audio Transcriber.
 * Handles UI events, state management, localStorage for API keys,
 * and wires together provider adapters with formatter and download utilities.
 */

import { transcribe as openaiTranscribe } from "./providers/openai.js";
import { transcribe as deepgramTranscribe } from "./providers/deepgram.js";
import { transcribe as elevenlabsTranscribe } from "./providers/elevenlabs.js";
import { transcribe as assemblyaiTranscribe } from "./providers/assemblyai.js";
import { formatTranscriptForDownload, formatTranscriptForDisplay } from "./formatter.js";
import { downloadTextFile } from "./download.js";

// Provider registry — maps provider IDs to their transcribe functions
const PROVIDERS = {
  openai: { name: "OpenAI", transcribe: openaiTranscribe },
  deepgram: { name: "Deepgram", transcribe: deepgramTranscribe },
  elevenlabs: { name: "ElevenLabs", transcribe: elevenlabsTranscribe },
  assemblyai: { name: "AssemblyAI", transcribe: assemblyaiTranscribe },
};

// localStorage key prefixes
const STORAGE_PREFIX = "ez-transcriber-key-";
const CACHE_PREFIX = "ez-transcriber-cache-";

// Current transcript result (for download)
let currentResult = null;

// ─── Transcript Cache ──────────────────────────────────────────

/**
 * Builds a cache key from the filename and provider.
 * @param {string} fileName
 * @param {string} provider
 * @returns {string}
 */
function cacheKey(fileName, provider) {
  return `${CACHE_PREFIX}${provider}:${fileName}`;
}

/**
 * Saves a transcript result to localStorage cache.
 * Strips the raw API response to save space.
 * @param {string} fileName
 * @param {string} provider
 * @param {object} result - Normalized transcript result
 */
function cacheResult(fileName, provider, result) {
  const toStore = {
    provider: result.provider,
    text: result.text,
    segments: result.segments,
    duration: result.duration,
    cachedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(cacheKey(fileName, provider), JSON.stringify(toStore));
  } catch (e) {
    // localStorage full — silently skip caching
    console.warn("Could not cache transcript (localStorage may be full):", e);
  }
}

/**
 * Loads a cached transcript result from localStorage.
 * @param {string} fileName
 * @param {string} provider
 * @returns {object|null} Cached result or null
 */
function loadCachedResult(fileName, provider) {
  const stored = localStorage.getItem(cacheKey(fileName, provider));
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

/**
 * Counts how many cached transcripts exist in localStorage.
 * @returns {number}
 */
function getCacheCount() {
  let count = 0;
  for (let i = 0; i < localStorage.length; i++) {
    if (localStorage.key(i).startsWith(CACHE_PREFIX)) {
      count++;
    }
  }
  return count;
}

/**
 * Updates the cache count display at the bottom of the page.
 */
function updateCacheCount() {
  const count = getCacheCount();
  if (count > 0) {
    cacheCount.textContent = `${count} cached transcript${count === 1 ? "" : "s"}`;
  } else {
    cacheCount.textContent = "No cached transcripts";
  }
}

/**
 * Clears all cached transcripts from localStorage.
 */
function clearCache() {
  const count = getCacheCount();
  if (count === 0) return;

  if (!confirm(`Clear ${count} cached transcript${count === 1 ? "" : "s"}?`)) return;

  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key.startsWith(CACHE_PREFIX)) {
      keys.push(key);
    }
  }
  keys.forEach((key) => localStorage.removeItem(key));
  updateCacheCount();
  hideCacheList();
  hideResult();
}

/**
 * Returns all cached transcript entries with their parsed metadata.
 * @returns {Array<{key: string, fileName: string, provider: string, data: object}>}
 */
function getCachedEntries() {
  const entries = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith(CACHE_PREFIX)) continue;

    // Parse key format: "ez-transcriber-cache-provider:filename"
    const rest = key.slice(CACHE_PREFIX.length);
    const colonIdx = rest.indexOf(":");
    if (colonIdx === -1) continue;

    const provider = rest.slice(0, colonIdx);
    const fileName = rest.slice(colonIdx + 1);

    try {
      const data = JSON.parse(localStorage.getItem(key));
      entries.push({ key, fileName, provider, data });
    } catch {
      // Skip invalid entries
    }
  }

  // Sort by cachedAt descending (newest first)
  entries.sort((a, b) => {
    const dateA = a.data.cachedAt || "";
    const dateB = b.data.cachedAt || "";
    return dateB.localeCompare(dateA);
  });

  return entries;
}

/**
 * Renders the cache list panel with all cached transcripts.
 */
function renderCacheList() {
  const entries = getCachedEntries();
  cacheList.innerHTML = "";

  if (entries.length === 0) {
    hideCacheList();
    return;
  }

  for (const entry of entries) {
    const providerLabel = PROVIDERS[entry.provider]?.name || entry.provider;

    // Format the cached date
    let dateStr = "";
    if (entry.data.cachedAt) {
      const d = new Date(entry.data.cachedAt);
      dateStr = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    }

    // Duration info
    let durationStr = "";
    if (entry.data.duration) {
      durationStr = ` · ${formatDuration(entry.data.duration)}`;
    }

    const item = document.createElement("button");
    item.className =
      "w-full text-left bg-dark-800 hover:bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 transition-colors group";
    item.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm text-gray-200 truncate">${escapeHtml(entry.fileName)}</span>
        <span class="text-xs text-gray-500 shrink-0">${providerLabel}${durationStr}</span>
      </div>
      <div class="text-xs text-gray-500 mt-0.5 truncate">${escapeHtml(entry.data.text?.slice(0, 80) || "")}${entry.data.text?.length > 80 ? "..." : ""}</div>
      ${dateStr ? `<div class="text-xs text-gray-600 mt-0.5">${dateStr}</div>` : ""}
    `;

    item.addEventListener("click", () => {
      currentResult = entry.data;
      const html = formatTranscriptForDisplay(entry.data);
      showResult(html, true);
      hideStatus();
      // Scroll to result
      resultArea.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    cacheList.appendChild(item);
  }
}

/**
 * Toggles the cache list panel visibility.
 */
function toggleCacheList() {
  if (getCacheCount() === 0) return;

  if (cacheList.classList.contains("hidden")) {
    renderCacheList();
    cacheList.classList.remove("hidden");
  } else {
    hideCacheList();
  }
}

/** Hides the cache list panel. */
function hideCacheList() {
  cacheList.classList.add("hidden");
  cacheList.innerHTML = "";
}

/**
 * Escapes HTML special characters to prevent XSS in cache list rendering.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ─── DOM Elements ──────────────────────────────────────────────

const providerSelect = document.getElementById("provider-select");
const apiKeyInput = document.getElementById("api-key-input");
const clearKeyBtn = document.getElementById("clear-key-btn");
const fileInput = document.getElementById("file-input");
const fileLabel = document.getElementById("file-label");
const diarizeCheckbox = document.getElementById("diarize-checkbox");
const transcribeBtn = document.getElementById("transcribe-btn");
const statusArea = document.getElementById("status-area");
const statusText = document.getElementById("status-text");
const resultArea = document.getElementById("result-area");
const resultContent = document.getElementById("result-content");
const downloadBtn = document.getElementById("download-btn");
const cachedBanner = document.getElementById("cached-banner");
const retranscribeBtn = document.getElementById("retranscribe-btn");
const copyBtn = document.getElementById("copy-btn");
const durationBadge = document.getElementById("duration-badge");
const clearCacheBtn = document.getElementById("clear-cache-btn");
const cacheCount = document.getElementById("cache-count");
const cacheList = document.getElementById("cache-list");

// ─── API Key Management ────────────────────────────────────────

/**
 * Loads the saved API key for the currently selected provider from localStorage.
 */
function loadApiKey() {
  const provider = providerSelect.value;
  const savedKey = localStorage.getItem(`${STORAGE_PREFIX}${provider}`);
  apiKeyInput.value = savedKey || "";
}

/**
 * Saves the current API key to localStorage for the selected provider.
 */
function saveApiKey() {
  const provider = providerSelect.value;
  const key = apiKeyInput.value.trim();
  if (key) {
    localStorage.setItem(`${STORAGE_PREFIX}${provider}`, key);
  }
}

/**
 * Clears the saved API key for the selected provider.
 */
function clearApiKey() {
  const provider = providerSelect.value;
  localStorage.removeItem(`${STORAGE_PREFIX}${provider}`);
  apiKeyInput.value = "";
  apiKeyInput.focus();
}

// ─── UI State Helpers ──────────────────────────────────────────

/**
 * Shows a status message to the user.
 * @param {string} message
 */
function showStatus(message) {
  statusArea.classList.remove("hidden");
  statusText.textContent = message;
}

/** Hides the status area. */
function hideStatus() {
  statusArea.classList.add("hidden");
  statusText.textContent = "";
}

/**
 * Formats a duration in seconds to a human-readable string (e.g. "2m 34s").
 * @param {number} seconds
 * @returns {string}
 */
function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

/**
 * Shows the result area with formatted transcript HTML.
 * @param {string} html
 * @param {boolean} fromCache - Whether this result came from cache
 */
function showResult(html, fromCache = false) {
  resultArea.classList.remove("hidden");
  resultContent.innerHTML = html;

  // Show/hide cached banner
  if (fromCache) {
    cachedBanner.classList.remove("hidden");
  } else {
    cachedBanner.classList.add("hidden");
  }

  // Show duration badge if available
  if (currentResult?.duration) {
    durationBadge.textContent = formatDuration(currentResult.duration);
    durationBadge.classList.remove("hidden");
  } else {
    durationBadge.classList.add("hidden");
  }
}

/** Hides the result area. */
function hideResult() {
  resultArea.classList.add("hidden");
  resultContent.innerHTML = "";
  cachedBanner.classList.add("hidden");
  durationBadge.classList.add("hidden");
  currentResult = null;
}

/**
 * Sets the transcribe button to a loading/disabled state.
 * @param {boolean} loading
 */
function setLoading(loading) {
  transcribeBtn.disabled = loading;
  if (loading) {
    transcribeBtn.textContent = "Transcribing...";
    transcribeBtn.classList.add("opacity-60", "cursor-not-allowed");
  } else {
    transcribeBtn.textContent = "Transcribe";
    transcribeBtn.classList.remove("opacity-60", "cursor-not-allowed");
  }
}

// ─── File Input Display ────────────────────────────────────────

/**
 * Updates the file label to show the selected file name and size.
 * Also checks for a cached result and auto-displays it if found.
 */
function updateFileLabel() {
  const file = fileInput.files[0];
  if (file) {
    const sizeMB = (file.size / 1024 / 1024).toFixed(1);
    fileLabel.textContent = `${file.name} (${sizeMB} MB)`;
    fileLabel.classList.remove("text-gray-500");
    fileLabel.classList.add("text-gray-200");

    // Check for cached result
    const provider = providerSelect.value;
    const cached = loadCachedResult(file.name, provider);
    if (cached) {
      currentResult = cached;
      const html = formatTranscriptForDisplay(cached);
      showResult(html, true);
      hideStatus();
    }
  } else {
    fileLabel.textContent = "Choose an audio file...";
    fileLabel.classList.remove("text-gray-200");
    fileLabel.classList.add("text-gray-500");
  }
}

// ─── Transcription ─────────────────────────────────────────────

/**
 * Main transcription handler. Validates inputs, calls the selected provider,
 * and displays the result.
 */
async function handleTranscribe() {
  // Validate inputs
  const provider = providerSelect.value;
  const apiKey = apiKeyInput.value.trim();
  const file = fileInput.files[0];
  const diarize = diarizeCheckbox.checked;

  if (!apiKey) {
    showStatus("Please enter your API key.");
    return;
  }
  if (!file) {
    showStatus("Please select an audio file.");
    return;
  }

  // Save the API key for convenience
  saveApiKey();

  // Reset UI
  hideResult();
  setLoading(true);

  try {
    const adapter = PROVIDERS[provider];
    if (!adapter) {
      throw new Error(`Unknown provider: ${provider}`);
    }

    // Call the provider adapter with status callback
    const result = await adapter.transcribe(apiKey, file, {
      diarize,
      onStatus: showStatus,
    });

    // Store result for download and cache it
    currentResult = result;
    cacheResult(file.name, provider, result);
    updateCacheCount();

    // Display formatted transcript
    const html = formatTranscriptForDisplay(result);
    showResult(html, false);
    hideStatus();
  } catch (err) {
    showStatus(`Error: ${err.message}`);
    console.error("Transcription error:", err);
  } finally {
    setLoading(false);
  }
}

// ─── Download ──────────────────────────────────────────────────

/**
 * Handles the download button click. Formats the current result and triggers download.
 */
function handleDownload() {
  if (!currentResult) return;

  const text = formatTranscriptForDownload(currentResult);

  // Build filename from the original audio file name
  const audioFileName = fileInput.files[0]?.name || "audio";
  const baseName = audioFileName.replace(/\.[^.]+$/, ""); // Strip extension
  const filename = `${baseName}-transcript.txt`;

  downloadTextFile(text, filename);
}

// ─── Copy to Clipboard ─────────────────────────────────────────

/**
 * Copies the formatted transcript text to the clipboard.
 * Briefly changes the button text to confirm the action.
 */
async function handleCopy() {
  if (!currentResult) return;

  const text = formatTranscriptForDownload(currentResult);

  try {
    await navigator.clipboard.writeText(text);
    // Brief visual feedback
    const originalText = copyBtn.textContent;
    copyBtn.textContent = "Copied!";
    setTimeout(() => {
      copyBtn.innerHTML = `<svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
      </svg> Copy`;
    }, 1500);
  } catch (err) {
    console.error("Failed to copy:", err);
  }
}

// ─── Re-transcribe (ignore cache) ──────────────────────────────

/**
 * Handles the re-transcribe button — runs a fresh transcription,
 * bypassing and overwriting the cache.
 */
function handleRetranscribe() {
  cachedBanner.classList.add("hidden");
  handleTranscribe();
}

// ─── Event Listeners ───────────────────────────────────────────

providerSelect.addEventListener("change", loadApiKey);
clearKeyBtn.addEventListener("click", clearApiKey);
fileInput.addEventListener("change", updateFileLabel);
transcribeBtn.addEventListener("click", handleTranscribe);
downloadBtn.addEventListener("click", handleDownload);
retranscribeBtn.addEventListener("click", handleRetranscribe);
copyBtn.addEventListener("click", handleCopy);
clearCacheBtn.addEventListener("click", clearCache);
cacheCount.addEventListener("click", toggleCacheList);

// Initialize on startup
loadApiKey();
updateCacheCount();
