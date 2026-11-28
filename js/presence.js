const LANYARD_USER_ID = '713803539117244496';
const LANYARD_URL = `https://api.lanyard.rest/v1/users/${LANYARD_USER_ID}`;
const LANYARD_SOCKET = 'wss://api.lanyard.rest/socket';
const PRESENCE_KEY = 'presence';

const STATUS_DOT_COLORS = {
  online: '#00c950',
  idle: '#f0b100',
  dnd: '#fb2c36db',
  offline: '#6a7282de',
};

const STATUS_LABELS = {
  online: 'Online',
  idle: 'Away',
  dnd: 'Busy',
  offline: 'Offline',
};

let prevActivitiesHtml;

// Activity image keys come in three shapes: "mp:external/<hash>/https/<host>/<path>"
// (proxied external images), "spotify:<id>" (Spotify album art) and a bare
// numeric id (an image uploaded to the Discord application). Returns the URLs
// to try in order: an external image goes through Discord's media proxy first
// (it caches the image, while hosts like pd.premid.app serve short-lived
// uploads), then straight to its host.
function assetUrls(asset, applicationId) {
  if (!asset) return [];
  if (asset.startsWith('spotify:')) return ['https://i.scdn.co/image/' + asset.slice(8)];
  if (asset.startsWith('mp:external/')) {
    const at = asset.indexOf('/https/');
    const urls = ['https://media.discordapp.net/' + asset.slice(3)];
    if (at >= 0) urls.push('https://' + asset.substring(at + 7));
    return urls;
  }
  const at = asset.indexOf('https/');
  if (at >= 0) return ['https://' + asset.substring(at + 6)];
  if (/^\d+$/.test(asset) && applicationId) return [`https://cdn.discordapp.com/app-assets/${applicationId}/${asset}.png`];
  return [];
}

