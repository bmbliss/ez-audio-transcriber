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

// localStorage key prefix for API keys
const STORAGE_PREFIX = "ez-transcriber-key-";

// Current transcript result (for download)
let currentResult = null;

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
 */
function showResult(html) {
  resultArea.classList.remove("hidden");
  resultContent.innerHTML = html;
}

/** Hides the result area. */
function hideResult() {
  resultArea.classList.add("hidden");
  resultContent.innerHTML = "";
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
 */
function updateFileLabel() {
  const file = fileInput.files[0];
  if (file) {
    const sizeMB = (file.size / 1024 / 1024).toFixed(1);
    fileLabel.textContent = `${file.name} (${sizeMB} MB)`;
    fileLabel.classList.remove("text-gray-500");
    fileLabel.classList.add("text-gray-200");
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

    // Store result for download
    currentResult = result;

    // Display formatted transcript
    const html = formatTranscriptForDisplay(result);
    showResult(html);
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

// ─── Event Listeners ───────────────────────────────────────────

providerSelect.addEventListener("change", loadApiKey);
clearKeyBtn.addEventListener("click", clearApiKey);
fileInput.addEventListener("change", updateFileLabel);
transcribeBtn.addEventListener("click", handleTranscribe);
downloadBtn.addEventListener("click", handleDownload);

// Load saved API key on startup
loadApiKey();
