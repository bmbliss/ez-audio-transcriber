/**
 * deepgram.js — Deepgram transcription adapter.
 * Uses Nova-3 model with optional diarization.
 * Endpoint: POST https://api.deepgram.com/v1/listen
 * Note: May hit CORS restrictions when called from the browser.
 */

/**
 * Maps common file extensions to MIME types for the Content-Type header.
 */
const MIME_TYPES = {
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  flac: "audio/flac",
  mp4: "audio/mp4",
  webm: "audio/webm",
};

/**
 * Transcribes an audio file using Deepgram's Nova-3 API.
 *
 * @param {string} apiKey - Deepgram API key
 * @param {File} file - Audio file to transcribe
 * @param {object} options
 * @param {boolean} options.diarize - Whether to enable speaker diarization
 * @param {function} [options.onStatus] - Callback for status updates
 * @returns {Promise<object>} Normalized transcript result
 */
export async function transcribe(apiKey, file, options = {}) {
  const { diarize = false, onStatus } = options;

  onStatus?.("Uploading to Deepgram...");

  // Build query params
  const params = new URLSearchParams({
    model: "nova-3",
    smart_format: "true",
  });

  if (diarize) {
    params.set("diarize", "true");
    params.set("utterances", "true");
  }

  // Determine MIME type from file extension
  const ext = file.name.split(".").pop().toLowerCase();
  const contentType = MIME_TYPES[ext] || file.type || "audio/mp4";

  // Read file as ArrayBuffer for raw binary upload
  const arrayBuffer = await file.arrayBuffer();

  onStatus?.("Transcribing with Deepgram...");

  let response;
  try {
    response = await fetch(
      `https://api.deepgram.com/v1/listen?${params.toString()}`,
      {
        method: "POST",
        headers: {
          Authorization: `Token ${apiKey}`,
          "Content-Type": contentType,
        },
        body: arrayBuffer,
      }
    );
  } catch (err) {
    // CORS or network error
    throw new Error(
      "Deepgram request failed — this provider may not support direct browser requests (CORS). " +
        "Consider using a different provider or a CORS proxy. " +
        `Details: ${err.message}`
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid Deepgram API key. Please check your key and try again.");
    }
    const errorBody = await response.text();
    throw new Error(`Deepgram API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();

  // Extract full transcript text
  const channels = data.results?.channels || [];
  const transcript =
    channels[0]?.alternatives?.[0]?.transcript || "";

  // Extract diarized segments from utterances
  const segments = [];
  if (diarize && data.results?.utterances) {
    for (const utt of data.results.utterances) {
      segments.push({
        speaker: `Speaker ${utt.speaker}`,
        start: utt.start,
        end: utt.end,
        text: utt.transcript.trim(),
      });
    }
  }

  // Duration from metadata
  const duration = data.metadata?.duration || null;

  return {
    provider: "deepgram",
    raw: data,
    text: transcript,
    segments,
    duration,
  };
}
