const voiceId = 'EXAVITQu4vr4xnSDxMaL';
const modelId = 'eleven_flash_v2_5';

export async function synthesizeSpeech(text, apiKey) {
  if (!apiKey) {
    throw Object.assign(new Error('ELEVENLABS_API_KEY is not configured.'), { status: 503 });
  }

  let response;
  try {
    response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(30_000),
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify({ text, model_id: modelId }),
      },
    );
  } catch {
    throw Object.assign(
      new Error('ElevenLabs could not create Sprig audio right now.'),
      { status: 502 },
    );
  }

  if (!response.ok) {
    throw Object.assign(
      new Error('ElevenLabs could not create Sprig audio right now.'),
      { status: 502 },
    );
  }

  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length) {
    throw Object.assign(
      new Error('ElevenLabs returned an empty audio response.'),
      { status: 502 },
    );
  }
  return audio;
}
