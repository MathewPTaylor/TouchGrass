import { challenges, species, samples, dateKey, dayFromKey, breakTargets } from './data.js';
import { readEntries, putEntry, removeEntry } from './journal.js';
import { classifyPhoto, preparePhoto, readPhoto } from './recognition.js';
import { presets, initialStudy, parseMinutes, beginStudy, advanceStudy, remainingStudy, pauseStudy, resumeStudy, endStudy, completeBreak, changeBreakTarget, clockText } from './study.js';
import { accountInfo, apiAudio, apiJSON, encodePhoto, initializeAccount, isSignedIn, signIn, signOut } from './account.js';

const main = document.querySelector('#main');
const modal = document.querySelector('#modal');
const dialog = document.querySelector('#dialog-body');
const photoInput = document.querySelector('#photo-input');
const cameraInput = document.querySelector('#camera-input');
const nav = [...document.querySelectorAll('[data-view]')];
const fullDate = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const sessionDate = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const studyKey = 'touch-grass-study-v1';
const deletedEntriesKey = 'touch-grass-deleted-entries-v1';
const device = window.touchGrassAndroid || window.touchGrass;
const markupEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const filters = ['All', 'Plants', 'Birds', 'Insects', 'Fungi'];
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('touch-grass-journal') : null;
const images = new WeakMap();

let entries = [];
let today = dateKey();
let view = 'study';
let study = loadStudy();
let draftMinutes = String(study.minutes);
let draftSubject = study.subject;
let studyError = '';
let filter = 'All';
let flow;
let stream;
let dialogPhotoUrl;
let focusedFrom;
let openPanel;
let storageFailed = false;
let retrying = false;
let cloudStatus = '';
let cloudTimer;
let cloudQueue = Promise.resolve();
let account = accountInfo();
let sprigLoading = false;
let sprigError = '';
let sprigAudio;
let sprigAudioUrl;

function loadStudy() {
  try {
    const value = JSON.parse(localStorage.getItem(studyKey));
    if (value && parseMinutes(value.minutes) !== null && typeof value.subject === 'string' && Array.isArray(value.sessions)) return value;
  } catch {
    // Use the default settings when there is no readable study history.
  }
  return initialStudy();
}

