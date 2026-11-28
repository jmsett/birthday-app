import { CATEGORIES, MONTHS, STORAGE_KEY, THEME_KEY, CUSTOM_THEME_KEY, DEFAULT_THEME, DEFAULT_CUSTOM_PALETTE, THEMES, validatePalette, paletteTokens, luminance, contrastRatio, daysInMonth, categoryLabel, validateRecord, validateBackup, observedDate, nextBirthday, sortUpcoming, mergeRecords } from './core.js';

const $ = id => document.getElementById(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icons = {
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m9.5 3-.7 2.1-2 .9-2.1-.5-2 3.5 1.5 1.6v2.8L2.7 15l2 3.5 2.1-.5 2 .9.7 2.1h4.1l.7-2.1 2-.9 2.1.5 2-3.5-1.5-1.6v-2.8L20.4 9l-2-3.5-2.1.5-2-.9-.7-2.1Z"/><circle cx="11.6" cy="12" r="3.2"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>',
};
$('settings-button').innerHTML = icons.settings;
$('search-icon').innerHTML = icons.search;
let records = [], unreadable = null, storageBlocked = false;
try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw !== null) {
    try { records = validateBackup(JSON.parse(raw)); }
    catch { unreadable = raw; storageBlocked = true; }
  }
} catch { storageBlocked = true; }
let theme = DEFAULT_THEME;
try { const saved = localStorage.getItem(THEME_KEY); if (THEMES.includes(saved)) theme = saved; } catch { /* The storage notice covers blocked storage. */ }
let customPalette = { ...DEFAULT_CUSTOM_PALETTE };
try { const saved = localStorage.getItem(CUSTOM_THEME_KEY); if (saved) customPalette = validatePalette(JSON.parse(saved)); } catch { /* Unreadable preferences fall back to the default custom colors. */ }
let selectedYear = new Date().getFullYear(), filter = 'all', view = 'calendar', demo = false, demoRecords = [], selectedDay = null, stagedImport = null, deferredInstall = null, toastTimer;
let lastDayCheck = new Date().toDateString();
const activeRecords = () => demo ? demoRecords : records;
const filteredRecords = () => activeRecords().filter(p => filter === 'all' || p.category === filter);
const color = category => `var(--${category})`;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 4000); }
function storageNotice() {
  $('notice').className = storageBlocked ? 'notice' : '';
  $('notice').textContent = storageBlocked ? (unreadable !== null ? 'Your saved birthdays couldn’t be read. Open Settings to download a recovery copy before resetting storage. Nothing has been overwritten.' : 'Device storage is unavailable. Allow site storage in your browser to save birthdays. You can still explore the demo.') : '';
  $('recovery-actions').hidden = unreadable === null;
}
function commit(next) {
  if (demo) { demoRecords = next; render(); return true; }
  if (storageBlocked) { toast('Storage is unavailable. Check Settings before saving.'); return false; }
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, birthdays: next })); records = next; render(); return true; }
  catch { toast('Couldn’t save. Device storage may be full or unavailable. Export a backup in Settings.'); return false; }
}
function setTheme(next, persist = true) {
  if (!THEMES.includes(next)) return;
  theme = next;
  applyThemeColors();
  if (persist) { try { localStorage.setItem(THEME_KEY, theme); } catch { toast('Theme changed for this visit. Device storage is unavailable.'); } }
  renderThemes();
  renderPaletteEditor();
}
function applyThemeColors() {
  document.documentElement.dataset.theme = theme;
  const tokens = paletteTokens(customPalette);
  for (const [key, value] of Object.entries(tokens)) {
    if (theme === 'custom') document.documentElement.style.setProperty(`--${key}`, value);
    else document.documentElement.style.removeProperty(`--${key}`);
  }
  document.documentElement.style.colorScheme = theme === 'custom' ? (luminance(customPalette.bg) > 0.4 ? 'light' : 'dark') : '';
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
function renderThemes() {
  const themes = [
    ['synthwave', 'Synthwave', ['#f5a0e2', '#f7c477', '#f291d1', '#7ddce8', '#b69afa']],
    ['cyberpunk', 'Cyberpunk', ['#d4f779', '#e5d47d', '#ee86b1', '#7ad5ca', '#b49ce9']],
    ['bladerunner', 'Blade Runner', ['#f3b367', '#ecc982', '#ed917d', '#7db6b6', '#b2a2cc']],
    ['custom', 'Custom', [customPalette.accent, ...CATEGORIES.slice(0, 4).map(c => customPalette[c.id])]],
  ];
  $('theme-options').innerHTML = themes.map(([id, name, swatches]) => `<button class="theme-button" data-theme-id="${id}" aria-pressed="${theme === id}"><span class="theme-name">${name}${id === DEFAULT_THEME ? '<small class="theme-default">Default</small>' : ''}</span><span class="swatches" aria-hidden="true">${swatches.map(c => `<i style="--swatch:${c}"></i>`).join('')}</span></button>`).join('');
  $('custom-palette').hidden = theme !== 'custom';
}
function renderPaletteEditor() {
  const groups = [
    ['App colors', [['bg', 'Background'], ['panel', 'Surface'], ['accent', 'Accent'], ['text', 'Text'], ['muted', 'Secondary text'], ['line', 'Borders']]],
    ['Birthday categories', CATEGORIES.map(c => [c.id, c.label])],
  ];
  $('palette-fields').innerHTML = groups.map(([title, fields]) => `<fieldset class="palette-group"><legend>${title}</legend>${fields.map(([key, label]) => `<div class="palette-field"><label for="palette-${key}">${label}</label><input id="palette-${key}" type="color" value="${customPalette[key]}" data-palette-color="${key}"><input class="palette-hex" type="text" value="${customPalette[key]}" data-palette-hex="${key}" aria-label="${label} hex color" maxlength="7" spellcheck="false" autocapitalize="off" autocomplete="off"></div>`).join('')}</fieldset>`).join('');
  updatePaletteStatus();
}
function updatePaletteStatus(saved = false) {
  const ratio = contrastRatio(customPalette.text, customPalette.bg);
  $('palette-status').textContent = `${saved ? 'Saved on this device. ' : ''}Text contrast: ${ratio.toFixed(1)}:1.${ratio < 4.5 ? ' Increase contrast for easier reading.' : ''}`;
}
function saveCustomPalette() {
  let saved = false;
  try { localStorage.setItem(CUSTOM_THEME_KEY, JSON.stringify(customPalette)); saved = true; }
  catch { toast('Colors changed for this visit. Device storage is unavailable.'); }
  applyThemeColors();
  renderThemes();
  updatePaletteStatus(saved);
}
function renderFilters() {
  const all = activeRecords();
  $('filters').innerHTML = [{ id: 'all', label: 'Everyone' }, ...CATEGORIES].map(c => `<button class="filter" data-filter="${c.id}" aria-pressed="${filter === c.id}">${c.id !== 'all' ? `<span class="filter-dot" style="--color:${color(c.id)}" aria-hidden="true"></span>` : ''}${c.label}<span class="filter-count">${c.id === 'all' ? all.length : all.filter(p => p.category === c.id).length}</span></button>`).join('');
}
function renderCalendar() {
  const all = filteredRecords(), today = new Date();
  $('year-label').textContent = selectedYear;
  $('current-year').hidden = selectedYear === today.getFullYear();
  $('previous-year').disabled = selectedYear <= 1900;
  $('next-year').disabled = selectedYear >= 2200;
  const byDate = new Map();
  all.forEach(p => { const date = observedDate(p, selectedYear), key = `${p.month}-${date.getDate()}`; if (!byDate.has(key)) byDate.set(key, []); byDate.get(key).push(p); });
  $('year-grid').innerHTML = MONTHS.map((month, index) => {
    const number = index + 1, count = daysInMonth(selectedYear, number);
    const currentMonth = today.getFullYear() === selectedYear && today.getMonth() === index;
    const cells = Array.from({ length: 35 }, (_, position) => {
      const day = position + 1;
      if (day < 1 || day > count) return '<span class="blank" aria-hidden="true"></span>';
      const people = byDate.get(`${number}-${day}`) || [], isToday = currentMonth && day === today.getDate();
      const title = `${month} ${day}, ${selectedYear}${isToday ? ' · Today' : ''}${people.length ? ` · ${people.map(p => p.name).join(', ')}${people.some(p => p.month === 2 && p.day === 29 && day === 28) ? ' (February 29 observed)' : ''}` : ' · Add a birthday'}`;
      return `<button class="day${isToday ? ' today' : ''}${people.length ? ' has-birthday' : ''}" style="--stack-depth:${Math.max(0, Math.min(people.length, 3) - 1)}" data-month="${number}" data-day="${day}" tabindex="${(currentMonth ? isToday : day === 1) ? 0 : -1}" aria-label="${escapeHTML(title)}" title="${escapeHTML(title)}"${isToday ? ' aria-current="date"' : ''}>${people.slice(0, 3).map(p => `<span class="tile-layer" data-category="${p.category}" style="--color:${color(p.category)}" aria-hidden="true"></span>`).join('')}</button>`;
    }).join('');
    return `<section class="month${currentMonth ? ' current-month' : ''}" aria-label="${month} ${selectedYear}"><h3 class="month-heading">${month.slice(0, 3).toUpperCase()}${currentMonth ? '<span class="month-dot" aria-hidden="true"></span>' : ''}</h3><div class="month-grid">${cells}</div></section>`;
  }).join('');
  const dates = byDate.size;
  $('calendar-summary').innerHTML = `<strong>${all.length}</strong> ${all.length === 1 ? 'person' : 'people'} · <strong>${dates}</strong> ${dates === 1 ? 'date' : 'dates'}`;
}
function personCard(person) {
  const next = nextBirthday(person), initials = person.name.trim().split(/\s+/u).slice(0, 2).map(s => [...s][0]).join('').toUpperCase();
  const label = next.days === 0 ? 'Today' : next.days === 1 ? 'Tomorrow' : `in ${next.days} days`;
  return `<button class="person-card" data-edit="${escapeHTML(person.id)}" aria-label="Edit ${escapeHTML(person.name)}'s birthday"><span class="avatar" data-category="${person.category}" style="--color:${color(person.category)}" aria-hidden="true">${escapeHTML(initials)}</span><span class="person-info"><span class="person-name">${escapeHTML(person.name)}</span><span class="person-date">${MONTHS[person.month - 1].slice(0, 3)} ${person.day} <span aria-hidden="true">·</span> ${escapeHTML(categoryLabel(person.category))}${next.age !== null ? ` · Turning ${next.age}` : ''}</span></span><span class="countdown${next.days <= 7 ? ' soon' : ''}">${label}</span></button>`;
}
function emptyState(forSearch = false) {
  if (forSearch || activeRecords().length) return '<div class="empty-state"><p>No matching birthdays.</p></div>';
  return '<div class="empty-state"><p>No birthdays saved.</p><button class="text-button" data-add-first>Add birthday</button></div>';
}
function renderPeople() {
  const upcoming = sortUpcoming(filteredRecords());
  $('upcoming').innerHTML = upcoming.length ? upcoming.slice(0, 6).map(personCard).join('') : emptyState();
  const query = $('search').value.trim().toLocaleLowerCase(), matches = upcoming.filter(p => p.name.toLocaleLowerCase().includes(query));
  $('all-people').innerHTML = matches.length ? matches.map(personCard).join('') : emptyState(Boolean(query));
}
function render() {
  renderFilters(); renderCalendar(); renderPeople(); storageNotice();
  $('demo-banner').hidden = !demo;
  $('demo-button').textContent = demo ? 'Exit demo' : 'Demo';
}
function setView(next) {
  view = next;
  $('year-grid').hidden = view !== 'calendar';
  $('people-panel').hidden = view !== 'people';
  $('upcoming-section').hidden = view !== 'calendar';
  $('calendar-view').setAttribute('aria-pressed', view === 'calendar');
  $('people-view').setAttribute('aria-pressed', view === 'people');
}
function showDialog(id) { $(id).showModal(); }
function updateDays(preferred = Number($('birth-day').value) || 1) {
  const month = Number($('birth-month').value), enteredYear = Number($('birth-year').value), year = enteredYear >= 1000 && enteredYear <= new Date().getFullYear() ? enteredYear : 2000;
  $('birth-day').innerHTML = Array.from({ length: daysInMonth(year, month) }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  $('birth-day').value = Math.min(preferred, daysInMonth(year, month));
  updateLeapHint();
}
function updateLeapHint() { $('leap-hint').hidden = !($('birth-month').value === '2' && $('birth-day').value === '29'); }
function openEditor(person = null, date = null) {
  if (!demo && storageBlocked) { showDialog('settings-dialog'); toast('Restore device storage before adding birthdays.'); return; }
  $('birthday-form').reset();
  $('record-id').value = person?.id || '';
  $('person-name').value = person?.name || '';
  $('birth-month').value = person?.month || date?.month || new Date().getMonth() + 1;
  $('birth-year').value = person?.year || '';
  updateDays(person?.day || date?.day || 1);
  $('relationship').value = person?.category || 'friends';
  $('person-note').value = person?.note || '';
  $('editor-title').textContent = person ? 'Edit birthday' : 'Add a birthday';
  $('delete-button').hidden = !person;
  $('delete-confirm').hidden = true;
  $('demo-editor-note').hidden = !demo;
  $('form-error').textContent = '';
  showDialog('editor');
  $('person-name').focus({ preventScroll: true });
}
function openDay(month, day) {
  selectedDay = { month, day };
  const people = filteredRecords().filter(p => { const date = observedDate(p, selectedYear); return p.month === month && date.getDate() === day; });
  if (!people.length) { openEditor(null, selectedDay); return; }
  $('day-title').textContent = `${MONTHS[month - 1]} ${day}`;
  $('day-people').innerHTML = people.map(p => `${personCard(p)}${p.note ? `<p class="detail-note">${escapeHTML(p.note)}</p>` : ''}${p.day !== day ? '<p class="form-hint">February 29 birthday, observed on February 28 this year.</p>' : ''}`).join('');
  showDialog('day-dialog');
}
function toggleDemo(force) {
  demo = typeof force === 'boolean' ? force : !demo;
  if (demo) {
    const today = new Date(), people = [
      ['Alex Rivera', 'friends', 3], ['Maya Chen', 'close', 3], ['Mom', 'family', 12], ['Jamie', 'partner', 21], ['Noah Park', 'friends', 37], ['Dad', 'family', 60], ['Lena Ortiz', 'close', 91], ['Owen', 'other', 130], ['Sofia', 'friends', 165], ['Grandma', 'family', 190], ['Max', 'close', 230], ['Ari', 'friends', 265], ['Sam', 'other', 298], ['Eva', 'family', 325], ['Leo', 'friends', 347],
    ];
    demoRecords = people.map(([name, category, offset], i) => { const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset); return { id: `demo-${i}`, name, category, month: date.getMonth() + 1, day: date.getDate(), year: null, note: '' }; });
  } else { demoRecords = []; }
  filter = 'all'; $('search').value = ''; render();
}
function downloadJSON(value, filename) {
  const url = URL.createObjectURL(new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('birth-month').innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
$('relationship').innerHTML = CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('');
$('birth-year').max = new Date().getFullYear();
$('birth-month').addEventListener('change', () => updateDays());
$('birth-year').addEventListener('change', () => updateDays());
$('birth-day').addEventListener('change', updateLeapHint);
$('add-button').onclick = () => openEditor();
$('add-on-day').onclick = () => { $('day-dialog').close(); openEditor(null, selectedDay); };
$('settings-button').onclick = () => { $('backup-status').textContent = ''; showDialog('settings-dialog'); };
$('demo-button').onclick = () => toggleDemo();
$('exit-demo').onclick = () => toggleDemo(false);
$('previous-year').onclick = () => { selectedYear = Math.max(1900, selectedYear - 1); renderCalendar(); };
$('next-year').onclick = () => { selectedYear = Math.min(2200, selectedYear + 1); renderCalendar(); };
$('current-year').onclick = () => { selectedYear = new Date().getFullYear(); renderCalendar(); };
$('calendar-view').onclick = () => setView('calendar');
$('people-view').onclick = () => setView('people');
$('view-all').onclick = () => { setView('people'); $('search').focus(); };
$('search').addEventListener('input', renderPeople);
$('filters').addEventListener('click', event => { const button = event.target.closest('[data-filter]'); if (!button) return; filter = button.dataset.filter; render(); $('filters').querySelector(`[data-filter="${filter}"]`).focus({ preventScroll: true }); });
$('theme-options').addEventListener('click', event => { const button = event.target.closest('[data-theme-id]'); if (!button) return; setTheme(button.dataset.themeId); $('theme-options').querySelector(`[data-theme-id="${theme}"]`).focus({ preventScroll: true }); });
$('palette-fields').addEventListener('input', event => {
  const input = event.target.closest('[data-palette-color], [data-palette-hex]');
  if (!input) return;
  const key = input.dataset.paletteColor || input.dataset.paletteHex;
  if (!Object.hasOwn(DEFAULT_CUSTOM_PALETTE, key)) return;
  const value = input.value.trim();
  if (!/^#?[0-9a-f]{6}$/i.test(value)) {
    input.setAttribute('aria-invalid', 'true');
    $('palette-status').textContent = 'Use a six-digit hex color, such as #f291d1.';
    return;
  }
  customPalette = validatePalette({ ...customPalette, [key]: '#' + value.replace(/^#/, '') });
  input.removeAttribute('aria-invalid');
  $(`palette-${key}`).value = customPalette[key];
  $('palette-fields').querySelector(`[data-palette-hex="${key}"]`).value = customPalette[key];
  saveCustomPalette();
});
$('palette-fields').addEventListener('focusout', event => {
  const input = event.target.closest('[data-palette-hex]');
  if (input?.getAttribute('aria-invalid') === 'true') {
    input.value = customPalette[input.dataset.paletteHex];
    input.removeAttribute('aria-invalid');
    updatePaletteStatus();
  }
});
$('reset-palette').onclick = () => {
  customPalette = { ...DEFAULT_CUSTOM_PALETTE };
  renderPaletteEditor();
  saveCustomPalette();
};
document.addEventListener('click', event => {
  if (event.target.closest('.close-dialog')) event.target.closest('dialog').close();
  if (event.target.closest('[data-add-first]')) openEditor();
  const edit = event.target.closest('[data-edit]');
  if (edit) { const person = activeRecords().find(p => p.id === edit.dataset.edit); if (person) { if ($('day-dialog').open) $('day-dialog').close(); openEditor(person); } }
});
document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
}));
$('year-grid').addEventListener('click', event => { const button = event.target.closest('.day'); if (button) openDay(Number(button.dataset.month), Number(button.dataset.day)); });
$('year-grid').addEventListener('keydown', event => {
  const button = event.target.closest('.day'); if (!button) return;
  const moves = { ArrowDown: 7, ArrowUp: -7, ArrowRight: 1, ArrowLeft: -1 };
  if (!(event.key in moves) && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  const grid = button.closest('.month-grid'), buttons = [...grid.querySelectorAll('.day')];
  const index = buttons.indexOf(button), next = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1) : buttons[Math.max(0, Math.min(buttons.length - 1, index + moves[event.key]))];
  buttons.forEach(b => b.tabIndex = -1); next.tabIndex = 0; next.focus();
});
$('birthday-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const id = $('record-id').value || crypto.randomUUID();
    const person = validateRecord({ id, name: $('person-name').value, month: Number($('birth-month').value), day: Number($('birth-day').value), year: $('birth-year').value ? Number($('birth-year').value) : null, category: $('relationship').value, note: $('person-note').value });
    const next = [...activeRecords()], index = next.findIndex(p => p.id === id);
    if (index >= 0) next[index] = person; else next.push(person);
    if (commit(next)) { $('editor').close(); toast(demo ? 'Demo birthday saved' : 'Birthday saved'); }
  } catch (error) { $('form-error').textContent = error.message; }
});
$('delete-button').onclick = () => { $('delete-confirm').hidden = false; $('cancel-delete').focus(); };
$('cancel-delete').onclick = () => { $('delete-confirm').hidden = true; $('delete-button').focus(); };
$('confirm-delete').onclick = () => { if (commit(activeRecords().filter(p => p.id !== $('record-id').value))) { $('editor').close(); toast('Birthday deleted'); } };
$('export-button').onclick = () => {
  if (storageBlocked && unreadable !== null) { toast('Download a recovery copy below to preserve unreadable data.'); return; }
  downloadJSON({ version: 1, exportedAt: new Date().toISOString(), birthdays: records }, `birthdays-backup-${new Date().toISOString().slice(0, 10)}.json`);
  $('backup-status').textContent = `${records.length} saved ${records.length === 1 ? 'birthday' : 'birthdays'} exported. Demo birthdays are excluded.`;
};
$('import-button').onclick = () => { if (storageBlocked) { toast('Restore device storage before importing.'); return; } $('import-file').click(); };
$('import-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  stagedImport = null; $('import-preview').hidden = true;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose a backup smaller than 5 MB.');
    stagedImport = validateBackup(JSON.parse(await file.text()));
    const count = mergeRecords(records, stagedImport).length - records.length;
    $('import-description').textContent = `${stagedImport.length} birthdays in this backup. ${count} will be added. Existing birthdays and edits will be kept.`;
    $('confirm-import').textContent = `Merge ${count} ${count === 1 ? 'birthday' : 'birthdays'}`;
    $('confirm-import').disabled = count === 0;
    $('import-preview').hidden = false; $('backup-status').textContent = '';
  } catch (error) { $('backup-status').textContent = error instanceof SyntaxError ? 'This file isn’t valid JSON. Choose a Birthdays backup.' : error.message; }
  event.target.value = '';
});
$('confirm-import').onclick = () => {
  if (!stagedImport) return;
  // Backups always import into the real collection, even when previewing the demo.
  const wasDemo = demo; demo = false;
  const merged = mergeRecords(records, stagedImport), count = merged.length - records.length;
  if (commit(merged)) { demoRecords = []; filter = 'all'; stagedImport = null; $('import-preview').hidden = true; render(); $('backup-status').textContent = `${count} birthdays added.`; toast('Backup imported'); }
  else demo = wasDemo;
};
$('cancel-import').onclick = () => { stagedImport = null; $('import-preview').hidden = true; };
$('recovery-export').onclick = () => { if (unreadable !== null) { downloadJSON(unreadable, 'birthdays-recovery.json'); $('reset-storage').dataset.backedUp = 'true'; toast('Recovery copy downloaded. You can now reset storage.'); } };
$('reset-storage').onclick = () => {
  if (!$('reset-storage').dataset.backedUp) { toast('Download the recovery copy first.'); return; }
  try { localStorage.removeItem(STORAGE_KEY); unreadable = null; storageBlocked = false; records = []; render(); toast('Storage reset. You can add birthdays again.'); } catch { toast('Device storage is still unavailable.'); }
};
const appDisplayMode = matchMedia('(display-mode: standalone)');
let browserReportsInstalled = false;
function updateInstallButtons() {
  const installed = browserReportsInstalled || appDisplayMode.matches || Boolean(navigator.standalone);
  const ready = Boolean(deferredInstall) && !installed;
  $('install-button').hidden = !ready;
  $('install-help-button').hidden = installed || ready;
}
function showInstallHelp(message = '') {
  $('install-status').textContent = message || 'Your browser has not offered app installation. It may already be installed, or installation is not available yet. Keep this page open briefly and check for Install app.';
  if (!$('settings-dialog').open) showDialog('settings-dialog');
  $('install-help').scrollIntoView({ block: 'nearest' });
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstall = event;
  browserReportsInstalled = false;
  updateInstallButtons();
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null;
  browserReportsInstalled = true;
  updateInstallButtons();
  toast('Installation handed to Chrome. Check your apps when it finishes.');
});
$('install-help-button').onclick = () => showInstallHelp();
$('install-button').onclick = async () => {
  if (!deferredInstall) {
    showInstallHelp();
    return;
  }
  const prompt = deferredInstall;
  deferredInstall = null;
  $('install-button').disabled = true;
  updateInstallButtons();
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') toast('Installation requested. Wait for Chrome to finish.');
  } catch {
    showInstallHelp('Installation could not start. Restart Chrome and retry when Install app is offered.');
  } finally { $('install-button').disabled = false; updateInstallButtons(); }
};
appDisplayMode.addEventListener('change', updateInstallButtons);
updateInstallButtons();
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY || event.key === null) {
    try { const raw = localStorage.getItem(STORAGE_KEY); records = raw === null ? [] : validateBackup(JSON.parse(raw)); unreadable = null; storageBlocked = false; }
    catch { unreadable = event.newValue; storageBlocked = true; }
    render();
    if ($('editor').open) { $('editor').close(); toast('Birthdays changed in another tab. Reopen the person to edit the latest version.'); }
  }
  if (event.key === CUSTOM_THEME_KEY || event.key === null) {
    try { customPalette = event.newValue ? validatePalette(JSON.parse(event.newValue)) : { ...DEFAULT_CUSTOM_PALETTE }; }
    catch { customPalette = { ...DEFAULT_CUSTOM_PALETTE }; }
    applyThemeColors(); renderThemes(); renderPaletteEditor();
  }
  if ((event.key === THEME_KEY && (THEMES.includes(event.newValue) || event.newValue === null)) || event.key === null) setTheme(event.newValue || DEFAULT_THEME, false);
});
function refreshDate() { const current = new Date().toDateString(); if (lastDayCheck !== current) { const previousYear = new Date(lastDayCheck).getFullYear(); if (selectedYear === previousYear) selectedYear = new Date().getFullYear(); lastDayCheck = current; $('birth-year').max = new Date().getFullYear(); render(); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDate(); });
setInterval(refreshDate, 60000);
if ('serviceWorker' in navigator) {
  let controller = navigator.serviceWorker.controller, updateRequested = false;
  function offerUpdate(registration) {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    $('update-button').hidden = false;
    $('update-button').onclick = () => {
      updateRequested = true;
      $('update-button').disabled = true;
      $('update-button').textContent = 'Updating…';
      registration.waiting?.postMessage({ type: 'ACTIVATE_UPDATE' });
    };
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) { location.reload(); return; }
    if (controller) {
      $('update-button').hidden = false;
      $('update-button').textContent = 'Reload app';
      $('update-button').onclick = () => location.reload();
    }
    controller = navigator.serviceWorker.controller;
  });
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(registration => {
    offerUpdate(registration);
    const watchWorker = () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => { if (worker.state === 'installed') offerUpdate(registration); });
    };
    watchWorker();
    registration.addEventListener('updatefound', watchWorker);
  }).catch(() => toast('Offline setup didn’t finish. Reopen while online to try again.'));
}
setTheme(theme, false); render();