// An activity image that fails to load moves on to its next URL (data-fallback,
// space separated); when none is left it is removed instead of showing a
// broken-image frame. Error events don't bubble, so listen in the capture phase.
function onActivityImageError(e) {
  const img = e.target;
  if (!(img instanceof HTMLImageElement)) return;
  const [next, ...rest] = (img.dataset.fallback || '').split(' ').filter(Boolean);
  if (next) {
    img.dataset.fallback = rest.join(' ');
    img.src = next;
  } else {
    img.remove();
  }
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const ACTIVITY_VERBS = { 0: 'Playing', 1: 'Streaming', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' };

// m:ss, or h:mm:ss for long tracks.
function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// "for 5m", "for 1h 12m"
function formatDuration(ms) {
  const mins = Math.max(0, Math.floor(ms / 60000));
  if (mins < 1) return 'just started';
  const h = Math.floor(mins / 60), m = mins % 60;
  return 'for ' + (h ? `${h}h ${m}m` : `${m}m`);
}

const EQ_ICON = `<span class="flex h-3 items-end gap-[2px]" aria-hidden="true">${
  [0, 0.3, 0.15].map(d => `<span class="h-full w-[3px] origin-bottom animate-eq rounded-sm bg-white motion-reduce:animate-none" style="animation-delay:-${d}s"></span>`).join('')
}</span>`;
const PAUSE_ICON = `<span class="flex h-3 gap-[3px]" aria-hidden="true"><span class="h-full w-[3px] rounded-sm bg-gray-400"></span><span class="h-full w-[3px] rounded-sm bg-gray-400"></span></span>`;

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function stripArtist(details, artist) {
  if (!artist || details === artist) return details;
  const a = escapeRegExp(artist), sep = '\\s*(?:[-–—|·:]|\\bby\\b)\\s*';
  return details.replace(new RegExp(`^${a}${sep}|${sep}${a}$`, 'i'), '').trim() || details;
}

function activityHtml(act) {
  const isMusic = act.type === 2;
  const paused = isMusic && /paus/i.test(act.assets?.small_text || '');
  const [start, end] = isMusic ? trackTimes(act) : [act.timestamps?.start, act.timestamps?.end];
  const [imgSrc, ...imgFallback] = [
    ...assetUrls(act.assets?.large_image, act.application_id),
    ...assetUrls(act.assets?.small_image, act.application_id),
  ];
  // Some services send "Title - Artist" as details: drop the artist only when
  // it stands on its own at either end, never from inside a word ("Muscle Museum").
  const title = stripArtist((act.details || '').trim(), (act.state || '').trim());
  // Spotify lists several artists as "A; B". PreMiD sends "Unknown Artist"
  // when it can't read one: show nothing instead.
  const rawArtist = act.name === 'Spotify' ? (act.state || '').split(';').map(a => a.trim()).join(', ') : act.state;
  const artist = /^unknown( artist)?$/i.test((rawArtist || '').trim()) ? '' : rawArtist;
  // Music services put the album in the cover's hover text. Skip it when it
  // only repeats the title, the artist or the service name (singles, logos).
  const largeText = (act.assets?.large_text || '').trim();
  const album = isMusic && largeText && ![title, artist, act.name].some(t => (t || '').trim().toLowerCase() === largeText.toLowerCase())
    ? largeText : '';
  // PreMiD falls back to the service's own logo when there is no cover art.
  const isLogo = /\/PreMiD\/websites\//.test(act.assets?.large_image || '');
  const link = act.details_url && /^https:\/\//.test(act.details_url) ? act.details_url
    : act.name === 'Spotify' && act.sync_id ? `https://open.spotify.com/track/${encodeURIComponent(act.sync_id)}`
    : act.name === 'YouTube Music' && title
      ? `https://music.youtube.com/search?q=${encodeURIComponent(`${title} ${act.state || ''}`.trim())}`
      : null;
  const tag = link ? 'a' : 'div';
  const linkAttrs = link
    ? ` href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(act.assets?.large_text ? `Open in ${act.name}: ${act.assets.large_text}` : `Open in ${act.name}`)}"`
    : '';

  const label = isMusic
    ? `
    <div class="mb-1 flex items-center gap-1.5 text-xs text-gray-400 md:text-sm">
      ${paused ? PAUSE_ICON : EQ_ICON}
      <span class="truncate">${paused ? 'Paused' : 'Listening'} · ${escapeHtml(act.name)}</span>
    </div>`
    : `<div class="mb-1 truncate text-xs text-gray-400 md:text-sm">${ACTIVITY_VERBS[act.type] || 'Playing'} ${escapeHtml(act.name)}</div>`;

  // Music with a known length gets a progress bar; anything else with a start
  // time shows how long it has been going. Both are filled in by tickProgress().
  const lengthKnown = end != null;
  const progress = isMusic && start && (!lengthKnown || end > start)
    ? `
    <div class="mt-2 flex items-center gap-2 text-xs tabular-nums text-gray-400 md:text-sm" data-start="${start}" ${lengthKnown ? `data-end="${end}"` : ''} ${paused ? 'data-paused' : ''}>
      <span data-elapsed class="min-w-[4ch] text-right"></span>
      <div class="h-1 grow overflow-hidden rounded-full bg-white/15">
        <div data-bar class="h-full w-full origin-left rounded-full ${paused ? 'bg-gray-400' : 'bg-white'}" style="transform:scaleX(0)"></div>
      </div>
      <span class="min-w-[4ch]">${lengthKnown ? formatClock(end - start) : '–:––'}</span>
    </div>`
    : start && !isMusic
      ? `<div class="truncate text-gray-500" data-since="${start}"></div>`
      : '';

  return `
    <${tag}${linkAttrs} class="block rounded-md p-0.5 ${link ? 'duration-300 hover:bg-white/10' : ''}">
      <div class="flex items-center gap-2.5 md:gap-3">
        ${imgSrc ? `<img src="${escapeHtml(imgSrc)}"${imgFallback.length ? ` data-fallback="${escapeHtml(imgFallback.join(' '))}"` : ''} class="size-16 shrink-0 rounded-md md:size-19 ${isLogo ? 'bg-black/30 object-contain p-4 md:p-5' : 'object-cover'}" alt="">` : ''}
        <div class="flex min-w-0 flex-col text-sm leading-tight md:text-base">
          ${label}
          ${title ? `<div class="truncate text-white">${escapeHtml(title)}</div>` : ''}
          ${artist ? `<div class="truncate text-gray-400">${escapeHtml(artist)}</div>` : ''}
          ${album ? `<div class="truncate text-gray-500">${escapeHtml(album)}</div>` : ''}
          ${progress && !isMusic ? progress : ''}
        </div>
      </div>
      ${progress && isMusic ? progress : ''}
    </${tag}>`;
}

// Moves the progress bars and elapsed times on between API polls. A paused
// track has no live position, so its bar stays where it was drawn.
function tickProgress() {
  const now = Date.now();
  for (const el of activities.querySelectorAll('[data-start]')) {
    if (el.hasAttribute('data-paused') && el.dataset.drawn) continue;
    // Without data-end the length is unknown: count up, leave the bar empty.
    const start = Number(el.dataset.start);
    const length = el.dataset.end ? Number(el.dataset.end) - start : Infinity;
    const elapsed = Math.min(Math.max(now - start, 0), length);
    el.querySelector('[data-elapsed]').textContent = formatClock(elapsed);
    if (length !== Infinity) el.querySelector('[data-bar]').style.transform = `scaleX(${elapsed / length})`;
    el.dataset.drawn = '1';
  }
  for (const el of activities.querySelectorAll('[data-since]')) {
    el.textContent = formatDuration(now - Number(el.dataset.since));
  }
}

// When a song changes, PreMiD (through Lanyard) can keep the previous song's
// start time: the new song then shows up part-way through, and its end time
// is unreliable too. A new song whose start equals the previous song's start
// counts from when we saw the change. Its length comes from an earlier fresh
// update for the same song if there was one; otherwise it's shown as unknown
// until Lanyard sends a real start. Any other start, such as a seek or a
// corrected update, is used as sent.
const STALE_START_SLACK_MS = 3000;
const FRESH_START_MS = 10000; // an update this close to the song's start has a trustworthy length
// A new song is only suspected of carrying the previous song's start once that
// start is this old. PreMiD updates can arrive 10 s or more after a song
// starts, so after a quick skip two songs legitimately share a start that is
// already several seconds old.
const STALE_MIN_AGE_MS = 30000;
let lastTrack = null;  // { key, start } of the song in the previous update
let staleTrack = null; // { key, start, seenAt } of a new song with a stale start
const knownLengths = new Map(); // track key -> length (ms) from a fresh update

const trackKey = act => `${act.name}|${act.details || ''}|${act.state || ''}`;
const isStale = (act, key) => staleTrack && key === staleTrack.key
  && Math.abs(act.timestamps.start - staleTrack.start) <= STALE_START_SLACK_MS;

function noteTracks(activities) {
  const music = activities.find(act => act.type === 2);
  if (!music) {
    lastTrack = staleTrack = null;
    return;
  }
  const key = trackKey(music), start = music.timestamps?.start, end = music.timestamps?.end;
  // A quick skip can give two songs nearly the same start too, but then the
  // start is recent, and the elapsed time it gives is right.
  if (lastTrack && key !== lastTrack.key && start && lastTrack.start
      && Math.abs(start - lastTrack.start) <= STALE_START_SLACK_MS
      && Date.now() - start > STALE_MIN_AGE_MS) {
    staleTrack = { key, start, seenAt: Date.now() };
  } else if (staleTrack && key !== staleTrack.key) {
    staleTrack = null;
  }
  if (start && end > start && !isStale(music, key)) {
    const sinceStart = Date.now() - start;
    if (sinceStart > -STALE_START_SLACK_MS && sinceStart < FRESH_START_MS) knownLengths.set(key, end - start);
  }
  lastTrack = { key, start };
}

// [start, end] for a music activity; end is null when the length is unknown.
function trackTimes(act) {
  const start = act.timestamps?.start, end = act.timestamps?.end;
  const key = trackKey(act);
  if (!start || !end || !isStale(act, key)) return [start, end];
  const length = knownLengths.get(key);
  return [staleTrack.seenAt, length ? staleTrack.seenAt + length : null];
}

function renderPresenceContent(data) {
  noteTracks((data.activities || []).filter(Boolean));
  const status = STATUS_LABELS[data.discord_status] ? data.discord_status : 'offline';
  const activitiesHtml = (data.activities || [])
    .filter(act => act && act.type !== 4)
    .map(activityHtml)
    .join('');

  presenceDot.style.backgroundColor = STATUS_DOT_COLORS[status];
  presencePlatform.textContent = `${STATUS_LABELS[status]} on Discord`;
  if (prevActivitiesHtml != activitiesHtml) {
    activities.innerHTML = activitiesHtml;
    tickProgress();
  }

  prevActivitiesHtml = activitiesHtml
}


// Live updates: Lanyard's WebSocket first. If it can't connect, sends nothing
// within SOCKET_FIRST_DATA_MS, or drops later, poll the REST API instead and
// try the socket again every SOCKET_RETRY_MS; polling stops once it is back.
const POLL_MS = 2000;
const SOCKET_FIRST_DATA_MS = 3000;
const SOCKET_RETRY_MS = 30000;

let presenceActive = false;
let socket = null;
let heartbeatInterval = null;
let retryTimer = null;
let presenceInterval = null;
let firstPoll = null;
let progressInterval = null;

async function fetchPresence() {
  try {
    const res = await fetch(LANYARD_URL);
    const json = await res.json();
    if (json?.data) renderPresenceContent(json.data);
  } catch (e) {
    console.error('Presence fetch failed:', e);
  }
}

// Returns the first fetch, so callers can wait for data; calling it again
// while polling is a no-op.
function startPolling() {
  if (!presenceInterval) {
    presenceInterval = setInterval(fetchPresence, POLL_MS);
    firstPoll = fetchPresence();
  }
  return firstPoll;
}

function stopPolling() {
  clearInterval(presenceInterval);
  presenceInterval = null;
}

function scheduleSocketRetry() {
  if (retryTimer || !presenceActive) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (presenceActive && !socket) connectSocket();
  }, SOCKET_RETRY_MS);
}

