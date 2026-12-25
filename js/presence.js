// The status comes from our own service (the sibling "presence" project).
// It also works out what to show for each activity (act.media): it knows every
// PreMiD site, corrects song times and picks the images.
const DISCORD_USER_ID = '713803539117244496';
const PRESENCE_URL = `https://notfound404.dev/api/presence/v1/users/${DISCORD_USER_ID}`;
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

const ACTIVITY_VERBS = { game: 'Playing', stream: 'Streaming', music: 'Listening to', video: 'Watching', competing: 'Competing in' };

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

function activityHtml({ media }) {
  const { kind, service, title, subtitle, context, start, end } = media;
  const isMusic = kind === 'music';
  const paused = media.state === 'paused';
  const live = media.state === 'live';
  const [imgSrc, ...imgFallback] = media.images;
  const link = /^https:\/\//.test(media.url || '') ? media.url : null;
  const tag = link ? 'a' : 'div';
  const linkAttrs = link
    ? ` href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`Open in ${service}${context ? `: ${context}` : ''}`)}"`
    : '';

  const label = isMusic
    ? `
    <div class="mb-1 flex items-center gap-1.5 text-xs text-gray-400 md:text-sm">
      ${paused ? PAUSE_ICON : EQ_ICON}
      <span class="truncate">${paused ? 'Paused' : 'Listening'} · ${escapeHtml(service)}</span>
    </div>`
    : `<div class="mb-1 truncate text-xs text-gray-400 md:text-sm">${paused ? 'Paused ·' : live ? 'Live ·' : ACTIVITY_VERBS[kind] || 'On'} ${escapeHtml(service)}</div>`;

  // Music and videos with a known length get a progress bar; anything else with
  // a start time shows how long it has been going. tickProgress() fills them in.
  const lengthKnown = end != null;
  const hasBar = start && (isMusic || (kind === 'video' && lengthKnown)) && (!lengthKnown || end > start);
  const progress = hasBar
    ? `
    <div class="mt-2 flex items-center gap-2 text-xs tabular-nums text-gray-400 md:text-sm" data-start="${start}" ${lengthKnown ? `data-end="${end}"` : ''}>
      <span data-elapsed class="min-w-[4ch] text-right"></span>
      <div class="h-1 grow overflow-hidden rounded-full bg-white/15">
        <div data-bar class="h-full w-full origin-left rounded-full bg-white" style="transform:scaleX(0)"></div>
      </div>
      <span class="min-w-[4ch]">${lengthKnown ? formatClock(end - start) : '–:––'}</span>
    </div>`
    : start && !isMusic
      ? `<div class="truncate text-gray-500" data-since="${start}"></div>`
      : '';

  return `
    <${tag}${linkAttrs} class="block rounded-md p-0.5 ${link ? 'duration-300 hover:bg-white/10' : ''}">
      <div class="flex items-center gap-2.5 md:gap-3">
        ${imgSrc ? `<img src="${escapeHtml(imgSrc)}"${imgFallback.length ? ` data-fallback="${escapeHtml(imgFallback.join(' '))}"` : ''} class="size-16 shrink-0 rounded-md md:size-19 ${media.logo ? 'bg-black/30 object-contain p-4 md:p-5' : 'object-cover'}" alt="">` : ''}
        <div class="flex min-w-0 flex-col text-sm leading-tight md:text-base">
          ${label}
          ${title ? `<div class="truncate text-white">${escapeHtml(title)}</div>` : ''}
          ${subtitle ? `<div class="truncate text-gray-400">${escapeHtml(subtitle)}</div>` : ''}
          ${context ? `<div class="truncate text-gray-500">${escapeHtml(context)}</div>` : ''}
          ${progress && !hasBar ? progress : ''}
        </div>
      </div>
      ${progress && hasBar ? progress : ''}
    </${tag}>`;
}

