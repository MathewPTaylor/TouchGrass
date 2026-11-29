import assert from 'node:assert/strict';
import { test } from 'node:test';
import { synthesizeSpeech } from './elevenlabs.js';

test('sends speech requests to ElevenLabs and returns the audio bytes', async (context) => {
  let request;
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    request = { url: String(url), options };
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  });

  const audio = await synthesizeSpeech('Hello from Sprig.', 'test-key');

  assert.deepEqual([...audio], [1, 2, 3]);
  assert.match(request.url, /text-to-speech\/EXAVITQu4vr4xnSDxMaL\?output_format=mp3_44100_128$/);
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['xi-api-key'], 'test-key');
  assert.deepEqual(JSON.parse(request.options.body), {
    text: 'Hello from Sprig.',
    model_id: 'eleven_flash_v2_5',
  });
});

test('returns a safe error when ElevenLabs rejects the request', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => new Response('upstream detail', { status: 401 }));

  await assert.rejects(
    synthesizeSpeech('Hello from Sprig.', 'test-key'),
    { status: 502, message: 'ElevenLabs could not create Sprig audio right now.' },
  );
});

test('requires a server-side API key', async (context) => {
  let called = false;
  context.mock.method(globalThis, 'fetch', async () => {
    called = true;
    return new Response();
  });

  await assert.rejects(synthesizeSpeech('Hello from Sprig.', ''), {
    status: 503,
    message: 'ELEVENLABS_API_KEY is not configured.',
  });
  assert.equal(called, false);
});
