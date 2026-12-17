// The browser collects inputs and displays responses. All finance stays in Python.
const initial = JSON.parse(document.getElementById('initial-inputs').textContent);
let state = structuredClone(initial);
// Older saved inputs had fixed pensions; retain that behavior at 0%.
for (const person of [state.client, state.spouse, initial.client, initial.spouse]) {
  if (person && person.pension_indexation_percent === undefined) person.pension_indexation_percent = 0;
}
let spouseDraft = state.spouse && structuredClone(state.spouse);
let version = 0;
let timer;
let controller;
const aside = document.querySelector('.inputs-column');
const status = document.querySelector('.live-note');
status.setAttribute('role', 'status');
const errors = document.createElement('div');
errors.className = 'error-banner'; errors.hidden = true; errors.setAttribute('role', 'alert');
document.querySelector('.planner-layout').before(errors);
aside.querySelector('.column-heading span:last-child').textContent = 'Make it yours';
aside.setAttribute('aria-label', 'Scenario inputs');
const pdfButtons = [...document.querySelectorAll('.pdf-export')];
let validVersion = -1;
let exportingPDF = false;
function updatePDFButtons() {
  backup.disabled = exportingPDF || validVersion !== version;
  files.querySelector('#restore').disabled = exportingPDF;
  pdfButtons.forEach(button => { button.disabled = exportingPDF || validVersion !== version; });
}
const reset = document.createElement('button');
reset.className = 'button button-subtle'; reset.textContent = 'Reset scenario';
document.querySelector('.action-row').prepend(reset);

// The selected starting date stays in the scenario record; it is not a visible field.

function blankSpouse() {
  // Empty fields require user input. Do not invent a spouse's financial assumptions.
  return {dob: '', retirement_age: null, plan_end: '', income: null, pension: null,
    pension_indexation_percent: 0,
    cpp_percent: null, cpp_age: null, oas_percent: null, oas_deferral: null,
    accounts: Object.fromEntries(['Cash', 'RRSP', 'TFSA'].map(name => [name,
      {balance: null, contribution: null, indexation_percent: null}]))};
}
function readPath(record, path) { return path.reduce((value, name) => value?.[name], record); }
function updateAgeDisplays() {
  function ageAt(birth, on) {
    if (!birth || !on) return '—';
    const [year, month, day] = birth.split('-').map(Number);
    const [endYear, endMonth, endDay] = on.split('-').map(Number);
    if (![year, month, day, endYear, endMonth, endDay].every(Number.isFinite)) return '—';
    return endYear - year - Number(endMonth < month || (endMonth === month && endDay < day));
  }
  aside.querySelectorAll('[data-age]').forEach(input => {
    const [who, kind] = input.dataset.age.split('.');
    const person = who === 'spouse' ? state.spouse || spouseDraft : state.client;
    input.value = person ? ageAt(person.dob, kind === 'current_age' ? state.as_of : person.plan_end) : '—';
  });
}
function setField(path, value) {
  const parts = path.split('.'); const last = parts.pop();
  const record = parts.reduce((value, name) => value[name], state);
  record[last] = value;
}
function updateIndexationLabels() {
  aside.querySelectorAll('.indexation-edit').forEach(editor => {
    const input = editor.querySelector('[data-input]');
    editor.querySelector('summary').textContent = input.value !== ''
      ? `Edit indexation · ${input.value}%/year` : 'Edit indexation';
  });
}
function fillFields() {
  const values = {...state, spouse: state.spouse || spouseDraft || blankSpouse()};
  aside.querySelectorAll('[data-input]').forEach(input => {
    const value = readPath(values, input.dataset.input.split('.'));
    input.value = Array.isArray(value) ? value.join(',') : value ?? '';
  });
  updateSpouse();
  updateAgeDisplays();
  updateIndexationLabels();
}
function updateSpouse() {
  const active = state.spouse !== null;
  const button = document.getElementById('include-spouse');
  button.classList.toggle('checked', active); button.setAttribute('aria-checked', String(active));
  document.querySelector('.person-tabs').hidden = !active;
  if (!active) document.querySelector('[data-person-tab="client"]').click();
}
const placeholder = document.createElement('div');
placeholder.className = 'results-card validation-state';
aside.after(placeholder);

