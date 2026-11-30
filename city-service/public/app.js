// Console for trying the API by hand. Data is only ever inserted as text, never
// as HTML, because city names are user input.

const PAGE_SIZE = 10;
const LOG_LIMIT = 20;
const NUMBER_FIELDS = ['latitude', 'longitude', 'population'];

const $ = (selector) => document.querySelector(selector);

const keyInput = $('#api-key');
const searchInput = $('#search');
const rows = $('#rows');
const editor = $('#editor');
const form = $('#city-form');
const confirmDialog = $('#confirm');

const state = { view: 'active', offset: 0, total: 0, editing: null };
let latestLoad = 0;

/** Sends a request, records it in the activity log and returns the result. */
async function api(method, path, body) {
  const headers = {};
  const key = keyInput.value.trim();
  if (key) headers['X-API-Key'] = key;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let status = 0;
  let data = null;
  try {
    const response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    status = response.status;
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    data = { message: `Request failed: ${error.message}` };
  }

  const ok = status >= 200 && status < 300;
  record(method, path, status, body, data, ok);
  return { ok, status, data };
}

function record(method, path, status, body, data, ok) {
  const entry = element('details');
  if (!ok) entry.className = 'failed';
  entry.append(
    element('summary', `${status || 'ERR'}  ${method} ${path}`),
    element('pre', JSON.stringify({ sent: body, received: data }, null, 2)),
  );
  const log = $('#log');
  log.prepend(entry);
  while (log.children.length > LOG_LIMIT) log.lastChild.remove();
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function errorText({ status, data }) {
  const message = [data?.message ?? 'Unknown error'].flat().join('\n');
  return status ? `${status}: ${message}` : message;
}

function showMessage(text, isError = false) {
  const box = $('#message');
  box.textContent = text;
  box.classList.toggle('error', isError);
  box.hidden = !text;
}

async function load() {
  const request = ++latestLoad;
  const query = new URLSearchParams({
    limit: PAGE_SIZE,
    offset: state.offset,
  });
  const term = searchInput.value.trim();
  if (term) query.set('q', term);
  const path = state.view === 'deleted' ? '/cities/deleted' : '/cities';
  const result = await api('GET', `${path}?${query}`);
  // A slower, older response must not replace a newer one.
  if (request !== latestLoad) return;

  if (!result.ok) {
    state.total = 0;
    render([], errorText(result));
    return;
  }
  state.total = result.data.total;
  // The last row of the last page may just have been removed.
  if (result.data.items.length === 0 && state.offset > 0) {
    state.offset = Math.max(0, state.offset - PAGE_SIZE);
    return load();
  }
  render(result.data.items, 'No cities found.');
}

function render(cities, emptyText) {
  rows.replaceChildren(...cities.map(row));
  if (cities.length === 0) {
    const cell = element('td', emptyText);
    cell.colSpan = 7;
    cell.className = 'empty';
    const empty = element('tr');
    empty.append(cell);
    rows.append(empty);
  }

  const last = state.offset + cities.length;
  $('#range').textContent = cities.length
    ? `${state.offset + 1}–${last} of ${state.total.toLocaleString('en')}`
    : '';
  $('#previous').disabled = state.offset === 0;
  $('#next').disabled = last >= state.total;
}

function row(city) {
  const line = element('tr');
  const cells = [
    [city.name],
    [city.region ?? '—'],
    [city.country],
    [city.population.toLocaleString('en'), 'number'],
    [String(city.latitude), 'number'],
    [String(city.longitude), 'number'],
  ];
  for (const [text, className] of cells) {
    const cell = element('td', text);
    if (className) cell.className = className;
    line.append(cell);
  }

  const buttons = element('div');
  buttons.className = 'row-actions';
  if (state.view === 'active') {
    buttons.append(
      action('Edit', () => openEditor(city)),
      action('Hide', () => hide(city)),
    );
  } else {
    buttons.append(action('Restore', () => restore(city)));
  }
  buttons.append(action('Delete', () => confirmRemoval(city), 'danger'));

  const last = element('td');
  last.append(buttons);
  line.append(last);
  return line;
}

function action(label, onClick, className = '') {
  const button = element('button', label);
  button.type = 'button';
  button.className = className;
  button.addEventListener('click', onClick);
  return button;
}

/** Runs a change, reports its outcome and reloads the list. */
async function change(method, path, successText) {
  const result = await api(method, path);
  showMessage(result.ok ? successText : errorText(result), !result.ok);
  await load();
}

const hide = (city) =>
  change(
    'DELETE',
    `/cities/${city.id}?soft=true`,
    `${city.name} is hidden. You can restore it from the Deleted tab.`,
  );

const restore = (city) =>
  change('POST', `/cities/${city.id}/restore`, `${city.name} is restored.`);

function confirmRemoval(city) {
  $('#confirm-text').textContent =
    `${city.name} (id ${city.id}) will be removed for good. ` +
    'This cannot be undone.';
  $('#confirm-delete').onclick = () => {
    confirmDialog.close();
    change(
      'DELETE',
      `/cities/${city.id}?soft=false`,
      `${city.name} is permanently deleted.`,
    );
  };
  confirmDialog.showModal();
}

function openEditor(city) {
  state.editing = city;
  form.reset();
  $('#form-error').hidden = true;
  $('#editor-title').textContent = city ? `Edit ${city.name}` : 'Add city';
  if (city) {
    for (const field of ['name', 'country', 'region', ...NUMBER_FIELDS]) {
      form.elements[field].value = city[field] ?? '';
    }
  }
  editor.showModal();
}

/**
 * Builds the request body. Invalid numbers are sent as typed, so that the API's
 * own validation message is shown.
 */
function readForm() {
  const value = (field) => form.elements[field].value.trim();
  const body = {
    name: value('name'),
    country: value('country'),
    region: value('region').toUpperCase() || null,
  };
  for (const field of NUMBER_FIELDS) {
    const text = value(field);
    if (text === '') continue;
    const number = Number(text);
    body[field] = Number.isFinite(number) ? number : text;
  }
  return body;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const city = state.editing;
  const result = await api(
    city ? 'PATCH' : 'POST',
    city ? `/cities/${city.id}` : '/cities',
    readForm(),
  );
  if (!result.ok) {
    const box = $('#form-error');
    box.textContent = errorText(result);
    box.hidden = false;
    return;
  }

  editor.close();
  showMessage(`${result.data.name} is saved (id ${result.data.id}).`);
  // Search for the saved name: a new or renamed city would otherwise be hidden
  // by the current search or page.
  searchInput.value = result.data.name;
  setView('active');
});

