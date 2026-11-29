const config = window.touchGrassConfig || {};
const authConfigured = Boolean(config.auth0Domain && config.auth0ClientId && config.auth0Audience);
let client;
let user;
let health;

function announce() {
  window.dispatchEvent(new CustomEvent('touch-grass-account-change', {
    detail: { user, configured: authConfigured, health },
  }));
}

function loadAuth0Sdk() {
  if (window.auth0?.createAuth0Client) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.auth0.com/js/auth0-spa-js/2.1/auth0-spa-js.production.js';
    script.onload = () => window.auth0?.createAuth0Client
      ? resolve()
      : reject(new Error('Auth0 SDK did not load correctly.'));
    script.onerror = () => reject(new Error('Could not load the Auth0 SDK. Check your connection.'));
    document.head.append(script);
  });
}

export async function initializeAccount() {
  if (!authConfigured) {
    health = { status: 'offline', geminiEnabled: false, elevenLabsEnabled: false };
    announce();
    return { configured: false, user: null, health };
  }

  await loadAuth0Sdk();
  client = await window.auth0.createAuth0Client({
    domain: config.auth0Domain,
    clientId: config.auth0ClientId,
    authorizationParams: {
      redirect_uri: window.location.origin + window.location.pathname,
      audience: config.auth0Audience,
    },
    cacheLocation: 'memory',
    useRefreshTokens: true,
  });

  if (new URLSearchParams(window.location.search).has('code') &&
      new URLSearchParams(window.location.search).has('state')) {
    await client.handleRedirectCallback();
    window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
  }
  user = await client.getUser() || null;

  const apiUrl = new URL('/api/health', config.apiBaseUrl || window.location.origin);
  const response = await fetch(apiUrl);
  if (!response.ok) throw new Error('The Touch Grass API is unavailable.');
  health = await response.json();
  announce();
  return { configured: true, user, health };
}

export function isSignedIn() {
  return Boolean(user);
}

export function accountInfo() {
  return { configured: authConfigured, user, health };
}

export async function signIn() {
  if (!client) throw new Error('Auth0 is not configured for this deployment.');
  await client.loginWithRedirect();
}

export async function signOut() {
  if (!client) return;
  await client.logout({
    logoutParams: { returnTo: window.location.origin + window.location.pathname },
  });
}

export async function apiJSON(path, options = {}) {
  if (!client || !user) throw new Error('Sign in before using online features.');
  const token = await client.getTokenSilently();
  const url = new URL(path, config.apiBaseUrl || window.location.origin);
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The Touch Grass API returned an unreadable response.');
  }
  if (!response.ok) throw new Error(payload.error || 'The online request failed.');
  return payload;
}

export async function apiAudio(path, options = {}) {
  if (!client || !user) throw new Error('Sign in before using online features.');
  const token = await client.getTokenSilently();
  const url = new URL(path, config.apiBaseUrl || window.location.origin);
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('The Touch Grass API returned an unreadable response.');
    }
    throw new Error(payload.error || 'The online request failed.');
  }
  if (!response.headers.get('content-type')?.startsWith('audio/')) {
    throw new Error('The Touch Grass API did not return audio.');
  }
  return response.blob();
}

export async function encodePhoto(photo) {
  const bytes = new Uint8Array(await photo.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