// Moves the progress bars and elapsed times on between updates.
function tickProgress() {
  const now = Date.now();
  for (const el of activities.querySelectorAll('[data-start]')) {
    // Without data-end the length is unknown: count up, leave the bar empty.
    const start = Number(el.dataset.start);
    const length = el.dataset.end ? Number(el.dataset.end) - start : Infinity;
    const elapsed = Math.min(Math.max(now - start, 0), length);
    el.querySelector('[data-elapsed]').textContent = formatClock(elapsed);
    if (length !== Infinity) el.querySelector('[data-bar]').style.transform = `scaleX(${elapsed / length})`;
  }
  for (const el of activities.querySelectorAll('[data-since]')) {
    el.textContent = formatDuration(now - Number(el.dataset.since));
  }
}

function renderPresenceContent(data) {
  const status = STATUS_LABELS[data.discord_status] ? data.discord_status : 'offline';
  const activitiesHtml = (data.activities || [])
    .filter(act => act.media) // all but the custom status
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

// Our service has no current status: say so rather than leave an old one up.
function renderUnavailable() {
  renderPresenceContent({ discord_status: 'offline' });
  presencePlatform.textContent = 'Status unavailable';
}


// Live updates come over our service's event stream. If it can't connect, sends
// nothing within STREAM_FIRST_DATA_MS or goes quiet later, poll instead and try
// the stream again every STREAM_RETRY_MS; polling stops once it is back.
const POLL_MS = 5000;
const STREAM_FIRST_DATA_MS = 3000;
const STREAM_QUIET_MS = 50000; // the service pings every 20 s
const STREAM_RETRY_MS = 30000;

let presenceActive = false;
let stream = null;
let quietTimer = null;
let retryTimer = null;
let presenceInterval = null;
let firstPoll = null;
let progressInterval = null;

async function fetchPresence() {
  let data = null;
  try {
    const res = await fetch(PRESENCE_URL, { signal: AbortSignal.timeout(4000) });
    if (res.ok) data = (await res.json()).data;
  } catch { /* unreachable: shown as unavailable */ }
  // The stream may have come back, or the panel closed, in the meantime.
  if (!presenceInterval) return;
  if (data) renderPresenceContent(data);
  else renderUnavailable();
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

function closeStream() {
  clearTimeout(quietTimer);
  stream?.close();
  stream = null;
}

function scheduleStreamRetry() {
  if (retryTimer || !presenceActive) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (presenceActive && !stream) connectStream();
  }, STREAM_RETRY_MS);
}

// Resolves true once the stream delivers a presence, false if it fails first.
function connectStream() {
  return new Promise(resolve => {
    const es = new EventSource(`${PRESENCE_URL}/stream`);
    stream = es;
    // The one place that falls back. EventSource would reconnect by itself,
    // but not after an HTTP error, so retries are ours.
    const fail = () => {
      if (stream !== es) return;
      closeStream();
      resolve(false);
      if (presenceActive) {
        startPolling();
        scheduleStreamRetry();
      }
    };
    const expectWithin = ms => {
      clearTimeout(quietTimer);
      quietTimer = setTimeout(fail, ms);
    };
    expectWithin(STREAM_FIRST_DATA_MS);
    es.addEventListener('error', fail);
    es.addEventListener('ping', () => { if (stream === es) expectWithin(STREAM_QUIET_MS); });
    es.addEventListener('presence', e => {
      if (stream !== es) return;
      expectWithin(STREAM_QUIET_MS);
      stopPolling();
      renderPresenceContent(JSON.parse(e.data));
      resolve(true);
    });
  });
}

async function startPresence() {
  presenceActive = true;
  if (!progressInterval) progressInterval = setInterval(tickProgress, 1000);
  if (stream || retryTimer) return;
  if (!await connectStream() && presenceActive) await startPolling();
}

function stopPresence() {
  presenceActive = false;
  stopPolling();
  clearTimeout(retryTimer);
  clearInterval(progressInterval);
  retryTimer = progressInterval = null;
  closeStream();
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
  // screens it is removed so it doesn't hold a connection in the background.
  if (window.matchMedia('(pointer: coarse)').matches) {
    document.getElementById('presence-widget').remove();
    return;
  }

  if (localStorage.getItem(PRESENCE_KEY) === '0') closePanel()
  // Keep the loading screen up until the first status is in.
  else document.dispatchEvent(new CustomEvent('page:wait', { detail: openPanel() }));
});