function showInputErrors(message) {
  const fields = [...aside.querySelectorAll('[data-input]')];
  const messages = [];
  for (const line of message.split('\n')) {
    if (line === 'Invalid inputs:') continue;
    const [path, detail] = line.split(': ', 2);
    const input = fields.find(field => field.dataset.input.replace('.accounts.', '.') === path);
    if (!input || !detail) { messages.push(line); continue; }
    const note = document.createElement('span');
    note.className = 'field-error';
    note.id = 'error-' + path;
    note.textContent = detail;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', note.id);
    input.closest('label').after(note);
    messages.push((input.getAttribute('aria-label') || 'Withdrawal order') + ': ' + detail);
  }
  return messages.join('\n');
}

function invalidate() {
  aside.querySelectorAll('.field-error').forEach(note => note.remove());
  aside.querySelectorAll('[aria-invalid]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
  placeholder.hidden = false;
  placeholder.textContent = 'Updating projection…';
  version++; clearTimeout(timer); controller?.abort();
  validVersion = -1;
  updatePDFButtons();
  errors.hidden = true;
  document.querySelector('.results-column').hidden = true;
  document.querySelector('.annual-section').hidden = true;
  status.textContent = 'Updating…';
  timer = setTimeout(recalculate, 350);
}
aside.addEventListener('input', event => {
  const input = event.target.closest('[data-input]');
  if (!input) return;
  let value = input.value;
  if (input.type === 'number') value = value.trim() === '' ? null : Number(value);
  if (input.dataset.input === 'withdrawal_order') value = value.split(',');
  setField(input.dataset.input, value);
  if (state.spouse) spouseDraft = structuredClone(state.spouse);
  updateAgeDisplays();
  updateIndexationLabels();
  // Keep the explanatory OAS age synchronized as well as the calculations.
  if (input.dataset.input.endsWith('.oas_deferral')) {
    const note = input.closest('[data-person]').querySelector('.field-note:last-of-type');
    if (note) note.textContent = 'OAS starts at age ' + (65 + Number(value)) + '. Start-year payments are prorated by birthday.';
  }
  invalidate();
  scheduleSave();
});
document.getElementById('include-spouse').addEventListener('click', () => {
  if (state.spouse) { spouseDraft = structuredClone(state.spouse); state.spouse = null; }
  else state.spouse = structuredClone(spouseDraft || blankSpouse());
  fillFields();
  if (state.spouse) document.querySelector('[data-person-tab="spouse"]').click();
  invalidate();
  scheduleSave();
});
const actions = document.querySelector('.action-row');
const note = document.querySelector('.actions-note');
const files = document.createElement('details');
files.className = 'file-menu';
files.innerHTML = '<summary class="button button-primary">Export & restore ▾</summary><div><button id="backup">Back up JSON</button><button id="restore">Restore JSON</button><input type="file" accept=".json" hidden></div>';
aside.id = 'inputs';
actions.insertAdjacentHTML('afterbegin', '<a class="edit-jump" href="#inputs">Edit inputs</a>');
actions.append(files);
files.lastElementChild.prepend(...pdfButtons);
const backup = files.querySelector('#backup');
const picker = files.querySelector('input');
files.addEventListener('click', e => {
  if (e.target.closest('button')) files.open = false;
});
document.addEventListener('click', e => {
  if (!files.contains(e.target)) files.open = false;
});
backup.onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type:'application/json'}));
  link.download = 'fresh-scenario.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};