// Resolves true once the socket delivers a presence, false if it fails first.
function connectSocket() {
  return new Promise(resolve => {
    let ws;
    try {
      ws = new WebSocket(LANYARD_SOCKET);
    } catch {
      resolve(false);
      return;
    }
    socket = ws;
    let settled = false;
    const settle = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(firstDataTimer);
      resolve(ok);
    };
    const firstDataTimer = setTimeout(() => { settle(false); ws.close(); }, SOCKET_FIRST_DATA_MS);

    ws.addEventListener('message', e => {
      if (socket !== ws) return;
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.op === 1) { // Hello: start the heartbeat, then subscribe
        clearInterval(heartbeatInterval);
        heartbeatInterval = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op: 3 }));
        }, msg.d.heartbeat_interval);
        ws.send(JSON.stringify({ op: 2, d: { subscribe_to_id: LANYARD_USER_ID } }));
      } else if (msg.op === 0 && (msg.t === 'INIT_STATE' || msg.t === 'PRESENCE_UPDATE') && msg.d) {
        renderPresenceContent(msg.d);
        stopPolling();
        settle(true);
      }
    });

    // Fires after errors too, so this is the one place that falls back.
    ws.addEventListener('close', () => {
      if (socket !== ws) return;
      socket = null;
      clearInterval(heartbeatInterval);
      settle(false);
      if (presenceActive) {
        startPolling();
        scheduleSocketRetry();
      }
    });
  });
}