function deletedEntryIds() {
  try {
    const value = JSON.parse(localStorage.getItem(deletedEntriesKey) || '[]');
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function markEntryDeleted(id) {
  const deleted = new Set(deletedEntryIds());
  deleted.add(id);
  localStorage.setItem(deletedEntriesKey, JSON.stringify([...deleted].slice(-500)));
}

function unmarkEntryDeleted(id) {
  const deleted = deletedEntryIds();
  if (!deleted.includes(id)) return;
  localStorage.setItem(deletedEntriesKey, JSON.stringify(deleted.filter((item) => item !== id)));
}

function escapeMarkup(value) {
  return String(value).replace(/[&<>"']/g, (character) => markupEntities[character]);
}

function scheduleReminder(current) {
  if (current?.phase === 'running') device?.scheduleReminder(current.id, current.deadline);
}

function saveStudy(next) {
  if (next === study) return false;
  next = { ...next, updatedAt: Date.now() };
  try {
    localStorage.setItem(studyKey, JSON.stringify(next));
  } catch {
    studyError = 'This device could not save the study session.';
    return false;
  }

  const previous = study.current;
  if (previous?.phase === 'break' &&
      (next.current?.phase !== 'break' || next.current.id !== previous.id || next.current.category !== previous.category)) {
    stopSprigAudio();
    sprigError = '';
  }
  study = next;
  studyError = '';
  if (previous && (!study.current || study.current.phase === 'paused')) device?.cancelReminder(previous.id);
  if (study.current?.phase === 'running' && study.current.deadline !== previous?.deadline) scheduleReminder(study.current);
  queueCloudSync();
  return true;
}

function nextCategory(exclude) {
  const options = breakTargets.filter((category) => category !== exclude);
  return options[Math.floor(Math.random() * options.length)];
}

function icon(name) {
  return '<i class="icon icon-' + name + '" aria-hidden="true"></i>';
}

function button(label, action, name, style = 'primary', disabled = false) {
  return '<button type="button" class="button button-' + style + '" data-action="' + action + '"' +
    (disabled ? ' disabled' : '') + '>' + (name ? icon(name) : '') + label + '</button>';
}

function badge(label, name) {
  return '<span class="badge">' + (name ? icon(name) : '') + label + '</span>';
}

function cover(key) {
  return 'assets/' + key + '.webp';
}

function imageFor(entry) {
  if (entry.image) return cover(entry.image);
  if (!entry.photo) return '';
  if (!images.has(entry)) images.set(entry, URL.createObjectURL(entry.photo));
  return images.get(entry);
}

function detailFor(entry) {
  return species[entry.speciesId] || challenges[entry.category];
}

function header(kicker, title, copy, name) {
  return `<div class="page-head">
    <div class="eyebrow">${icon(name)}${kicker}</div>
    <h1>${title}</h1>
    <p>${copy}</p>
  </div>`;
}

function formatDay(key, formatter = shortDate) {
  return formatter.format(dayFromKey(key));
}

function questTitle(quest, styled) {
  return 'Find ' + quest.target.replace(quest.emphasis, styled ? '<em>' + quest.emphasis + '</em>' : quest.emphasis) + '.';
}

function card(entry) {
  const detail = detailFor(entry);
  const category = challenges[entry.category];
  const image = imageFor(entry);
  const status = entry.state === 'pending' ? 'Awaiting identification' :
    entry.state === 'review' ? 'Needs review' : entry.state === 'different' ? 'Try a different photo' :
    entry.demo ? 'Demo discovery' : entry.state === 'example' ? detail.latin : formatDay(entry.date);
  return `<button type="button" class="entry-card" data-entry="${entry.id}">
    <span class="entry-image">
      ${image ? '<img alt="" src="' + image + '" loading="lazy">' : icon(category.icon)}
      ${badge(category.group, category.icon)}
    </span>
    <span class="entry-copy">
      <strong>${entry.state === 'complete' || entry.state === 'example' ? escapeMarkup(entry.speciesName || detail.name) : category.name + ' quest'}</strong>
      <span class="entry-note">${status}</span>
    </span>
  </button>`;
}

function recentMarkup() {
  const recent = entries.filter((entry) => entry.state === 'complete').slice(0, 3);
  return `<section class="recent" aria-labelledby="recent-title">
    <div class="section-head">
      <div><h2 id="recent-title">Recent discoveries</h2><p>${recent.length ? 'From your nature journal.' : 'Sample discoveries from the field guide.'}</p></div>
      <a class="button button-tertiary" href="#journal">Open journal ${icon('book-open')}</a>
    </div>
    <div class="cards">${(recent.length ? recent : samples).map(card).join('')}</div>
  </section>`;
}

function statsMarkup(sessions) {
  const minutes = sessions.reduce((total, session) => total + Math.round(session.duration / 60000), 0);
  const breaks = sessions.filter((session) => session.breakStatus === 'completed').length;
  return `<dl class="study-stats">
    <div><dd>${minutes}</dd><dt>Minutes</dt></div>
    <div><dd>${sessions.length}</dd><dt>Sessions</dt></div>
    <div><dd>${breaks}</dd><dt>Photo breaks</dt></div>
  </dl>`;
}

function studySettings(current) {
  const active = Boolean(current);
  return `<section class="side-card study-config">
    <div class="study-panel-title"><span class="side-icon">${icon('clock')}</span><h2>Session settings</h2></div>
    <form id="study-settings">
      <div class="study-fields">
        <label>Subject (optional)<input id="study-subject" type="text" maxlength="60" placeholder="e.g. Biology" value="${escapeMarkup(draftSubject)}" ${active ? 'disabled' : ''}></label>
        <label>Minutes<input id="study-minutes" type="number" min="1" max="300" step="1" inputmode="numeric" required value="${escapeMarkup(draftMinutes)}" ${active ? 'disabled' : ''}></label>
      </div>
      <div class="preset-row" aria-label="Focus duration presets">
        ${presets.map((minutes) => `<button class="preset" type="button" data-preset="${minutes}" aria-pressed="${Number(draftMinutes) === minutes}" ${active ? 'disabled' : ''}>${minutes} min</button>`).join('')}
      </div>
      <p id="study-error" class="study-error" role="status">${studyError}</p>
    </form>
  </section>`;
}

function timerMarkup(current) {
  const duration = parseMinutes(draftMinutes) ?? study.minutes;
  const remaining = current ? remainingStudy(current, Date.now()) : duration * 60000;
  const paused = current?.phase === 'paused';
  const progress = current ? Math.max(0, 1 - remaining / current.duration) * 100 : 0;
  const label = current ? paused ? 'Paused' : 'In focus' : 'Ready to start';
  const actions = current ?
    button(paused ? 'Resume' : 'Pause', paused ? 'resume-study' : 'pause-study', 'clock') + button('End session', 'end-study', 'x', 'secondary') :
    '<button type="submit" form="study-settings" class="button button-primary">' + icon('clock') + 'Start study</button>';

  return `<section class="timer-card" aria-labelledby="timer-title">
    <div class="eyebrow">${icon('clock')} Focus session</div>
    <h2 id="timer-title">${current?.subject ? escapeMarkup(current.subject) : 'Study timer'}</h2>
    <div class="timer-dial" id="timer-dial" style="--progress:${progress}%">
      <div><div class="timer-count" id="timer-count" role="timer">${clockText(remaining)}</div><div class="timer-status">${label}</div></div>
    </div>
    <div class="actions">${actions}</div>
  </section>`;
}

function breakMarkup(current) {
  const quest = challenges[current.category];
  const saved = entries.find((entry) => entry.id === 'study-' + current.id);
  const sprigVoice = account.health?.elevenLabsEnabled
    ? account.user
      ? button(sprigLoading ? 'Preparing Sprig...' : 'Hear Sprig', 'speak-quest', 'sparkles', 'tertiary', sprigLoading)
      : '<span class="break-note">Sign in to hear Sprig read this quest.</span>'
    : '';
  return `${header('Focus session complete', 'Time to <em>step outside.</em>', 'Take a short break and photograph something you find in nature.', 'check')}
    <section class="quest break-hero" aria-labelledby="break-title">
      ${quest.image ? `<img class="quest-photo" src="${cover(quest.image)}" alt="" fetchpriority="high">` : ''}
      <div class="quest-meta">
        <span class="quest-tag">${icon('compass')} Your nature quest</span>
        <span class="quest-tag difficulty">${icon(quest.icon)} ${quest.level}</span>
      </div>
      <div class="quest-content">
        <h2 id="break-title">${questTitle(quest, true)}</h2>
        <p>${quest.description}</p>
        <div class="break-actions">
          ${button(saved ? 'Continue photo check' : 'Start photo break', 'break-photo', 'camera')}
          ${saved ? '' : button('Choose another quest', 'new-quest', 'refresh-cw', 'tertiary')}
          ${sprigVoice}
          ${button('Skip this break', 'skip-break', null, 'tertiary')}
        </div>
      </div>
    </section>
    ${sprigError ? '<p class="notice error" role="status">' + escapeMarkup(sprigError) + '</p>' : ''}
    ${studyError ? '<p class="notice error" role="status">' + studyError + '</p>' : ''}
    <p class="break-note">${icon('lightbulb')} ${quest.tip}</p>`;
}

function studyMarkup() {
  if (study.current?.phase === 'break') return breakMarkup(study.current);
  const sessions = study.sessions.filter((session) => dateKey(new Date(session.finishedAt)) === today);
  return `${header(formatDay(today, fullDate), 'Focus, then <em>get outside.</em>', 'Set a study timer. When it ends, take a nature photo break.', 'calendar-days')}
    <div class="study-grid">
      ${timerMarkup(study.current)}
      <aside class="study-tools">
        ${studySettings(study.current)}
        <section class="side-card study-today">
          <div class="study-panel-title"><span class="side-icon">${icon('calendar-days')}</span><h2>Today’s progress</h2></div>
          ${statsMarkup(sessions)}
        </section>
      </aside>
    </div>
    ${recentMarkup()}`;
}

function historyMarkup() {
  const rows = study.sessions.map((session) => {
    const outcome = session.breakStatus === 'completed' ? 'Photo break complete' : session.breakStatus === 'skipped' ? 'Break skipped' : 'Break ready';
    return `<li>
      <span class="side-icon">${icon('clock')}</span>
      <span><strong>${escapeMarkup(session.subject || 'Study session')}</strong><small>${sessionDate.format(new Date(session.finishedAt))} · ${Math.round(session.duration / 60000)} min</small></span>
      ${badge(outcome)}
    </li>`;
  }).join('');
  return `${header('Your progress', 'Study <em>history.</em>', 'Completed focus sessions and outdoor photo breaks.', 'calendar-days')}
    ${rows ? '<ol class="study-history">' + rows + '</ol>' : '<div class="empty"><p>Your finished study sessions will appear here.</p><a class="button button-tertiary" href="#study">Set a study timer</a></div>'}`;
}

function journalMarkup() {
  const filtered = entries.filter((entry) => filter === 'All' || challenges[entry.category].group === filter);
  const examples = samples.filter((entry) => filter === 'All' || challenges[entry.category].group === filter);
  const empty = entries.length ? 'You haven’t added a discovery in this group yet.' : 'Your first discovery is waiting outside.';
  const count = entries.filter((entry) => entry.state === 'complete' && !entry.demo).length;
  return `${header('Your collection', 'Nature <em>journal.</em>', count + (count === 1 ? ' discovery' : ' discoveries') + ' saved on this device.', 'book-open')}
    ${storageFailed ? '<p class="notice error">This browser is currently unable to open local journal storage.</p>' : ''}
    <div class="filters" aria-label="Filter discoveries">${filters.map((label) =>
      `<button type="button" class="filter" data-filter="${label}" aria-pressed="${label === filter}">${label}</button>`).join('')}</div>
    ${filtered.length ? '<div class="cards">' + filtered.map(card).join('') + '</div>' :
      '<div class="empty"><p>' + empty + '</p><a class="button button-tertiary" href="#study">Go to your study timer</a></div>'}
    ${examples.length ? '<section class="sample-section"><div class="section-head"><h2>Sample discoveries</h2></div><div class="cards">' +
      examples.map(card).join('') + '</div></section>' : ''}`;
}

function guideMarkup() {
  const cards = Object.entries(challenges).map(([id, quest]) => `
    <button type="button" class="guide-card" data-guide="${id}">
      <span class="side-icon">${icon(quest.icon)}</span>
      <span><strong>${quest.name}</strong><small>${quest.habitat}</small></span>
    </button>`).join('');
  return `${header('Nature reference', 'Field <em>guide.</em>', 'Get to know the plants, birds, insects and fungi you might meet on a quest.', 'leaf')}
    <div class="guide-grid">${cards}</div>
    <section class="sample-section"><div class="section-head"><h2>Species profiles</h2></div><div class="cards">${samples.map(card).join('')}</div></section>`;
}

function render() {
  const pending = study.current?.phase === 'break' && view !== 'study' ?
    '<p class="break-note"><a href="#study">' + icon('leaf') + 'Your study session is complete. Open your nature break.</a></p>' : '';
  const page = view === 'journal' ? journalMarkup() : view === 'guide' ? guideMarkup() : view === 'history' ? historyMarkup() : studyMarkup();
  main.innerHTML = pending + page;
  for (const link of nav) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  renderAccount();
}

function renderAccount() {
  const controls = document.querySelector('#account-controls');
  if (!controls) return;
  if (!account.configured) {
    controls.innerHTML = '<span class="offline-status"><i class="icon icon-check" aria-hidden="true"></i>On device</span>';
    return;
  }
  const status = cloudStatus || (account.user ? 'Signed in' : 'Cloud ready');
  controls.innerHTML = (account.user
    ? '<span class="account-name">' + escapeMarkup(account.user.name || account.user.email || 'Signed in') + '</span>' +
      button('Sign out', 'sign-out', null, 'secondary')
    : button('Sign in', 'sign-in', null, 'secondary')) +
    '<span class="sync-status" role="status">' + escapeMarkup(status) + '</span>';
}

function stopSprigAudio() {
  const player = sprigAudio;
  const url = sprigAudioUrl;
  sprigAudio = undefined;
  sprigAudioUrl = undefined;
  player?.pause();
  if (url) URL.revokeObjectURL(url);
}

function releaseSprigAudio(player, url) {
  if (sprigAudio === player) {
    sprigAudio = undefined;
    sprigAudioUrl = undefined;
  }
  URL.revokeObjectURL(url);
}

async function speakQuest() {
  const current = study.current;
  if (current?.phase !== 'break' || sprigLoading) return;

  const quest = challenges[current.category];
  const text = `Hi, I'm Sprig. Your focus session is complete. ${questTitle(quest, false)} ${quest.description} Here's a tip: ${quest.tip}`;
  sprigLoading = true;
  sprigError = '';
  stopSprigAudio();
  render();

  let audioUrl;
  try {
    const audioBlob = await apiAudio('/api/speech', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    if (!isSignedIn() || study.current?.id !== current.id ||
        study.current?.category !== current.category || view !== 'study') {
      return;
    }

    audioUrl = URL.createObjectURL(audioBlob);
    const player = new Audio(audioUrl);
    sprigAudio = player;
    sprigAudioUrl = audioUrl;
    player.addEventListener('ended', () => releaseSprigAudio(player, audioUrl), { once: true });
    player.addEventListener('error', () => releaseSprigAudio(player, audioUrl), { once: true });
    await player.play();
  } catch (error) {
    if (audioUrl) {
      if (sprigAudioUrl === audioUrl) stopSprigAudio();
      else URL.revokeObjectURL(audioUrl);
    }
    sprigError = 'Sprig could not read this quest: ' + (error instanceof Error ? error.message : 'audio playback failed.');
  } finally {
    sprigLoading = false;
    render();
  }
}

function photoToBase64(value) {
  return encodePhoto(value);
}

function restorePhoto(entry) {
  if (!entry.photoBase64) return entry;
  const bytes = Uint8Array.from(atob(entry.photoBase64), (character) => character.charCodeAt(0));
  const { photoBase64: _photoBase64, ...rest } = entry;
  return { ...rest, photo: new Blob([bytes], { type: 'image/jpeg' }) };
}

function mergeStudies(local, remote) {
  if (!remote) return local;
  const newest = (remote.updatedAt || 0) > (local.updatedAt || 0) ? remote : local;
  const sessions = new Map();
  for (const session of [...(local.sessions || []), ...(remote.sessions || [])]) {
    const previous = sessions.get(session.id);
    if (!previous || (session.finishedAt || 0) >= (previous.finishedAt || 0)) sessions.set(session.id, session);
  }
  return { ...newest, sessions: [...sessions.values()].sort((a, b) => b.finishedAt - a.finishedAt) };
}

async function syncFromCloud() {
  cloudStatus = 'Syncing…';
  renderAccount();
  const remote = await apiJSON('/api/sync');
  const localEntries = await readEntries();
  const deletedIds = new Set(deletedEntryIds());
  const remoteEntries = remote.entries.map(restorePhoto).filter((entry) => !deletedIds.has(entry.id));
  const mergedEntries = new Map(localEntries.map((entry) => [entry.id, entry]));
  for (const entry of remoteEntries) {
    const previous = mergedEntries.get(entry.id);
    if (!previous || entry.savedAt > previous.savedAt) mergedEntries.set(entry.id, entry);
  }
  const localById = new Map(localEntries.map((entry) => [entry.id, entry]));
  for (const entry of mergedEntries.values()) {
    await putEntry(entry, localById.get(entry.id)?.savedAt);
  }
  saveStudy(mergeStudies(study, remote.study));
  clearTimeout(cloudTimer);
  await refreshEntries();
  await sendCloudSnapshot();
  cloudStatus = 'Synced';
  renderAccount();
}

async function sendCloudSnapshot() {
  if (!isSignedIn()) return;
  const localEntries = await readEntries();
  const entriesWithPhotos = await Promise.all(localEntries.map(async (entry) => ({
    ...entry,
    ...(entry.photo ? { photoBase64: await photoToBase64(entry.photo) } : {}),
  })));
  const deletedIds = deletedEntryIds();
  await apiJSON('/api/sync', {
    method: 'PUT',
    body: JSON.stringify({ study, entries: entriesWithPhotos, deletedIds }),
  });
  for (const id of deletedIds) unmarkEntryDeleted(id);
}

function queueCloudSync() {
  if (!isSignedIn()) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    cloudStatus = 'Syncing…';
    renderAccount();
    cloudQueue = cloudQueue.then(sendCloudSnapshot).then(() => {
      cloudStatus = 'Synced';
    }).catch((error) => {
      cloudStatus = 'Sync failed: ' + error.message;
    }).finally(renderAccount);
  }, 500);
}

async function refreshEntries() {
  let latest;
  try {
    latest = await readEntries();
    storageFailed = false;
  } catch {
    storageFailed = true;
    render();
    return;
  }
  const previous = entries;
  entries = latest;
  const current = study.current;
  if (current?.phase === 'break' && entries.some((entry) => entry.studyId === current.id && entry.state === 'complete' && !entry.demo)) {
    saveStudy(completeBreak(study, current.id, 'completed'));
  }
  render();
  for (const entry of previous) {
    if (images.has(entry)) URL.revokeObjectURL(images.get(entry));
  }
}

function updateToday() {
  const current = dateKey();
  if (current !== today) {
    today = current;
    render();
  }
}

function changeView(focus = false) {
  const next = location.hash.slice(1);
  if (next !== 'study') stopSprigAudio();
  view = ['journal', 'guide', 'history'].includes(next) ? next : 'study';
  updateToday();
  render();
  if (focus) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
}

function showDialog(markup, panel) {
  openPanel = panel;
  dialog.innerHTML = markup;
  if (!modal.open) {
    focusedFrom = document.activeElement;
    modal.showModal();
  }
  dialog.querySelector('#dialog-title')?.focus({ preventScroll: true });
}

function dialogFrame(kicker, title, body, image) {
  return `${image ? '<img class="discovery-image" src="' + image + '" alt="Discovery photograph">' : ''}
    <div class="dialog-inner">
      <button class="close" type="button" data-action="close" aria-label="Close">${icon('x')}</button>
      <div class="eyebrow">${kicker}</div>
      <h2 id="dialog-title" tabindex="-1">${title}</h2>
      ${body}
    </div>`;
}

function detailMarkup(detail) {
  return `${detail.latin ? '<p class="scientific">' + detail.latin + '</p>' : ''}
    <p>${detail.summary}</p>
    <div class="fact-grid">
      <div class="fact"><strong>${icon('map-pin')}Habitat</strong><p>${detail.habitat}</p></div>
      <div class="fact"><strong>${icon('lightbulb')}Did you know?</strong><p>${detail.fact}</p></div>
    </div>
    <a class="source-link" href="${detail.source}" target="_blank" rel="noopener noreferrer">Read the field reference</a>`;
}

function showDiscovery(entry, justSaved = false) {
  const detail = detailFor(entry);
  const displayName = entry.speciesName || detail.name;
  const kicker = entry.state === 'example' ? 'Field guide example' : entry.demo ? 'Demo discovery' :
    justSaved ? 'Challenge complete' : formatDay(entry.date) + ' discovery';
  const identification = entry.demo ? 'You tried the quest with a sample image. Sample photos leave your outdoor break open.' :
    entry.method === 'confirmed' ? 'Category confirmed by you.' :
    entry.method === 'gemini' ? entry.speciesName
      ? 'Gemini suggests this species as a possible match.'
      : 'Gemini matched the requested category; review the photo yourself.' :
    entry.speciesId && entry.state !== 'example' ? 'Possible species match based on this photo.' :
    entry.state === 'complete' ? 'Identified to category.' : '';
  const onlineError = entry.onlineError ?
    '<div class="notice error">Gemini was unavailable: ' + escapeMarkup(entry.onlineError) + ' The offline result is still saved.</div>' : '';
  const speciesNote = entry.scientificName ? '<p class="scientific">' + escapeMarkup(entry.scientificName) + '</p>' : '';
  const reason = entry.identificationReason ? '<div class="notice">' + escapeMarkup(entry.identificationReason) + '</div>' : '';
  // The modal owns its image URL because journal refreshes can replace the underlying entry objects.
  if (entry.photo) {
    clearDialogPhoto();
    dialogPhotoUrl = URL.createObjectURL(entry.photo);
  }
  showDialog(dialogFrame(kicker, escapeMarkup(displayName),
    speciesNote + detailMarkup(detail) + (identification ? '<div class="notice">' + identification + '</div>' : '') +
    reason + onlineError +
    (justSaved ? '<div class="actions">' + button('Open journal', 'open-journal', 'book-open') + '</div>' : ''),
    entry.photo ? dialogPhotoUrl : imageFor(entry)), 'detail');
}

function showGuide(category) {
  const quest = challenges[category];
  showDialog(dialogFrame('Field guide', quest.name, detailMarkup(quest), quest.image && cover(quest.image)), 'guide');
}

function clearDialogPhoto() {
  if (dialogPhotoUrl) URL.revokeObjectURL(dialogPhotoUrl);
  dialogPhotoUrl = undefined;
}

function resetFlow(date, category, existing, studyId) {
  stopCamera();
  clearDialogPhoto();
  flow = { date, category, studyId, previous: existing, photo: existing?.photo, demo: Boolean(existing?.demo) };
  if (flow.photo) dialogPhotoUrl = URL.createObjectURL(flow.photo);
  showCapture();
}

function showCapture(message = '', live = false) {
  const quest = challenges[flow.category];
  const finder = live ? '<video id="camera-video" autoplay playsinline muted aria-label="Camera preview"></video>' :
    '<div class="viewfinder-placeholder">' + icon(quest.icon) + '</div><div class="viewfinder-corners"></div>';
  const gemini = account.user && account.health?.geminiEnabled && !flow.demo
    ? '<div class="dialog-subaction">' +
      button(flow.useGemini ? 'Gemini second opinion on' : 'Ask Gemini too', 'toggle-gemini', 'sparkles', 'tertiary') +
      (flow.useGemini ? '<p class="notice">The photo will be sent securely to this app’s backend and Google Gemini. The offline check still runs.</p>' : '') +
      '</div>'
    : '';
  showDialog(dialogFrame('Photo challenge', questTitle(quest, false),
    `<p>${quest.description}</p>
    <div class="viewfinder">${finder}</div>
    ${message ? '<div class="notice error" role="status">' + message + '</div>' : ''}
    ${gemini}
    <div class="actions">
      ${button(live ? 'Take photo' : 'Open camera', live ? 'capture' : 'camera', 'camera')}
      ${button('Choose photo', 'upload', 'image', 'secondary')}
    </div>
    ${quest.image && !flow.previous && !live ? '<div class="dialog-subaction">' +
      button('Try a sample photo', 'sample', 'sparkles', 'tertiary') + '</div>' : ''}`), 'capture');
}

function showProcessing(heading = 'Looking closely…') {
  showDialog(dialogFrame('Photo challenge', heading,
    `<div class="viewfinder">${dialogPhotoUrl ? '<img alt="Your photo" src="' + dialogPhotoUrl + '">' : '<span class="spinner" aria-hidden="true"></span>'}</div>
    <p role="status">${flow?.useGemini ? 'Checking on this device, then asking Gemini for a second opinion.' : 'Checking your photo on this device.'}</p>`), 'working');
}

async function openCamera() {
  if (window.touchGrassAndroid || !navigator.mediaDevices?.getUserMedia) {
    cameraInput.click();
    return;
  }
  const current = flow;
  const trigger = dialog.querySelector('[data-action="camera"]');
  if (!trigger) return;
  trigger.disabled = true;
  try {
    const feed = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
    });
    if (flow !== current || openPanel !== 'capture') {
      feed.getTracks().forEach((track) => track.stop());
      return;
    }
    stopCamera();
    stream = feed;
    showCapture('', true);
    const video = dialog.querySelector('video');
    video.srcObject = stream;
    const shutter = dialog.querySelector('[data-action="capture"]');
    shutter.disabled = true;
    video.addEventListener('loadeddata', () => { shutter.disabled = false; }, { once: true });
    await video.play();
    if (video.readyState >= 2) shutter.disabled = false;
  } catch {
    if (flow === current && openPanel === 'capture') {
      stopCamera();
      showCapture('Camera access is unavailable. Choose a photo from your device.');
    }
  }
}

async function useImage(imagePromise, isDemo = false) {
  if (openPanel !== 'capture' || !flow) return;
  const current = flow;
  showProcessing('Preparing your photo…');
  try {
    current.photo = await preparePhoto(await imagePromise);
    if (flow !== current || !modal.open) return;
    current.demo = isDemo;
    clearDialogPhoto();
    dialogPhotoUrl = URL.createObjectURL(current.photo);
    stopCamera();
    await analyze(current);
  } catch {
    if (flow === current && modal.open) {
      stopCamera();
      showCapture('This image could not be opened. Try a JPEG, PNG or WebP photo.');
    }
  } finally {
    if (flow === current) stopCamera();
  }
}

function makeEntry(current, state, result) {
  return {
    id: (current.demo ? 'demo-' : '') + (current.studyId ? 'study-' + current.studyId : current.date),
    studyId: current.studyId,
    date: current.date,
    category: current.category,
    speciesId: state === 'complete' ? result?.speciesId : undefined,
    speciesName: state === 'complete' ? result?.speciesName : undefined,
    scientificName: state === 'complete' ? result?.scientificName : undefined,
    identificationReason: result?.method === 'gemini' ? result.reason : undefined,
    onlineError: current.onlineError,
    method: result?.method,
    best: result?.best,
    photo: current.photo,
    demo: current.demo,
    savedAt: Date.now(),
    state,
  };
}

async function persist(entry, previous, announce = true) {
  const saved = await putEntry(entry, previous);
  if (saved) unmarkEntryDeleted(entry.id);
  if (saved) queueCloudSync();
  if (announce) {
    await refreshEntries();
    channel?.postMessage('update');
  }
  return saved;
}

function showReview(state, result = {}, saved) {
  const quest = challenges[flow.category];
  const identified = challenges[result.best || saved?.best];
  let title;
  let copy;
  let actions;
  if (state === 'review') {
    title = 'Take a closer look.';
    copy = 'The photo check was uncertain. If your photo clearly shows ' + quest.target + ', you can confirm the category yourself.';
    actions = button('Confirm and save', 'confirm', 'check') + button('Try another photo', 'retake', 'camera', 'secondary');
  } else if (state === 'different') {
    title = 'Try a different photo.';
    copy = identified ? 'This looks more like ' + identified.target + '. Your quest is to find ' + quest.target + '.' :
      'This photo looks like it shows something other than ' + quest.target + '. Try framing your discovery more closely.';
    actions = button('Try another photo', 'retake', 'camera');
  } else {
    title = saved ? 'Photo saved for later.' : 'Photo check unavailable.';
    copy = saved ? 'Your photo is in the journal. You can retry identification when the recognition model is available.' :
      'The photo check is temporarily unavailable. Retry the local check or save the photo to review later.';
    actions = button('Retry photo check', 'retry', 'refresh-cw') +
      (saved ? button('Open journal', 'open-journal', 'book-open', 'secondary') : button('Save for later', 'save-pending', 'clock', 'secondary'));
  }
  const extra = saved && saved.photo === flow.photo && saved.state !== 'complete' ? '<div class="dialog-subaction">' +
    button('Discard photo', 'discard', null, 'tertiary') + '</div>' : '';
  const errorNotes = [
    flow.onlineError ? 'Gemini was unavailable: ' + flow.onlineError + ' The offline result is shown.' : '',
    flow.localError ? 'Offline photo recognition failed: ' + flow.localError : '',
  ].filter(Boolean);
  const errorMarkup = errorNotes.map((note) =>
    '<div class="notice error">' + escapeMarkup(note) + '</div>').join('');
  showDialog(dialogFrame('Photo challenge', title, `<p>${copy}</p>${errorMarkup}<div class="actions">${actions}</div>${extra}`, dialogPhotoUrl), state);
}

function storageError() {
  dialog.querySelector('.save-error')?.remove();
  dialog.querySelector('.dialog-inner').insertAdjacentHTML('beforeend',
    '<p class="notice error save-error" role="alert">The journal could not save your photo. Check your browser’s storage and try again.</p>');
}

async function finish(current, state, result) {
  try {
    const saved = await persist(makeEntry(current, state, result), current.previous?.savedAt);
    if (flow !== current || !modal.open) return;
    if (!saved) {
      resetFlow(current.date, current.category, undefined, current.studyId);
      return;
    }
    current.previous = saved;
    if (saved.state === 'complete') {
      document.querySelector('#announcer').textContent = 'Discovery saved.';
      showDiscovery(saved, true);
    } else {
      showReview(saved.state, result, saved);
    }
  } catch {
    if (flow === current && modal.open) {
      showReview(state === 'complete' ? 'review' : state, result, current.previous);
      storageError();
    }
  }
}

async function analyze(current) {
  if (!current?.photo) return;
  showProcessing();
  let localResult;
  let localError;
  try {
    localResult = await classifyPhoto(current.photo, current.category);
  } catch (error) {
    localError = error;
  }
  if (flow !== current || !modal.open) return;

  let result = localResult;
  if (current.useGemini && !current.demo) {
    try {
      const onlineResult = await apiJSON('/api/identify', {
        method: 'POST',
        body: JSON.stringify({
          category: current.category,
          mimeType: current.photo.type || 'image/jpeg',
          photoBase64: await photoToBase64(current.photo),
        }),
      });
      if (flow !== current || !modal.open) return;
      if (onlineResult.verdict !== 'uncertain') result = { ...onlineResult, method: 'gemini' };
    } catch (error) {
      current.onlineError = error.message;
    }
  }
  if (!result) {
    current.localError = localError?.message;
    if (current.demo || current.previous) showReview('pending', {}, current.previous);
    else await finish(current, 'pending');
    return;
  }
  if (flow !== current || !modal.open) return;
  if (result.verdict === 'match') await finish(current, 'complete', { ...result, method: result.method || 'model' });
  else {
    const state = result.verdict === 'different' ? 'different' : 'review';
    result.method = result.method || 'model';
    if (current.previous?.photo === current.photo && current.previous.state === 'pending') await finish(current, state, result);
    else showReview(state, result, current.previous);
  }
}

function openEntry(entry) {
  if (entry.state === 'complete' || entry.state === 'example') {
    showDiscovery(entry);
    return;
  }
  stopCamera();
  clearDialogPhoto();
  flow = { date: entry.date, category: entry.category, studyId: entry.studyId, previous: entry, photo: entry.photo, demo: entry.demo };
  dialogPhotoUrl = URL.createObjectURL(entry.photo);
  showReview(entry.state, {}, entry);
}

async function discard() {
  const current = flow;
  if (!current?.previous) return;
  try {
    await removeEntry(current.previous.id, current.previous.savedAt);
    markEntryDeleted(current.previous.id);
    queueCloudSync();
    await refreshEntries();
    channel?.postMessage('update');
    if (flow === current && modal.open) modal.close();
  } catch {
    if (flow === current && modal.open) storageError();
  }
}

async function retryPending() {
  if (retrying) return;
  const pending = entries.filter((entry) => entry.state === 'pending' && entry.id !== flow?.previous?.id);
  if (!pending.length) return;
  retrying = true;
  try {
    for (const entry of pending) {
      const result = await classifyPhoto(entry.photo, entry.category);
      const state = result.verdict === 'match' ? 'complete' : result.verdict === 'different' ? 'different' : 'review';
      await persist(makeEntry({ ...entry }, state, { ...result, method: 'model' }), entry.savedAt, false);
    }
  } catch {
    // A pending photo remains available for the next successful identification attempt.
  } finally {
    retrying = false;
    await refreshEntries();
    channel?.postMessage('update');
    }
}

function tickStudy() {
  const next = advanceStudy(study, Date.now());
  if (next !== study && saveStudy(next)) {
    render();
    document.querySelector('#announcer').textContent = 'Study session complete. Your outdoor photo break is ready.';
  }
  if (view !== 'study' || !study.current || study.current.phase === 'break') return;
  const remaining = remainingStudy(study.current, Date.now());
  const timer = document.querySelector('#timer-count');
  if (timer) {
    timer.textContent = clockText(remaining);
    document.querySelector('#timer-dial').style.setProperty('--progress', (1 - remaining / study.current.duration) * 100 + '%');
  }
}

function updateDraft() {
  studyError = '';
  const error = document.querySelector('#study-error');
  if (error) error.textContent = '';
  if (study.current) return;
  for (const preset of document.querySelectorAll('[data-preset]')) {
    preset.setAttribute('aria-pressed', String(Number(draftMinutes) === Number(preset.dataset.preset)));
  }
  const timer = document.querySelector('#timer-count');
  if (timer) timer.textContent = clockText((parseMinutes(draftMinutes) ?? study.minutes) * 60000);
}

function startStudy() {
  const minutes = parseMinutes(draftMinutes);
  if (minutes === null) {
    studyError = 'Enter a duration from 1 to 300 minutes.';
    document.querySelector('#study-error').textContent = studyError;
    document.querySelector('#study-minutes').focus();
    return;
  }
  const id = crypto.randomUUID();
  saveStudy(beginStudy(study, minutes, draftSubject, Date.now(), id, nextCategory()));
  render();
}

function openBreakPhoto() {
  const current = study.current;
  if (current?.phase !== 'break') return;
  stopSprigAudio();
  const entry = entries.find((item) => item.id === 'study-' + current.id);
  if (entry) openEntry(entry);
  else resetFlow(dateKey(new Date(current.finishedAt)), current.category, undefined, current.id);
}

document.addEventListener('input', (event) => {
  if (event.target.id === 'study-minutes') {
    draftMinutes = event.target.value;
    updateDraft();
  }
  if (event.target.id === 'study-subject') draftSubject = event.target.value;
});

document.addEventListener('submit', (event) => {
  if (event.target.id !== 'study-settings') return;
  event.preventDefault();
  startStudy();
});

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('button');
  if (!trigger || trigger.disabled) return;
  if (trigger.dataset.preset) {
    draftMinutes = trigger.dataset.preset;
    document.querySelector('#study-minutes').value = draftMinutes;
    updateDraft();
  }
  if (trigger.dataset.filter) {
    filter = trigger.dataset.filter;
    render();
    main.querySelector('[data-filter="' + filter + '"]')?.focus();
  }
  if (trigger.dataset.entry) {
    const entry = [...entries, ...samples].find((item) => item.id === trigger.dataset.entry);
    if (entry) openEntry(entry);
  }
  if (trigger.dataset.guide) showGuide(trigger.dataset.guide);

  switch (trigger.dataset.action) {
    case 'pause-study':
      saveStudy(pauseStudy(study, Date.now()));
      render();
      break;
    case 'resume-study':
      saveStudy(resumeStudy(study, Date.now()));
      render();
      break;
    case 'end-study':
      if (window.confirm('End this session? Only finished sessions are kept in your study history.')) {
        saveStudy(endStudy(study, Date.now()));
        render();
      }
      break;
    case 'break-photo':
      openBreakPhoto();
      break;
    case 'speak-quest':
      speakQuest();
      break;
    case 'new-quest':
      saveStudy(changeBreakTarget(study, nextCategory(study.current?.category)));
      render();
      break;
    case 'skip-break':
      if (study.current) saveStudy(completeBreak(study, study.current.id, 'skipped'));
      render();
      break;
    case 'close':
      modal.close();
      break;
    case 'camera':
      openCamera();
      break;
    case 'capture':
      useImage(Promise.resolve(dialog.querySelector('video')));
      break;
    case 'upload':
      photoInput.click();
      break;
    case 'sample': {
      const path = cover(challenges[flow.category].image);
      useImage(fetch(path).then((response) => response.blob()).then(readPhoto), true);
      break;
    }
    case 'confirm':
      showProcessing('Saving your discovery…');
      finish(flow, 'complete', { method: 'confirmed' });
      break;
    case 'retake':
      resetFlow(flow.date, flow.category, flow.previous, flow.studyId);
      break;
    case 'retry':
      analyze(flow);
      break;
    case 'save-pending':
      showProcessing('Saving your photo…');
      finish(flow, 'pending');
      break;
    case 'toggle-gemini':
      flow.useGemini = !flow.useGemini;
      showCapture();
      break;
    case 'sign-in':
      signIn().catch((error) => {
        cloudStatus = 'Sign-in failed: ' + error.message;
        renderAccount();
      });
      break;
    case 'sign-out':
      signOut().catch((error) => {
        cloudStatus = 'Sign-out failed: ' + error.message;
        renderAccount();
      });
      break;
    case 'discard':
      discard();
      break;
    case 'open-journal':
      modal.close();
      location.hash = 'journal';
      break;
  }
});

