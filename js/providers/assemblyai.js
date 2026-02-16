/**
 * assemblyai.js — AssemblyAI transcription adapter.
 * 3-step async flow: upload → submit → poll until complete.
 * Timestamps from API are in milliseconds — converted to seconds here.
 * Polling timeout: 10 minutes.
 */

const POLL_INTERVAL_MS = 3000; // 3 seconds between polls
const POLL_TIMEOUT_MS = 10 * 60 * 1000; // 10 minute max

/**
 * Transcribes an audio file using AssemblyAI's API.
 *
 * @param {string} apiKey - AssemblyAI API key
 * @param {File} file - Audio file to transcribe
 * @param {object} options
 * @param {boolean} options.diarize - Whether to enable speaker diarization
 * @param {function} [options.onStatus] - Callback for status updates
 * @returns {Promise<object>} Normalized transcript result
 */
export async function transcribe(apiKey, file, options = {}) {
  const { diarize = false, onStatus } = options;

  const headers = {
    Authorization: apiKey,
  };

  // Step 1: Upload the file
  onStatus?.("Uploading to AssemblyAI...");

  const arrayBuffer = await file.arrayBuffer();

  let uploadResponse;
  try {
    uploadResponse = await fetch("https://api.assemblyai.com/v2/upload", {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
      },
      body: arrayBuffer,
    });
  } catch (err) {
    throw new Error(
      "AssemblyAI upload failed — this provider may not support direct browser requests (CORS). " +
        `Details: ${err.message}`
    );
  }

  if (!uploadResponse.ok) {
    if (uploadResponse.status === 401 || uploadResponse.status === 403) {
      throw new Error("Invalid AssemblyAI API key. Please check your key and try again.");
    }
    const errorBody = await uploadResponse.text();
    throw new Error(`AssemblyAI upload error (${uploadResponse.status}): ${errorBody}`);
  }

  const uploadData = await uploadResponse.json();
  const uploadUrl = uploadData.upload_url;

  // Step 2: Submit transcription job
  onStatus?.("Submitting transcription job...");

  const submitBody = {
    audio_url: uploadUrl,
    speech_models: ["universal-3-pro"],
    speaker_labels: diarize,
  };

  const submitResponse = await fetch("https://api.assemblyai.com/v2/transcript", {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(submitBody),
  });

  if (!submitResponse.ok) {
    const errorBody = await submitResponse.text();
    throw new Error(`AssemblyAI submit error (${submitResponse.status}): ${errorBody}`);
  }

  const submitData = await submitResponse.json();
  const transcriptId = submitData.id;

  // Step 3: Poll for completion
  onStatus?.("Transcribing with AssemblyAI (this may take a minute)...");

  const startTime = Date.now();

  while (true) {
    // Check timeout
    if (Date.now() - startTime > POLL_TIMEOUT_MS) {
      throw new Error(
        "AssemblyAI transcription timed out after 10 minutes. " +
          "The file may be too long or the service may be experiencing delays."
      );
    }

    // Wait before polling
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));

    const pollResponse = await fetch(
      `https://api.assemblyai.com/v2/transcript/${transcriptId}`,
      {
        method: "GET",
        headers,
      }
    );

    if (!pollResponse.ok) {
      const errorBody = await pollResponse.text();
      throw new Error(`AssemblyAI poll error (${pollResponse.status}): ${errorBody}`);
    }

    const pollData = await pollResponse.json();

    if (pollData.status === "completed") {
      // Build segments from utterances (timestamps in ms → convert to seconds)
      const segments = [];
      if (diarize && pollData.utterances) {
        for (const utt of pollData.utterances) {
          segments.push({
            speaker: `Speaker ${utt.speaker}`,
            start: utt.start / 1000,
            end: utt.end / 1000,
            text: utt.text.trim(),
          });
        }
      }

      return {
        provider: "assemblyai",
        raw: pollData,
        text: pollData.text || "",
        segments,
        duration: pollData.audio_duration || null,
      };
    }

    if (pollData.status === "error") {
      throw new Error(
        `AssemblyAI transcription failed: ${pollData.error || "Unknown error"}`
      );
    }

    // Still processing — update status
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    onStatus?.(`Transcribing with AssemblyAI... (${elapsed}s elapsed)`);
  }
}
