import {createId, parseMoney, formatMoney, createSection, createItem, getSectionTotals, getBudgetTotals, createEmptyBudget, createDemoBudget, validateBudget, serialiseBudget, parseBudgetBackup} from './budget.js';

const STORAGE_KEY = 'zukicalc.budget.v1';
const BACKUP_KEY = 'zukicalc.backup.v1';
const appearance = window.ZukiCalcAppearance;
const $ = (selector, context = document) => context.querySelector(selector);
const iconPaths = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  pencil: '<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/>',
  wallet: '<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v10H6a3 3 0 0 1-3-3V7"/><path d="M20 13h-5v4h5"/><path d="M16.5 15h.1"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  up: '<path d="m7 14 5-5 5 5"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<path d="m12 3 10 18H2zM12 9v4M12 17h.01"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  settings: '<path d="m9 3-.5 3L6 7 3.4 6 1.9 9l2 2v2l-2 2 1.5 3L6 17l2.5 1 .5 3h6l.5-3 2.5-1 2.6 1 1.5-3-2-2v-2l2-2-1.5-3L18 7l-2.5-1L15 3z"/><circle cx="12" cy="12" r="3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1"/>',
  moon: '<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1a2.5 2.5 0 0 0 2-4c-.6-.8 0-2 1-2h2a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z"/><circle cx="7" cy="11" r=".7"/><circle cx="9" cy="7" r=".7"/><circle cx="14" cy="7" r=".7"/><circle cx="17" cy="10" r=".7"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"/><path d="m8 12 3 3 5-6"/>',
  sparkles: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4M18 4h4"/>',
  github: '<path d="M9 19c-4 1-4-2-6-2m12 5v-4a3.5 3.5 0 0 0-1-3c3 0 6-1 6-5a4 4 0 0 0-1-3 4 4 0 0 0 0-4s-1 0-3 1a12 12 0 0 0-8 0C6 3 5 3 5 3a4 4 0 0 0 0 4 4 4 0 0 0-1 3c0 4 3 5 6 5a3.5 3.5 0 0 0-1 3v4"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || iconPaths.wallet}</svg>`;
function hydrateIcons(context = document) { context.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = svg(node.dataset.icon); }); }
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const decimal = cents => `${Math.floor(cents / 100).toLocaleString('en-US')}.${String(cents % 100).padStart(2,'0')}`;
let budget = createEmptyBudget();
let recoveredRaw = null;
let storageBlocked = false;
let saveTimer;
let toastTimer;
let pendingInstall;
let waitingWorker;
let applyingUpdate = false;
let externalBudget = null;
const invalidInputs = new Map();

try {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    recoveredRaw = raw;
    budget = parseBudgetBackup(raw);
    recoveredRaw = null;
  }
} catch {
  storageBlocked = true;
}