let revision;
let temporary = false;
let pending = Promise.resolve();
let saveTimer;
let dirty = false;
async function scenarioRequest(action, inputs, keepalive = false) {
  const response = await fetch('/api/scenario', {method:'POST', keepalive,
    headers:{'Content-Type':'application/json'}, body:JSON.stringify({action, revision, inputs})});
  const result = await response.json();
  if (!response.ok) {
    const message = result.error.startsWith('Invalid inputs:') ? 'Correct the highlighted fields.' : result.error;
    throw new Error(message);
  }
  revision = result.revision;
  temporary = result.temporary;
  note.textContent = temporary ? 'Temporary session · Back up JSON to keep edits.' :
    result.time ? 'Saved on this computer · ' + new Date(result.time * 1000).toLocaleString() :
    'Fictional example · Valid edits save on this computer.';
  return result.inputs;
}
function scheduleSave() {
  if (temporary || revision === undefined) return;
  note.textContent = 'Saving…';
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 300);
}
function flushSave() {
  clearTimeout(saveTimer);
  if (!dirty || temporary || revision === undefined) return;
  dirty = false;
  const snapshot = structuredClone(state);
  pending = pending.then(() => scenarioRequest('save', snapshot, true)).catch(error => {
    note.textContent = 'Not saved · ' + error.message;
  });
}
window.addEventListener('pagehide', flushSave);
function applyScenario(inputs) {
  state = structuredClone(inputs);
  spouseDraft = state.spouse && structuredClone(state.spouse);
  fillFields();
  document.querySelector('[data-person-tab="client"]').click();
  invalidate();
}
async function replaceScenario(inputs) {
  if (!confirm(inputs ? 'Replace the current scenario with this backup?' : 'Clear saved edits and restore the starting scenario?')) return;
  aside.inert = actions.inert = true;
  try {
    flushSave();
    await pending;
    if (inputs) {
      const response = await fetch('/api/project', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(inputs)});
      if (!response.ok) throw new Error('Invalid scenario backup.');
      inputs = (await response.json()).projection.inputs;
    }
    if (!temporary) await scenarioRequest(inputs ? 'save' : 'reset', inputs);
    applyScenario(inputs || initial);
  } catch (error) {
    note.textContent = 'Scenario unchanged · ' + error.message;
  } finally {
    aside.inert = actions.inert = false;
  }
}
reset.onclick = () => replaceScenario(null);
files.querySelector('#restore').onclick = () => picker.click();
picker.onchange = async () => {
  const file = picker.files[0];
  picker.value = '';
  if (!file) return;
  try {
    if (file.size > 50000) throw new Error();
    const data = JSON.parse(await file.text());
    if (!data?.client) throw new Error();
    await replaceScenario(data);
  } catch {
    note.textContent = 'Invalid backup · Choose a Fresh scenario JSON file.';
  }
};
async function recalculate() {
  const requestedVersion = version;
  controller = new AbortController();
  try {
    const response = await fetch('/api/project', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(state), signal: controller.signal});
    const result = await response.json();
    if (requestedVersion !== version) return;
    if (!response.ok) throw new Error(result.error || 'Please check your inputs.');
    const incoming = new DOMParser().parseFromString(result.html, 'text/html');
    const open = document.querySelector('.annual-toggle').getAttribute('aria-expanded') === 'true';
    ['.results-column', '.annual-section'].forEach(selector => {
      document.querySelector(selector).replaceWith(incoming.querySelector(selector));
    });
    if (open) document.querySelector('.annual-toggle').click();
    placeholder.hidden = true;
    initCharts();
    status.textContent = 'Up to date · changes calculate automatically';
    validVersion = requestedVersion;
    updatePDFButtons();
    errors.hidden = true;
  } catch (error) {
    if (error.name === 'AbortError' || requestedVersion !== version) return;
    errors.textContent = error instanceof TypeError ? 'Cannot reach Python. Keep the terminal running and try changing a field again.' : showInputErrors(error.message);
    placeholder.textContent = errors.textContent;
    errors.style.whiteSpace = 'pre-line'; errors.hidden = false;
    status.textContent = 'Check your inputs';
  }
}
pdfButtons.forEach(button => button.addEventListener('click', async () => {
  if (button.disabled || validVersion !== version) return;
  const snapshot = structuredClone(state);
  const requestedVersion = version;
  const originalLabel = button.innerHTML;
  exportingPDF = true; updatePDFButtons();
  reset.disabled = true;
  // Lock inputs briefly so the screen and downloaded PDF refer to one scenario.
  aside.inert = true;
  button.textContent = 'Preparing PDF…';
  errors.hidden = true;
  try {
    const response = await fetch('/api/pdf/' + button.dataset.pdf, {
      method:'POST', headers:{'Content-Type':'application/json','X-FRESH-Dollar-Basis':'nominal_cad'}, body:JSON.stringify(snapshot)
    });
    if (!response.ok) {
      const result = await response.json(); throw new Error(result.error || 'Unable to export PDF.');
    }
    const blob = await response.blob();
    if (requestedVersion !== version) throw new Error('Inputs changed. Please export again after updating.');
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const disposition = response.headers.get('Content-Disposition') || '';
    anchor.download = disposition.match(/filename="([^"]+)"/)?.[1] || ('fresh-' + button.dataset.pdf + '.pdf');
    anchor.href = url; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    errors.textContent = error.message; errors.hidden = false;
  } finally {
    button.innerHTML = originalLabel;
    exportingPDF = false; reset.disabled = false; aside.inert = false; updatePDFButtons();
  }
}));
aside.inert = actions.inert = true;
scenarioRequest('load').then(inputs => applyScenario(inputs || initial)).catch(() => {
  note.textContent = 'Cannot load saved scenario. Autosave paused. Check your file before reloading.';
  applyScenario(initial);
}).finally(() => { aside.inert = actions.inert = false; });
