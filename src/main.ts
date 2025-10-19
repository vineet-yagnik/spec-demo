import './style.css';

const form = document.getElementById('search-form') as HTMLFormElement;
const qEl = document.getElementById('q') as HTMLInputElement;
const langEl = document.getElementById('lang') as HTMLSelectElement; // added
const tokenEl = document.getElementById('token') as HTMLInputElement;
const resultsEl = document.getElementById('results') as HTMLElement;
const statusEl = document.getElementById('status') as HTMLElement;
const loader = document.getElementById('loader') as HTMLElement;
const moreBtn = document.getElementById('more-btn') as HTMLButtonElement;
const errorEl = document.getElementById('error') as HTMLElement;
const clearBtn = document.getElementById('clear-btn') as HTMLButtonElement;

const perPage = 20;
let page = 1;
let lastQuery = '';
let abortController: AbortController | null = null;
let debounceTimer: number | null = null;

function setLoading(on: boolean) {
  loader.style.display = on ? 'block' : 'none';
  Array.from(form.querySelectorAll('button')).forEach((b) => (b as HTMLButtonElement).disabled = on);
}

function sanitize(text: unknown) { return text == null ? '' : String(text); }

function render(items: any[], append = false) {
  if (!append) resultsEl.innerHTML = '';
  items.forEach((repo) => {
    const card = document.createElement('article');
    card.className = 'card';

    const title = document.createElement('a');
    title.className = 'repo-title';
    title.href = repo.html_url;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
    title.textContent = `${repo.full_name}`;
    title.setAttribute('aria-label', `${repo.full_name} (opens in a new tab)`);

    const desc = document.createElement('p');
    desc.className = 'repo-desc';
    desc.textContent = sanitize(repo.description) || '';

    const metaRow = document.createElement('div');
    metaRow.className = 'meta-row';

    const stars = document.createElement('span');
    stars.textContent = '★ ' + repo.stargazers_count;

    const lang = document.createElement('span');
    if (repo.language) {
      lang.className = 'pill';
      lang.textContent = repo.language;
    }

    const updated = document.createElement('span');
    try {
      updated.textContent = 'Updated ' + new Date(repo.updated_at).toLocaleDateString();
    } catch {
      updated.textContent = '';
    }

    metaRow.appendChild(stars);
    if (repo.language) metaRow.appendChild(lang);
    metaRow.appendChild(updated);

    card.appendChild(title);
    if (desc.textContent) card.appendChild(desc);
    card.appendChild(metaRow);
    resultsEl.appendChild(card);
  });
}

function showError(msg: string) {
  errorEl.textContent = msg || '';
}

// Build the full GitHub search query including optional language qualifier
function buildQuery(): string {
  const q = qEl.value.trim();
  const lang = (langEl?.value || 'all');
  const langPart = (lang && lang !== 'all') ? `language:${lang}` : '';
  // If both q and langPart exist, join with a space; if only langPart, return that.
  return [q, langPart].filter(Boolean).join(' ').trim();
}

async function doSearch(query: string, append = false) {
  if (!query) return; // allow language-only queries because buildQuery returns non-empty if lang selected
  if (abortController) abortController.abort();
  abortController = new AbortController();
  const token = tokenEl.value.trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'github-repo-search-spec-demo',
  };
  if (token) headers['Authorization'] = 'Bearer ' + token;

  setLoading(true);
  showError('');
  statusEl.textContent = `Searching "${query}"…`;
  try {
    const url = new URL('https://api.github.com/search/repositories');
    url.searchParams.set('q', query);
    url.searchParams.set('per_page', String(perPage));
    url.searchParams.set('page', String(page));
    const res = await fetch(url.toString(), { headers, signal: abortController.signal });
    if (res.status === 401) throw new Error('Unauthorized: invalid token');
    if (res.status === 403) {
      const reset = res.headers.get('x-ratelimit-reset');
      const now = Math.floor(Date.now() / 1000);
      const wait = reset ? Math.max(0, Number(reset) - now) : null;
      throw new Error('Rate limit exceeded' + (wait ? ` — try again in ${Math.ceil(wait / 60)} min` : ''));
    }
    if (!res.ok) throw new Error('Request failed: ' + res.status);
    const data = await res.json();
    if (!append) resultsEl.innerHTML = '';
    render(data.items || [], append);
    const total = Number(data.total_count || 0);
    statusEl.textContent = `${Math.min(page * perPage, total)} of ${total} results`;
    moreBtn.style.display = (page * perPage) < total ? 'inline-block' : 'none';
  } catch (err: any) {
    if (err?.name !== 'AbortError') showError(err?.message ?? 'Something went wrong');
  } finally {
    setLoading(false);
  }
}

// debounce & form handling
function scheduleSearch() {
  const query = buildQuery();
  if (query === lastQuery) return;
  lastQuery = query;
  page = 1;
  if (debounceTimer) window.clearTimeout(debounceTimer);
  debounceTimer = window.setTimeout(() => { doSearch(query, false); }, 450);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (debounceTimer) window.clearTimeout(debounceTimer);
  lastQuery = buildQuery();
  page = 1;
  doSearch(lastQuery, false);
});

qEl.addEventListener('input', scheduleSearch);
qEl.addEventListener('keydown', (e) => {
  if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); form.requestSubmit(); }
});

// trigger search when language changes (debounced)
langEl?.addEventListener('change', scheduleSearch);

moreBtn.addEventListener('click', () => {
  page += 1;
  doSearch(lastQuery, true);
});

clearBtn.addEventListener('click', () => {
  qEl.value = '';
  tokenEl.value = '';
  if (langEl) langEl.value = 'all'; // reset language selector
  resultsEl.innerHTML = '';
  statusEl.textContent = '';
  showError('');
  moreBtn.style.display = 'none';
  lastQuery = '';
});

// focus first result after results render
const observer = new MutationObserver(() => {
  const first = resultsEl.querySelector('a') as HTMLAnchorElement | null;
  if (first) first.focus();
});
observer.observe(resultsEl, { childList: true });

// set initial focus
window.addEventListener('load', () => qEl.focus());