function currencySymbol() {
  return new Intl.NumberFormat('en-PH',{style:'currency',currency:budget.currency}).formatToParts(0).find(part => part.type === 'currency')?.value || budget.currency;
}
function updateSaveStatus(text, unsaved = false) {
  $('#save-text').textContent = text;
  $('#save-status').classList.toggle('unsaved',unsaved);
}
function saveNow() {
  clearTimeout(saveTimer);
  if (storageBlocked) { updateSaveStatus('Not saved — keep a backup',true); return false; }
  let snapshot;
  try { snapshot=validateBudget(budget); }
  catch(error) {
    updateSaveStatus('Check amounts before saving',true);
    showNotice(error.message,null,null,true);
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot));
    updateSaveStatus(invalidInputs.size ? 'Fix the highlighted amounts' : navigator.onLine ? 'Saved on this device' : 'Saved on this device, offline', invalidInputs.size > 0);
    return true;
  } catch {
    updateSaveStatus('Couldn’t save — make a backup',true);
    showNotice('Your browser couldn’t save these changes. Download a backup before closing the app.','Download backup',exportBackup,true);
    return false;
  }
}
function queueSave() {
  updateSaveStatus(invalidInputs.size ? 'Fix the highlighted amounts' : 'Saving…',true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow,250);
}
function toast(message, action, handler) {
  clearTimeout(toastTimer);
  const element=$('#toast');
  element.replaceChildren(document.createTextNode(message));
  if(action) {const button=document.createElement('button');button.type='button';button.textContent=action;button.addEventListener('click',()=>{handler?.();element.hidden=true;});element.append(button);}
  element.hidden=false;
  toastTimer=setTimeout(()=>{element.hidden=true;},action ? 8000 : 4200);
}
function showNotice(message, action, handler, warning=false) {
  const element=$('#notice');element.replaceChildren();element.classList.toggle('warning',warning);
  const paragraph=document.createElement('p');paragraph.textContent=message;element.append(paragraph);
  if(action){const button=document.createElement('button');button.type='button';button.className='button button-outline';button.textContent=action;button.onclick=handler;element.append(button);}
  element.hidden=false;
}
function hideNotice(){ $('#notice').hidden=true; }
function makeDialog(title,body,actions='',dialogClass='') {
  closeMenus();
  const dialog=$('#app-dialog');
  if(dialog.open)dialog.close();
  dialog.className=`app-dialog${dialogClass?` ${dialogClass}`:''}`;
  dialog.innerHTML=`<div class="dialog-body"><div class="dialog-heading"><h2 id="dialog-title">${escapeHtml(title)}</h2><button type="button" class="icon-button" data-close-dialog aria-label="Close dialog">${svg('close')}</button></div>${body}${actions?`<div class="dialog-actions">${actions}</div>`:''}</div>`;
  $('[data-close-dialog]',dialog).addEventListener('click',()=>dialog.close());
  dialog.querySelectorAll('[data-cancel]').forEach(button=>button.addEventListener('click',()=>dialog.close()));
  dialog.showModal();
  return dialog;
}
function confirmAction(title, description, label, action, danger=true) {
  const dialog=makeDialog(title,`<p class="dialog-description">${escapeHtml(description)}</p>`,`<button class="button button-outline" type="button" data-cancel>Cancel</button><button class="button ${danger?'button-danger':'button-primary'}" type="button" id="confirm-action">${escapeHtml(label)}</button>`);
  $('#confirm-action',dialog).onclick=()=>{dialog.close();action();};
}
function pendingAmounts() {
  if(!invalidInputs.size){
    try{getBudgetTotals(budget.sections);return false;}
    catch(error){toast(error.message);return true;}
  }
  toast('Fix the highlighted amounts first. Your last valid values are still saved.');
  $('.invalid')?.focus();
  return true;
}
function render() {
  $('#budget-title').textContent=budget.title || 'My budget';
  document.title=`${budget.title || 'My budget'} — ZukiCalc`;
  $('#section-count').textContent=budget.sections.length;
  $('#empty-state').hidden=budget.sections.length>0;
  $('#sections').innerHTML=budget.sections.map(sectionCard).join('');
  hydrateIcons($('#empty-state'));
  updateTotals();
}
function sectionCard(section,index) {
  const name=section.name || 'Untitled section';
  const symbol=escapeHtml(currencySymbol());
  return `<article class="budget-card" data-section="${escapeHtml(section.id)}" aria-label="${escapeHtml(name)}">
    <div class="card-head">
      <div class="card-title-row"><span class="section-mark">${svg(index%3===1?'wallet':index%3===2?'sparkles':'wallet')}</span><input class="section-name" aria-label="Section name" value="${escapeHtml(section.name)}" placeholder="Untitled section" maxlength="120" data-edit="section-name" autocomplete="off" />
        <div class="card-menu"><button type="button" class="icon-button menu-trigger" data-action="menu" aria-label="Options for ${escapeHtml(name)}" aria-expanded="false">${svg('more')}</button><div class="card-menu-panel" hidden><button type="button" data-action="duplicate">${svg('copy')}Duplicate section</button><button type="button" data-action="move-up" ${index===0?'disabled':''}>${svg('up')}Move up</button><button type="button" data-action="move-down" ${index===budget.sections.length-1?'disabled':''}>${svg('down')}Move down</button><button type="button" class="danger" data-action="delete-section">${svg('trash')}Delete section</button></div></div>
      </div>
      <label class="starting-label" for="amount-${escapeHtml(section.id)}">Starting amount</label><div class="starting-input-row"><span class="currency-symbol" aria-hidden="true">${symbol}</span><input class="starting-input" id="amount-${escapeHtml(section.id)}" type="text" inputmode="decimal" maxlength="18" aria-label="Starting amount for ${escapeHtml(name)}" value="${decimal(section.amount)}" data-edit="section-amount" autocomplete="off" spellcheck="false" /></div>
      <div class="allocation-line"><span>Allocated</span><strong data-allocated></strong></div><div class="allocation-track" aria-hidden="true"><div class="allocation-progress"></div></div>
    </div>
    <div class="expense-area"><div class="expense-head"><span>Expense</span><span>Amount</span><span></span></div><div class="expense-list">${section.items.map(item=>expenseRow(item,section)).join('')}</div>${section.items.length?'':'<p class="no-expenses">Add the things you’re setting money aside for.</p>'}<button class="add-item-button" type="button" data-action="add-item">${svg('plus')}Add expense</button><p class="amount-error" hidden></p></div>
    <div class="card-bottom"><span class="leftover-label"><span data-leftover-icon>${svg('check')}</span><span data-leftover-label>Leftover</span></span><output class="section-leftover" data-leftover></output></div>
  </article>`;
}
function expenseRow(item,section) {
  return `<div class="expense-row" data-item="${escapeHtml(item.id)}"><input class="expense-name" aria-label="Expense name" value="${escapeHtml(item.name)}" placeholder="e.g. Groceries" maxlength="120" data-edit="item-name" autocomplete="off" /><div class="expense-money"><span class="currency-symbol" aria-hidden="true">${escapeHtml(currencySymbol())}</span><input class="expense-amount" type="text" inputmode="decimal" maxlength="18" aria-label="Amount for ${escapeHtml(item.name || 'expense')} in ${escapeHtml(section.name || 'section')}" value="${decimal(item.amount)}" data-edit="item-amount" autocomplete="off" spellcheck="false" /></div><button class="icon-button remove-item" type="button" data-action="remove-item" aria-label="Remove ${escapeHtml(item.name || 'expense')}">${svg('close')}</button></div>`;
}
function sectionFromElement(element){ const card=element.closest('[data-section]');return card?budget.sections.find(section=>section.id===card.dataset.section):null; }
function inputKey(input){const itemId=input.closest('[data-item]')?.dataset.item;return `${input.closest('[data-section]').dataset.section}/${itemId?`item/${itemId}`:'starting'}`;}
function updateTotals() {
  let invalid=invalidInputs.size>0;
  for(const section of budget.sections){
    const card=[...$('#sections').children].find(card=>card.dataset.section===section.id);
    if(!card)continue;
    const errors=[...invalidInputs.entries()].filter(([key])=>key.startsWith(`${section.id}/`));
    const {allocated,leftover}=getSectionTotals(section);
    const over=leftover<0;
    card.classList.toggle('over-budget',over&&!errors.length);
    $('[data-allocated]',card).textContent=`${formatMoney(allocated,budget.currency)} of ${formatMoney(section.amount,budget.currency)}`;
    $('.allocation-progress',card).style.width=`${section.amount>0?Math.min(100,allocated/section.amount*100):allocated>0?100:0}%`;
    $('[data-leftover]',card).textContent=errors.length?'Check amount':formatMoney(leftover,budget.currency);
    $('[data-leftover-label]',card).textContent=over&&!errors.length?'Over budget':'Leftover';
    $('[data-leftover-icon]',card).innerHTML=svg(over&&!errors.length?'alert':'check');
    $('.amount-error',card).hidden=!errors.length;
    $('.amount-error',card).textContent=errors[0]?.[1] || '';
  }
  try{
    const totals=getBudgetTotals(budget.sections);
    $('#total-leftover').textContent=invalid?'Check amounts':formatMoney(totals.leftover,budget.currency);
    $('#total-panel').classList.toggle('deficit',totals.leftover<0&&!invalid);
    $('#total-caption').textContent=invalid?'Fix the highlighted amounts to update your total':budget.sections.length===0?'Ready when you are':totals.leftover<0?'Your plans need more than the amounts set aside':`${budget.sections.length} ${budget.sections.length===1?'section':'sections'}, calculated independently`;
    $('#total-description').textContent=totals.leftover<0&&!invalid?'The combined amount still needed for your plans.':'What’s left across all your sections.';
  }catch(error){$('#total-leftover').textContent='Check amounts';$('#total-caption').textContent=error.message;}
}
function closeMenus() { document.querySelectorAll('.card-menu-panel').forEach(menu=>{menu.hidden=true;menu.previousElementSibling.setAttribute('aria-expanded','false');}); }
function addSectionDialog() {
  if(pendingAmounts())return;
  if(budget.sections.length>=100){toast('You can keep up to 100 sections in one budget.');return;}
  const dialog=makeDialog('A new section',`<p class="dialog-description">Give this money a name and a starting amount. Expenses will come out of this section only.</p><form id="section-form"><label class="form-field"><span>Section name</span><input id="new-section-name" placeholder="e.g. December 15 salary" maxlength="120" required autocomplete="off" /></label><label class="form-field"><span>Starting amount (${escapeHtml(budget.currency)})</span><input id="new-section-amount" inputmode="decimal" type="text" placeholder="0.00" maxlength="18" required autocomplete="off" /></label><p class="dialog-error" id="section-form-error" hidden></p></form>`,`<button type="button" class="button button-outline" data-cancel>Cancel</button><button type="submit" form="section-form" class="button button-primary">Create section</button>`);
  $('#section-form',dialog).onsubmit=event=>{
    event.preventDefault();
    const name=$('#new-section-name',dialog).value.trim();
    const parsed=parseMoney($('#new-section-amount',dialog).value);
    if(!parsed.valid||!name){const error=$('#section-form-error',dialog);error.textContent=!name?'Give this section a name.':parsed.error;error.hidden=false;return;}
    const section=createSection(name,parsed.cents);budget.sections.push(section);render();saveNow();dialog.close();
    const card=[...$('#sections').children].find(card=>card.dataset.section===section.id);card?.scrollIntoView({behavior:'smooth',block:'nearest'});$('[data-action="add-item"]',card)?.focus({preventScroll:true});
    toast('Section created. Add your first expense.');
  };
  $('#new-section-name',dialog).focus();
}
function downloadFile(content,name,type='application/json'){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);
  try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
}
function readSavedBackup(){
  try{const text=localStorage.getItem(BACKUP_KEY);return text?parseBudgetBackup(text):null;}catch{return null;}
}
function chooseBackupFile(){$('#import-file').value='';$('#import-file').click();}
function exportBackup(){
  if(pendingAmounts())return;
  try{
    // Capture the current live state, not a potentially stale debounced localStorage save.
    const payload=serialiseBudget(budget);
    const snapshot=parseBudgetBackup(payload);
    const count=snapshot.sections.length;
    const expenses=snapshot.sections.reduce((n,section)=>n+section.items.length,0);
    const name=(snapshot.title || 'budget').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,50);
    const filename=`ZukiCalc-${name}-${new Date().toISOString().slice(0,10)}.json`;
    saveNow();
    let savedHere=false;
    try{localStorage.setItem(BACKUP_KEY,payload);savedHere=true;}catch{}
    const status=savedHere
      ? 'A separate backup copy is saved in this browser. Download or copy the JSON to keep it outside this device.'
      : 'Your browser did not allow a device backup. Download or copy the JSON now to keep it safe.';
    const dialog=makeDialog('Back up your budget',
      `<p class="dialog-description"><strong>${escapeHtml(snapshot.title||'My budget')}</strong>: ${count} ${count===1?'section':'sections'}, ${expenses} ${expenses===1?'expense':'expenses'}. Your current entries are included.</p><p class="field-hint" role="status">${status}</p><label class="form-field"><span>Backup JSON — can also be selected and copied manually</span><textarea id="backup-json" class="backup-json" readonly spellcheck="false"></textarea></label><p class="field-hint">Browser backups disappear if site data is cleared. A downloaded JSON file can be imported later on any device.</p>`,
      '<button type="button" class="button button-outline" id="backup-copy">Copy JSON</button><button type="button" class="button button-primary" id="backup-download">Save JSON file</button>');
    $('#backup-json',dialog).value=payload;
    $('#backup-download',dialog).onclick=()=>{
      try{downloadFile(payload,filename);toast('Download requested. Check your Downloads folder for the JSON file.');}
      catch(error){toast(`Download failed: ${error.message}. Use Copy JSON instead.`);}
    };
    $('#backup-copy',dialog).onclick=async()=>{
      try{
        if(!navigator.clipboard?.writeText)throw new Error('Clipboard permission unavailable');
        await navigator.clipboard.writeText(payload);
        toast('Complete backup copied. Save this text somewhere safe.');
      }catch{
        const field=$('#backup-json',dialog);field.focus();field.select();
        toast('Copy not permitted. The entire JSON is selected for manual copying.');
      }
    };
  }catch(error){toast(`Backup failed: ${error.message}`);}
}
function requestImport(){
  if(pendingAmounts())return;
  const saved=readSavedBackup();
  if(!saved){chooseBackupFile();return;}
  const count=saved.sections.length;
  const dialog=makeDialog('Restore a budget',
    `<p class="dialog-description">Restore a saved backup from this device, or choose an exported JSON file. Your device backup contains <strong>${escapeHtml(saved.title||'My budget')}</strong> with ${count} ${count===1?'section':'sections'}.</p>`,
    '<button class="button button-outline" type="button" id="import-file-choice">Choose JSON file</button><button class="button button-primary" type="button" id="import-device-choice">Device backup</button>');
  $('#import-file-choice',dialog).onclick=()=>{dialog.close();chooseBackupFile();};
  $('#import-device-choice',dialog).onclick=()=>{dialog.close();offerImport(saved);};
}
function offerImport(imported) {
  const count=imported.sections.length;
  const dialog=makeDialog('Import your budget',`<p class="dialog-description"><strong>${escapeHtml(imported.title || 'Imported budget')}</strong> contains ${count} ${count===1?'section':'sections'} in ${escapeHtml(imported.currency)}. Choose how to bring it into this device.</p><p class="field-hint">Replacing changes this device’s current budget. Download a backup first if you want to keep it.</p>`,`<button type="button" class="button button-outline" id="merge-import" ${imported.currency!==budget.currency?'disabled':''}>Add sections</button><button type="button" class="button button-primary" id="replace-import">Replace budget</button>`);
  if(imported.currency!==budget.currency){const hint=document.createElement('p');hint.className='field-hint';hint.textContent=`Sections can only be added to a budget using the same currency (${budget.currency}).`;$('p.field-hint',dialog).after(hint);}
  $('#merge-import',dialog).onclick=()=>{
    try{budget=validateBudget({...budget,sections:[...budget.sections,...imported.sections]});dialog.close();invalidInputs.clear();storageBlocked=false;recoveredRaw=null;externalBudget=null;hideNotice();render();const saved=saveNow();toast(saved?`${count} ${count===1?'section':'sections'} added.`:'Sections loaded. Download a backup because device saving is unavailable.');}catch(error){toast(error.message);}
  };
  $('#replace-import',dialog).onclick=()=>{
    budget=imported;invalidInputs.clear();storageBlocked=false;recoveredRaw=null;externalBudget=null;hideNotice();dialog.close();render();const saved=saveNow();toast(saved?'Budget imported and saved on this device.':'Budget loaded. Download a backup because device saving is unavailable.');
  };
}
function settingsDialog(focusTitle=false) {
  if(pendingAmounts())return;
  const currencies={PHP:'Philippine peso (₱)',USD:'US dollar ($)',EUR:'Euro (€)',GBP:'British pound (£)',JPY:'Japanese yen (¥)',SGD:'Singapore dollar (S$)',AED:'UAE dirham (AED)'};
  const dialog=makeDialog('Budget settings',`<form id="settings-form"><label class="form-field"><span>Budget name</span><input id="settings-title" maxlength="120" value="${escapeHtml(budget.title)}" required autocomplete="off" /></label><label class="form-field"><span>Currency</span><select id="settings-currency">${Object.entries(currencies).map(([code,label])=>`<option value="${code}" ${budget.currency===code?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label><p class="field-hint">Changes the currency label only. Amounts are not converted.</p></form><div class="settings-footer"><button class="text-button" id="clear-budget" type="button">Clear this budget</button><small>ZukiCalc 1.0</small></div>`,`<button class="button button-outline" type="button" data-cancel>Cancel</button><button class="button button-primary" type="submit" form="settings-form">Save settings</button>`);
  $('#settings-form',dialog).onsubmit=event=>{event.preventDefault();budget.title=$('#settings-title',dialog).value.trim()||'My budget';budget.currency=$('#settings-currency',dialog).value;render();saveNow();dialog.close();toast('Settings saved.');};
  $('#clear-budget',dialog).onclick=()=>confirmAction('Clear this budget?','This removes all sections from this device. Export a backup first if you want to keep them.','Clear budget',()=>{budget=createEmptyBudget();invalidInputs.clear();render();saveNow();toast('Ready for a fresh start.');});
  if(focusTitle){$('#settings-title',dialog).focus();$('#settings-title',dialog).select();}
}
function themePreview(id) {
  const previewWindow = extraClass => `<span class="preview-window ${extraClass}"><span class="preview-topbar"><i></i><i></i><i></i></span><span class="preview-content"><span class="preview-budget"><i></i><b></b><em></em></span><span class="preview-budget"><i></i><b></b><em></em></span></span><span class="preview-total"></span></span>`;
  return `<span class="theme-preview" data-preview-theme="${id}" aria-hidden="true">${id==='automatic'?previewWindow('preview-light')+previewWindow('preview-dark'):previewWindow('')}</span>`;
}
function syncThemePicker() {
  const preference=appearance.getPreference();
  const selected=appearance.options.find(option=>option.id===preference);
  $('#theme-button').title=`Switch theme · ${selected.name}`;
  document.querySelectorAll('.theme-radio').forEach(input=>{input.checked=input.value===preference;});
  const note=$('#theme-note');
  if(note)note.textContent=preference==='automatic'
    ? `Automatic follows your device’s appearance. Currently ${appearance.getResolvedTheme()}.`
    : `${selected.name} is applied to your workspace.`;
}
function themeDialog() {
  const preference=appearance.getPreference();
  const cards=appearance.options.map(option=>`<label class="theme-option"><input class="theme-radio" type="radio" name="appearance" value="${option.id}" ${preference===option.id?'checked':''} /><span class="theme-card">${themePreview(option.id)}<span class="theme-card-footer"><span class="theme-name">${option.name}</span><span class="theme-check" aria-hidden="true"></span></span></span></label>`).join('');
  const dialog=makeDialog('Switch theme',`<p class="dialog-description">Make this space yours. Pick a look to apply it instantly.</p><fieldset class="theme-options"><legend class="sr-only">Choose an appearance</legend>${cards}</fieldset><p class="theme-dialog-note" id="theme-note" role="status" aria-live="polite"></p>`,'','theme-dialog');
  dialog.querySelectorAll('.theme-radio').forEach(input=>input.addEventListener('change',()=>{
    if(!input.checked)return;
    if(!appearance.setPreference(input.value))$('#theme-note').textContent='Theme applied for now. This browser couldn’t save your choice.';
  }));
  syncThemePicker();
  const selected=$('.theme-radio:checked',dialog);
  selected?.focus({preventScroll:true});
  selected?.closest('.theme-option').scrollIntoView({block:'nearest',behavior:'instant'});
}
function installHelp() {
  if(pendingInstall){const prompt=pendingInstall;pendingInstall=null;prompt.prompt();prompt.userChoice.then(result=>{if(result.outcome==='accepted')toast('ZukiCalc is ready for your home screen.');}).catch(()=>{});return;}
  const apple=/iphone|ipad|ipod/i.test(navigator.userAgent);
  makeDialog('Keep ZukiCalc close',`<p class="dialog-description">Install it for a full-screen workspace that opens from your home screen and works offline after your first visit.</p><ol class="install-steps">${apple?'<li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose <strong>Add to Home Screen</strong>.</li>':'<li>Open this page in Chrome or Edge.</li><li>Open the browser menu or the install icon in the address bar.</li><li>Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>'}</ol><p class="field-hint">If the install option is not available yet, finish loading the app and try again.</p>`,`<button class="button button-primary" type="button" data-cancel>Got it</button>`);
}

$('#sections').addEventListener('input',event=>{
  const input=event.target;
  if(!input.matches('[data-edit]'))return;
  const section=sectionFromElement(input);if(!section)return;
  const item=section.items.find(item=>item.id===input.closest('[data-item]')?.dataset.item);
  const kind=input.dataset.edit;
  if(kind.endsWith('name')){
    if(kind==='section-name'){
      section.name=input.value;
      const card=input.closest('[data-section]'), name=section.name || 'Untitled section';
      card.setAttribute('aria-label',name);
      $('[data-action="menu"]',card).setAttribute('aria-label',`Options for ${name}`);
      $('[data-edit="section-amount"]',card).setAttribute('aria-label',`Starting amount for ${name}`);
      section.items.forEach(item=>{const row=card.querySelector(`[data-item="${CSS.escape(item.id)}"]`);$('[data-edit="item-amount"]',row)?.setAttribute('aria-label',`Amount for ${item.name || 'expense'} in ${name}`);});
    }else if(item){
      item.name=input.value;
      const row=input.closest('[data-item]');
      $('[data-edit="item-amount"]',row).setAttribute('aria-label',`Amount for ${item.name || 'expense'} in ${section.name || 'section'}`);
      $('[data-action="remove-item"]',row).setAttribute('aria-label',`Remove ${item.name || 'expense'}`);
    }
    queueSave();return;
  }
  const parsed=parseMoney(input.value), key=inputKey(input);
  if(parsed.valid){
    if(kind==='section-amount')section.amount=parsed.cents;
    else if(item)item.amount=parsed.cents;
    invalidInputs.delete(key);input.classList.remove('invalid');input.removeAttribute('aria-invalid');
  }else{invalidInputs.set(key,parsed.error);input.classList.add('invalid');input.setAttribute('aria-invalid','true');}
  updateTotals();queueSave();
});
$('#sections').addEventListener('focusout',event=>{
  const input=event.target;
  if(!input.matches('[data-edit$="amount"]'))return;
  const parsed=parseMoney(input.value);if(parsed.valid)input.value=decimal(parsed.cents);
});
$('#sections').addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const section=sectionFromElement(button);if(!section)return;
  const index=budget.sections.indexOf(section);
  if(button.dataset.action==='menu'){
    const panel=button.nextElementSibling;const open=panel.hidden;closeMenus();panel.hidden=!open;button.setAttribute('aria-expanded',String(open));return;
  }
  closeMenus();
  if(button.dataset.action==='remove-item'){
    const id=button.closest('[data-item]').dataset.item;const itemIndex=section.items.findIndex(item=>item.id===id);const [removed]=section.items.splice(itemIndex,1);
    invalidInputs.delete(`${section.id}/item/${id}`);
    // Removing a row must not discard invalid drafts in other rows.
    const card=button.closest('[data-section]');button.closest('[data-item]').remove();
    if(!section.items.length){const empty=document.createElement('p');empty.className='no-expenses';empty.textContent='Add the things you’re setting money aside for.';$('.expense-list',card).after(empty);}
    updateTotals();queueSave();
    toast('Expense removed.','Undo',()=>{if(pendingAmounts())return;const target=budget.sections.find(s=>s.id===section.id);if(!target||target.items.length>=200)return;target.items.splice(itemIndex,0,removed);render();saveNow();});return;
  }
  if(pendingAmounts())return;
  if(button.dataset.action==='add-item'){
    if(section.items.length>=200){toast('Each section can have up to 200 expenses.');return;}
    const item=createItem();section.items.push(item);render();saveNow();const row=document.querySelector(`[data-item="${CSS.escape(item.id)}"]`);$('.expense-name',row)?.focus();
  }else if(button.dataset.action==='duplicate'){
    if(budget.sections.length>=100){toast('You can keep up to 100 sections in one budget.');return;}
    const copy={...section,id:createId(),name:`${section.name || 'Untitled section'} copy`.slice(0,120),items:section.items.map(item=>({...item,id:createId()}))};budget.sections.splice(index+1,0,copy);render();saveNow();toast('Section duplicated.');
  }else if(button.dataset.action==='move-up'&&index>0){
    [budget.sections[index-1],budget.sections[index]]=[budget.sections[index],budget.sections[index-1]];render();saveNow();
  }else if(button.dataset.action==='move-down'&&index<budget.sections.length-1){
    [budget.sections[index],budget.sections[index+1]]=[budget.sections[index+1],budget.sections[index]];render();saveNow();
  }else if(button.dataset.action==='delete-section'){
    confirmAction('Delete this section?',`“${section.name || 'Untitled section'}” and its ${section.items.length} expenses will be removed. Other sections stay as they are.`,'Delete section',()=>{budget.sections.splice(index,1);render();saveNow();toast('Section deleted.','Undo',()=>{if(pendingAmounts()||budget.sections.length>=100)return;budget.sections.splice(index,0,section);render();saveNow();});});
  }
});
document.addEventListener('click',event=>{if(!event.target.closest('.card-menu'))closeMenus();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeMenus();});
$('#add-section').onclick=addSectionDialog;
$('#first-section').onclick=addSectionDialog;
$('#try-demo').onclick=()=>{budget=createDemoBudget();render();saveNow();toast('Example budget loaded. Change anything to try it.');};
$('#settings-button').onclick=()=>settingsDialog();
$('#edit-title').onclick=()=>settingsDialog(true);
$('#export-button').onclick=exportBackup;
$('#import-button').onclick=requestImport;
$('#import-file').onchange=async event=>{
  const file=event.target.files?.[0];if(!file)return;
  if(file.size>10_000_000){toast('Choose a backup smaller than 10 MB.');return;}
  try{offerImport(parseBudgetBackup(await file.text()));}catch(error){toast(error.message);}
};
$('#theme-button').onclick=themeDialog;
window.addEventListener('zukicalc:themechange',syncThemePicker);
$('#install-button').onclick=installHelp;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pendingInstall=event;});
window.addEventListener('appinstalled',()=>{$('#install-button').hidden=true;pendingInstall=null;});
window.addEventListener('pagehide',()=>saveNow());
window.addEventListener('beforeunload',event=>{if(invalidInputs.size){event.preventDefault();event.returnValue='';}});
window.addEventListener('online',()=>{if(!storageBlocked)saveNow();});
window.addEventListener('offline',()=>{if(!storageBlocked)saveNow();});
window.addEventListener('storage',event=>{
  if(event.key!==STORAGE_KEY||!event.newValue)return;
  try{externalBudget=parseBudgetBackup(event.newValue);clearTimeout(saveTimer);storageBlocked=true;showNotice('Your budget changed in another tab. Load the latest copy before making more changes.','Load latest',()=>{budget=externalBudget;externalBudget=null;invalidInputs.clear();storageBlocked=false;render();hideNotice();updateSaveStatus('Saved on this device');});updateSaveStatus('A newer copy is available',true);}catch{}
});

hydrateIcons();syncThemePicker();render();
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('#install-button').hidden=true;
if(storageBlocked){
  updateSaveStatus('Storage needs attention',true);
  if(recoveredRaw){showNotice('The saved budget couldn’t be opened. Download a recovery copy before starting again.','Recover budget',()=>{downloadFile(recoveredRaw,'ZukiCalc-recovery.json');confirmAction('Start a fresh budget?','A recovery file has been downloaded. Starting again replaces the unreadable budget stored on this device.','Start fresh',()=>{recoveredRaw=null;storageBlocked=false;invalidInputs.clear();budget=createEmptyBudget();render();saveNow();hideNotice();},false);},true);}
  else showNotice('Device storage is unavailable. You can still calculate, but download a backup before closing.','Download backup',exportBackup,true);
}

if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(registration=>{
    const offerUpdate=worker=>{
      if(!worker)return;waitingWorker=worker;
      // Storage recovery and cross-tab notices take priority over an update.
      if(storageBlocked)return;
      showNotice('A fresh version of ZukiCalc is ready. Your saved budget will stay right here.','Update app',()=>{if(pendingAmounts()||!saveNow())return;applyingUpdate=true;waitingWorker.postMessage({type:'SKIP_WAITING'});});
    };
    if(registration.waiting)offerUpdate(registration.waiting);
    registration.addEventListener('updatefound',()=>{const worker=registration.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)offerUpdate(worker);});});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')registration.update().catch(()=>{});});
  }).catch(()=>{ /* The online calculator remains usable if offline installation is unavailable. */ });
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applyingUpdate)location.reload();});
}