function setView(view) {
  state.view = view;
  state.offset = 0;
  for (const tab of document.querySelectorAll('[data-view]')) {
    tab.setAttribute('aria-selected', String(tab.dataset.view === view));
  }
  load();
}

for (const tab of document.querySelectorAll('[data-view]')) {
  tab.addEventListener('click', () => {
    showMessage('');
    setView(tab.dataset.view);
  });
}

for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}

let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.offset = 0;
    load();
  }, 250);
});

keyInput.value = sessionStorage.getItem('adminApiKey') ?? '';
keyInput.addEventListener('change', () => {
  sessionStorage.setItem('adminApiKey', keyInput.value.trim());
  showMessage('');
  load();
});

$('#add').addEventListener('click', () => openEditor(null));
$('#previous').addEventListener('click', () => {
  state.offset = Math.max(0, state.offset - PAGE_SIZE);
  load();
});
$('#next').addEventListener('click', () => {
  state.offset += PAGE_SIZE;
  load();
});

// Suggestions

const queryInput = $('#q');
const placeSelect = $('#place');
const latitudeInput = $('#latitude');
const longitudeInput = $('#longitude');
let latestSuggest = 0;
let suggestTimer;

async function suggest() {
  const request = ++latestSuggest;
  const results = $('#results');
  const message = $('#suggest-message');
  message.hidden = true;
  if (queryInput.value === '') {
    results.replaceChildren();
    $('#suggest-url').textContent = '';
    return;
  }

  const query = new URLSearchParams({ q: queryInput.value });
  // Whatever is typed is sent, so that the API's validation is visible.
  for (const input of [latitudeInput, longitudeInput]) {
    if (input.value.trim()) query.set(input.id, input.value.trim());
  }
  const path = `/suggestions?${query}`;
  $('#suggest-url').textContent = `GET ${path}`;
  const result = await api('GET', path);
  if (request !== latestSuggest) return;

  if (!result.ok) {
    results.replaceChildren();
    message.textContent = errorText(result);
    message.hidden = false;
    return;
  }
  const { suggestions } = result.data;
  results.replaceChildren(...suggestions.map(suggestionItem));
  if (suggestions.length === 0) {
    results.append(element('li', 'No suggestions.'));
  }
}

