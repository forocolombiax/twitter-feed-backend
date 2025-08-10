require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// En producción pon tu dominio en origin
app.use(cors({ origin: '*' }));
app.use(express.static('public')); // sirve /public (embed.js)

const X_API_BASE = 'https://api.twitter.com/2';
const USERNAME = process.env.TWITTER_USERNAME;
let BEARER_TOKEN = process.env.BEARER_TOKEN;

try { BEARER_TOKEN = decodeURIComponent(BEARER_TOKEN || ''); } catch {}
if (!BEARER_TOKEN || !USERNAME) {
  console.error('Faltan BEARER_TOKEN o TWITTER_USERNAME en .env');
  process.exit(1);
}

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 min
let cache = { data: null, fetchedAt: 0 };

async function fetchUserId(username) {
  const url = `${X_API_BASE}/users/by/username/${encodeURIComponent(username)}`;
  const { data } = await axios.get(url, {
    headers: { Authorization: `Bearer ${BEARER_TOKEN}` },
    params: { 'user.fields': 'id,username,name,profile_image_url,verified' }
  });
  return data?.data?.id;
}

async function fetchTweets(userId, maxResults = 10) {
  const url = `${X_API_BASE}/users/${userId}/tweets`;
  const { data } = await axios.get(url, {
    headers: { Authorization: `Bearer ${BEARER_TOKEN}` },
    params: {
      max_results: Math.min(Math.max(maxResults, 5), 25),
      'tweet.fields': 'id,text,created_at,public_metrics,entities,attachments,referenced_tweets',
      expansions: 'attachments.media_keys,author_id,referenced_tweets.id,referenced_tweets.id.author_id',
      'media.fields': 'media_key,type,url,preview_image_url,width,height,alt_text',
      'user.fields': 'id,username,name,profile_image_url,verified'
    }
  });
  return data;
}

async function refreshCache() {
  try {
    const userId = await fetchUserId(USERNAME);
    const payload = await fetchTweets(userId, Number(process.env.MAX_RESULTS || 10));
    cache = { data: payload, fetchedAt: Date.now() };
    return cache.data;
  } catch (err) {
    throw normalizeXError(err);
  }
}

// refresco automático cada 15 min
setInterval(() => {
  refreshCache().catch(err => console.error('[X Feed] refresh falló:', err.message));
}, CACHE_TTL_MS);

// primera carga
refreshCache().catch(err => console.warn('[X Feed] carga inicial fallida:', err.message));

app.get('/api/health', (_req, res) => res.json({ ok: true, updatedAt: cache.fetchedAt }));

app.get('/api/tweets', async (req, res) => {
  try {
    const force = String(req.query.refresh || '') === '1';
    const isFresh = Date.now() - cache.fetchedAt < CACHE_TTL_MS;
    const data = force || !isFresh ? await refreshCache() : cache.data;

    res.set('Cache-Control', 'public, max-age=60');
    res.set('ETag', String(cache.fetchedAt));

    res.json({
      username: USERNAME,
      fetchedAt: cache.fetchedAt,
      ttlMs: CACHE_TTL_MS,
      ...data
    });
  } catch (err) {
    const { status, body } = err;
    res.status(status).json(body);
  }
});
app.get('/widget', (req, res) => {
  const limit = Number(req.query.limit || 8);
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html><meta charset="utf-8">
<style>
  body{margin:0;padding:0;background:transparent;font-family:system-ui,-apple-system,Segoe UI,Roboto,Ubuntu}
</style>
<div id="x-feed"></div>
<script src="/embed.js"
        data-endpoint="/api/tweets"
        data-mount="x-feed"
        data-limit="${limit}"></script>`);
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.listen(PORT, () => {
  console.log(`X Feed proxy listo en http://localhost:${PORT}`);
});

function normalizeXError(err) {
  if (err.response) {
    return {
      status: err.response.status || 500,
      body: {
        error: 'X API Error',
        status: err.response.status,
        detail: err.response.data || err.response.statusText
      }
    };
  }
  return { status: 500, body: { error: 'Server Error', detail: err.message } };
}
