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
}

/** Hides the result area. */
function hideResult() {
  resultArea.classList.add("hidden");
  resultContent.innerHTML = "";
  cachedBanner.classList.add("hidden");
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

// Load saved API key on startup
loadApiKey();
