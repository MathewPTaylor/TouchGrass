import 'dotenv/config';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { auth } from 'express-oauth2-jwt-bearer';
import pg from 'pg';
import { synthesizeSpeech } from './elevenlabs.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3000);
const categories = new Set(['tree', 'bird', 'grass', 'flower', 'moss', 'butterfly', 'fungus', 'fern']);
const uiDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../ui');
const auth0Domain = process.env.AUTH0_DOMAIN?.replace(/^https?:\/\//, '').replace(/\/+$/, '');
const auth0Audience = process.env.AUTH0_AUDIENCE;
const auth0ClientId = process.env.AUTH0_CLIENT_ID;
const databaseUrl = process.env.DATABASE_URL;
const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const geminiModel = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const elevenLabsApiKey = process.env.ELEVENLABS_API_KEY?.trim();

for (const [name, value] of Object.entries({
  DATABASE_URL: databaseUrl,
  AUTH0_DOMAIN: auth0Domain,
  AUTH0_AUDIENCE: auth0Audience,
  AUTH0_CLIENT_ID: auth0ClientId,
})) {
  if (!value || value.startsWith('YOUR_') || value.includes('YOUR-TIGER-DATA-HOST') || value.includes('.example')) {
    throw new Error(`Set ${name} in api/.env before starting the API.`);
  }
}

if (geminiApiKey?.startsWith('replace_with_')) {
  throw new Error('Replace the GEMINI_API_KEY placeholder or leave it empty to disable Gemini.');
}

const pool = new Pool({ connectionString: databaseUrl });
const requireAuth = auth({
  issuerBaseURL: `https://${auth0Domain}/`,
  audience: auth0Audience,
});

app.disable('x-powered-by');
app.use(express.json({ limit: '20mb' }));
app.get('/api/health', (_request, response) => {
  response.json({
    status: 'ok',
    geminiEnabled: Boolean(geminiApiKey),
    elevenLabsEnabled: Boolean(elevenLabsApiKey),
  });
});
app.use('/api', requireAuth);

function userId(request) {
  return request.auth.payload.sub;
}

function decodePhoto(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 4_200_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw Object.assign(new Error('A journal photo is invalid or too large.'), { status: 400 });
  }
  const photo = Buffer.from(value, 'base64');
  if (!photo.length || photo.length > 3_000_000) {
    throw Object.assign(new Error('Journal photos must be 3 MB or smaller.'), { status: 413 });
  }
  return photo;
}

function validateEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      typeof entry.id !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(entry.id) ||
      !categories.has(entry.category) || !['pending', 'review', 'different', 'complete', 'example'].includes(entry.state) ||
      !Number.isSafeInteger(entry.savedAt) || entry.savedAt < 0) {
    throw Object.assign(new Error('A journal entry has invalid fields.'), { status: 400 });
  }
}

function photoBase64(photo) {
  return photo ? photo.toString('base64') : undefined;
}

app.get('/api/sync', async (request, response, next) => {
  try {
    const uid = userId(request);
    const [studyResult, entriesResult] = await Promise.all([
      pool.query('SELECT payload FROM user_study_state WHERE auth0_sub = $1', [uid]),
      pool.query(
        'SELECT payload, photo FROM journal_entries WHERE auth0_sub = $1 ORDER BY saved_at DESC',
        [uid],
      ),
    ]);
    response.json({
      study: studyResult.rows[0]?.payload ?? null,
      entries: entriesResult.rows.map(({ payload, photo }) => ({
        ...payload,
        ...(photo ? { photoBase64: photoBase64(photo) } : {}),
      })),
    });
  } catch (error) {
    next(error);
  }
});