async function startPresence() {
  presenceActive = true;
  if (!progressInterval) progressInterval = setInterval(tickProgress, 1000);
  if (socket) return;
  if (typeof WebSocket !== 'undefined' && await connectSocket()) return;
  if (presenceActive) await startPolling();
}

function stopPresence() {
  presenceActive = false;
  stopPolling();
  clearTimeout(retryTimer);
  clearInterval(heartbeatInterval);
  clearInterval(progressInterval);
  retryTimer = progressInterval = null;
  if (socket) {
    const ws = socket;
    socket = null;
    ws.close();
  }
}


function closePanel() {
  localStorage.setItem(PRESENCE_KEY, '0');
  stopPresence()
  presenceContent.style.display = 'none'
  openPresenceBtn.style.removeProperty('display')
}

function openPanel() {
  localStorage.setItem(PRESENCE_KEY, '1');
  const firstData = startPresence();
  openPresenceBtn.style.display = 'none'
  presenceContent.style.removeProperty('display')
  return firstData;
}

openPresenceBtn.addEventListener('click', openPanel);
closePresenceBtn.addEventListener('click', closePanel);
activities.addEventListener('error', onActivityImageError, true);

document.addEventListener('DOMContentLoaded', () => {
  // Not shown on phones and tablets: CSS hides it below md, and on touch
  // screens it is removed so it doesn't poll Lanyard in the background.
  if (window.matchMedia('(pointer: coarse)').matches) {
    document.getElementById('presence-widget').remove();
    return;
  }

  if (localStorage.getItem(PRESENCE_KEY) === '0') closePanel()
  // Keep the loading screen up until the first status is in.
  else document.dispatchEvent(new CustomEvent('page:wait', { detail: openPanel() }));
});
