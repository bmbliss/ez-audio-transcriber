/**
 * elevenlabs.js — ElevenLabs transcription adapter.
 * Uses Scribe v2 model with optional diarization.
 * Endpoint: POST https://api.elevenlabs.io/v1/speech-to-text
 * Returns word-level speaker IDs — adapter groups consecutive words by speaker into segments.
 */

/**
 * Transcribes an audio file using ElevenLabs Scribe v2.
 *
 * @param {string} apiKey - ElevenLabs API key
 * @param {File} file - Audio file to transcribe
 * @param {object} options
 * @param {boolean} options.diarize - Whether to enable speaker diarization
 * @param {function} [options.onStatus] - Callback for status updates
 * @returns {Promise<object>} Normalized transcript result
 */
export async function transcribe(apiKey, file, options = {}) {
  const { diarize = false, onStatus } = options;

  onStatus?.("Uploading to ElevenLabs...");

  // Build form data
  const formData = new FormData();
  formData.append("file", file);
  formData.append("model_id", "scribe_v2");
  formData.append("diarize", String(diarize));
  formData.append("timestamps_granularity", "word");

  onStatus?.("Transcribing with ElevenLabs...");

  let response;
  try {
    response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
      },
      body: formData,
    });
  } catch (err) {
    throw new Error(
      "ElevenLabs request failed — this provider may not support direct browser requests (CORS). " +
        `Details: ${err.message}`
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid ElevenLabs API key. Please check your key and try again.");
    }
    const errorBody = await response.text();
    throw new Error(`ElevenLabs API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();

  // Build segments by grouping consecutive words with the same speaker_id
  const segments = [];
  if (diarize && data.words && data.words.length > 0) {
    let currentSpeaker = data.words[0].speaker_id;
    let currentStart = data.words[0].start;
    let currentEnd = data.words[0].end;
    let currentWords = [data.words[0].text];

    for (let i = 1; i < data.words.length; i++) {
      const word = data.words[i];

      if (word.speaker_id === currentSpeaker) {
        // Same speaker — extend the current segment
        currentEnd = word.end;
        currentWords.push(word.text);
      } else {
        // Speaker changed — push current segment and start new one
        segments.push({
          speaker: `Speaker ${currentSpeaker}`,
          start: currentStart,
          end: currentEnd,
          text: currentWords.join(" ").trim(),
        });
        currentSpeaker = word.speaker_id;
        currentStart = word.start;
        currentEnd = word.end;
        currentWords = [word.text];
      }
    }

    // Push the last segment
    segments.push({
      speaker: `Speaker ${currentSpeaker}`,
      start: currentStart,
      end: currentEnd,
      text: currentWords.join(" ").trim(),
    });
  }

  return {
    provider: "elevenlabs",
    raw: data,
    text: data.text || "",
    segments,
    duration: data.duration || null,
  };
}