for (const input of [photoInput, cameraInput]) {
  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (file) useImage(readPhoto(file));
  });
}

modal.addEventListener('close', () => {
  stopCamera();
  clearDialogPhoto();
  flow = undefined;
  openPanel = undefined;
  dialog.replaceChildren();
  if (focusedFrom?.isConnected) focusedFrom.focus({ preventScroll: true });
  else main.focus({ preventScroll: true });
});

modal.addEventListener('click', (event) => {
  if (event.target === modal) modal.close();
});
window.addEventListener('hashchange', () => changeView(true));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    updateToday();
    tickStudy();
  }
});
window.addEventListener('focus', tickStudy);
function openBreakReminder() {
  tickStudy();
  if (study.current?.phase !== 'break') return;
  if (modal.open) modal.close();
  location.hash = 'study';
}
device?.onOpenBreak?.(openBreakReminder);
window.addEventListener('touch-grass-open-break', openBreakReminder);
channel?.addEventListener('message', refreshEntries);
window.addEventListener('touch-grass-account-change', async () => {
  account = accountInfo();
  renderAccount();
  if (!account.user) return;
  try {
    await syncFromCloud();
  } catch (error) {
    cloudStatus = 'Sync failed: ' + error.message;
    renderAccount();
  }
});
setInterval(tickStudy, 250);
setInterval(updateToday, 30000);

tickStudy();
changeView();
scheduleReminder(study.current);
refreshEntries().then(retryPending);
initializeAccount().then(() => {
  account = accountInfo();
  renderAccount();
}).catch((error) => {
  account = accountInfo();
  cloudStatus = 'Online setup failed: ' + error.message;
  renderAccount();
});