app.put('/api/sync', async (request, response, next) => {
  const { study, entries, deletedIds = [] } = request.body ?? {};
  if (!study || typeof study !== 'object' || Array.isArray(study) ||
      !Array.isArray(entries) || entries.length > 500 || !Array.isArray(deletedIds) ||
      deletedIds.length > 500 || deletedIds.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(id))) {
    response.status(400).json({ error: 'Expected a study state and up to 500 journal entries.' });
    return;
  }

  const normalized = [];
  try {
    for (const entry of entries) {
      validateEntry(entry);
      const { photoBase64: encodedPhoto, photo: _localPhoto, ...payload } = entry;
      normalized.push({ payload, photo: decodePhoto(encodedPhoto) });
    }
  } catch (error) {
    response.status(error.status || 400).json({ error: error.message });
    return;
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO user_study_state (auth0_sub, payload, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (auth0_sub) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`,
      [userId(request), study],
    );
    for (const { payload, photo } of normalized) {
      await client.query(
        `INSERT INTO journal_entries (auth0_sub, entry_id, category, state, saved_at, payload, photo)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (auth0_sub, entry_id) DO UPDATE SET
           category = EXCLUDED.category, state = EXCLUDED.state, saved_at = EXCLUDED.saved_at,
           payload = EXCLUDED.payload, photo = EXCLUDED.photo, updated_at = NOW()
         WHERE journal_entries.saved_at <= EXCLUDED.saved_at`,
        [userId(request), payload.id, payload.category, payload.state, payload.savedAt, payload, photo],
      );
    }
    for (const entryId of deletedIds) {
      await client.query('DELETE FROM journal_entries WHERE auth0_sub = $1 AND entry_id = $2', [userId(request), entryId]);
    }
    await client.query('COMMIT');
    response.json({ saved: normalized.length });
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Could not roll back the cloud sync transaction:', rollbackError);
      }
    }
    next(error);
  } finally {
    client?.release();
  }
});

const identifyLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

app.post('/api/identify', identifyLimiter, async (request, response, next) => {
  try {
    if (!geminiApiKey) {
      response.status(503).json({ error: 'Gemini is not configured on this server.' });
      return;
    }
    const { category, mimeType, photoBase64 } = request.body ?? {};
    if (!categories.has(category) || mimeType !== 'image/jpeg' ||
        typeof photoBase64 !== 'string' || photoBase64.length > 4_200_000) {
      response.status(400).json({ error: 'Provide a JPEG photo and a supported nature quest.' });
      return;
    }
    const photo = decodePhoto(photoBase64);
    const prompt = `Identify the main subject in this photo for a nature photo quest.
The requested category is "${category}". Decide whether the visible subject matches this category.
If the category is clear, return verdict "match"; if a different supported category is clearly shown,
return "different"; otherwise return "uncertain". Give a species name only when the image supports
one, and otherwise use null. Never guess a species. Do not provide advice about eating, collecting,
or handling wildlife. Return only JSON with keys verdict, category, speciesName, scientificName,
confidence, and reason. category must be one of ${[...categories].join(', ')} or null.
confidence must be a number from 0 to 1. Keep reason under 240 characters.`;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 30_000);
    let result;
    try {
      const apiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`,
        {
          method: 'POST',
          signal: abort.signal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: photo.toString('base64') } },
              ],
            }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
          }),
        },
      );
      if (!apiResponse.ok) {
        response.status(502).json({ error: 'Gemini could not identify this photo right now.' });
        return;
      }
      const data = await apiResponse.json();
      const text = data.candidates?.[0]?.content?.parts?.find((part) => part.text)?.text;
      result = JSON.parse(text);
    } finally {
      clearTimeout(timeout);
    }

    if (!result || !['match', 'different', 'uncertain'].includes(result.verdict) ||
        (result.category !== null && result.category !== undefined && !categories.has(result.category))) {
      response.status(502).json({ error: 'Gemini returned an invalid identification result.' });
      return;
    }
    const confidence = Number(result.confidence);
    const detectedCategory = result.category ?? null;
    const confident = Number.isFinite(confidence) && confidence >= 0.7;
    const verdict = confident && detectedCategory === category && result.verdict === 'match'
      ? 'match'
      : confident && detectedCategory && detectedCategory !== category && result.verdict === 'different'
        ? 'different'
        : 'uncertain';
    response.json({
      verdict,
      best: detectedCategory,
      speciesName: verdict === 'match' && typeof result.speciesName === 'string'
        ? result.speciesName.slice(0, 120)
        : undefined,
      scientificName: verdict === 'match' && typeof result.scientificName === 'string'
        ? result.scientificName.slice(0, 120)
        : undefined,
      confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
      reason: typeof result.reason === 'string' ? result.reason.slice(0, 240) : '',
      method: 'gemini',
    });
  } catch (error) {
    next(error);
  }
});

const speechLimiter = rateLimit({
  windowMs: 60_000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Sprig voice is rate-limited. Try again in a minute.' });
  },
});

app.post('/api/speech', speechLimiter, async (request, response, next) => {
  if (!elevenLabsApiKey) {
    response.status(503).json({ error: 'Sprig voice is not configured on this server.' });
    return;
  }
  const { text } = request.body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) {
    response.status(400).json({ error: 'Provide quest text of 1,000 characters or fewer.' });
    return;
  }

  try {
    const audio = await synthesizeSpeech(text.trim(), elevenLabsApiKey);
    response.type('audio/mpeg').send(audio);
  } catch (error) {
    next(error);
  }
});

app.get('/config.js', (_request, response) => {
  response.type('text/javascript').send(
    `window.touchGrassConfig = Object.freeze(${JSON.stringify({
      auth0Domain,
      auth0ClientId,
      auth0Audience,
      apiBaseUrl: '',
    })});`,
  );
});

app.use(express.static(uiDirectory, { index: 'index.html' }));
app.get('*', (request, response, next) => {
  if (request.path.startsWith('/api/')) {
    response.status(404).json({ error: 'API route not found.' });
    return;
  }
  response.sendFile(path.join(uiDirectory, 'index.html'), (error) => {
    if (error) next(error);
  });
});

app.use((error, _request, response, _next) => {
  console.error(error);
  if (response.headersSent) return;
  response.status(error.status || 500).json({
    error: error.status ? error.message : 'The server could not complete the request.',
  });
});

async function start() {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(schema);
  app.listen(port, () => console.log(`Touch Grass API listening on port ${port}`));
}

start().catch((error) => {
  console.error('Touch Grass API startup failed:', error);
  process.exitCode = 1;
});