function suggestionItem(suggestion) {
  const item = element('li');
  const place = element(
    'span',
    `${suggestion.latitude}, ${suggestion.longitude}`,
  );
  place.className = 'muted';
  const meter = element('meter');
  meter.min = 0;
  meter.max = 1;
  meter.value = suggestion.score;
  item.append(
    element('strong', suggestion.name),
    place,
    meter,
    element('span', suggestion.score.toFixed(3)),
  );
  return item;
}

/** Waits for a pause in typing before searching. */
function scheduleSuggest() {
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(suggest, 250);
}

queryInput.addEventListener('input', scheduleSuggest);
for (const input of [latitudeInput, longitudeInput]) {
  input.addEventListener('input', () => {
    const empty = !latitudeInput.value && !longitudeInput.value;
    placeSelect.value = empty ? '' : 'custom';
    scheduleSuggest();
  });
}
placeSelect.addEventListener('change', () => {
  const [latitude = '', longitude = ''] = placeSelect.value.split(',');
  latitudeInput.value = latitude;
  longitudeInput.value = longitude;
  suggest();
});

// Popularity

async function loadPopular() {
  const result = await api('GET', '/suggestions/popular?limit=20');
  const message = $('#popular-message');
  message.hidden = result.ok;
  if (!result.ok) message.textContent = errorText(result);

  const cities = result.ok ? result.data.cities : [];
  const lines = cities.map((city, index) => {
    const line = element('tr');
    const rank = element('td', String(index + 1));
    const count = element('td', city.count.toLocaleString('en'));
    rank.className = 'number';
    count.className = 'number';
    line.append(rank, element('td', city.name), count);
    return line;
  });
  if (result.ok && lines.length === 0) {
    const cell = element(
      'td',
      'Nothing counted yet. Search on the Suggestions page, then refresh.',
    );
    cell.colSpan = 3;
    cell.className = 'empty';
    const empty = element('tr');
    empty.append(cell);
    lines.push(empty);
  }
  $('#popular-rows').replaceChildren(...lines);
}

$('#refresh').addEventListener('click', loadPopular);

// Pages: the address ends in #cities, #suggestions or #popular.

function showPage() {
  const pages = [...document.querySelectorAll('[data-page]')];
  const requested = location.hash.slice(1);
  const page = pages.some((button) => button.dataset.page === requested)
    ? requested
    : 'cities';
  for (const panel of document.querySelectorAll('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== page;
  }
  for (const button of pages) {
    if (button.dataset.page === page) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  }
  if (page === 'cities') load();
  if (page === 'popular') loadPopular();
}

for (const button of document.querySelectorAll('[data-page]')) {
  button.addEventListener('click', () => {
    location.hash = button.dataset.page;
  });
}
window.addEventListener('hashchange', showPage);

async function checkHealth() {
  const badge = $('#health');
  const up = await fetch('/health').then(
    (response) => response.ok,
    () => false,
  );
  badge.textContent = up ? 'Service is up' : 'Service is down';
  badge.className = `badge ${up ? 'up' : 'down'}`;
}

checkHealth();
setInterval(checkHealth, 10_000);
for (const tab of document.querySelectorAll('[data-view]')) {
  tab.setAttribute('aria-selected', String(tab.dataset.view === state.view));
}
showPage();
