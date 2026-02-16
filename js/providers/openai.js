/**
 * openai.js — OpenAI transcription adapter.
 * Uses gpt-4o-transcribe (or gpt-4o-transcribe-diarize for speaker diarization).
 * Endpoint: POST https://api.openai.com/v1/audio/transcriptions
 * Max file size: 25MB
 */

const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB

/**
 * Transcribes an audio file using OpenAI's transcription API.
 *
 * @param {string} apiKey - OpenAI API key
 * @param {File} file - Audio file to transcribe
 * @param {object} options
 * @param {boolean} options.diarize - Whether to enable speaker diarization
 * @param {function} [options.onStatus] - Callback for status updates
 * @returns {Promise<object>} Normalized transcript result
 */
export async function transcribe(apiKey, file, options = {}) {
  const { diarize = false, onStatus } = options;

  // Check file size limit
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(
      `File too large for OpenAI (${(file.size / 1024 / 1024).toFixed(1)}MB). Maximum is 25MB.`
    );
  }

  onStatus?.("Uploading to OpenAI...");

  // Build form data
  const formData = new FormData();
  formData.append("file", file);
  formData.append("model", diarize ? "gpt-4o-transcribe-diarize" : "gpt-4o-transcribe");
  formData.append("response_format", diarize ? "diarized_json" : "json");
  formData.append("chunking_strategy", "auto");

  onStatus?.("Transcribing with OpenAI...");

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid OpenAI API key. Please check your key and try again.");
    }
    const errorBody = await response.text();
    throw new Error(`OpenAI API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();

  // Normalize response to common format
  const segments = [];
  if (diarize && data.segments) {
    for (const seg of data.segments) {
      segments.push({
        speaker: `Speaker ${seg.speaker}`,
        start: seg.start,
        end: seg.end,
        text: seg.text.trim(),
      });
    }
  }

  return {
    provider: "openai",
    raw: data,
    text: data.text || "",
    segments,
    duration: data.duration || null,
  };
}
