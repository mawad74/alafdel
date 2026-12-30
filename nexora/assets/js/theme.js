/* NEXORA shared theme + date range controls.
 * Theme choice is shared across NEXORA pages on the same browser.
 * Date range controls keep the original input IDs/values so existing filters remain unchanged.
 */
(() => {
  'use strict';
  const STORAGE_KEY = 'nexora-theme-preference';
  let activeRangePickerClose = null;
  const validTheme = (value) => value === 'light' ? 'light' : 'dark';
  const getStoredTheme = () => {
    try { return validTheme(localStorage.getItem(STORAGE_KEY)); }
    catch (_) { return 'dark'; }
  };
  const applyTheme = (theme, persist = false) => {
    const selected = validTheme(theme);
    document.documentElement.dataset.theme = selected;
    document.documentElement.style.colorScheme = selected;
    const meta = document.querySelector('meta[name="theme-color"]');
<<<<<<< HEAD
    if (meta) meta.setAttribute('content', selected === 'light' ? '#e9eeeb' : '#08111f');
    document.querySelectorAll('[data-theme-logo-light][data-theme-logo-dark]').forEach((image) => {
      const nextSource = selected === 'light' ? image.dataset.themeLogoLight : image.dataset.themeLogoDark;
      if (nextSource && image.getAttribute('src') !== nextSource) image.setAttribute('src', nextSource);
    });
=======
    if (meta) meta.setAttribute('content', selected === 'light' ? '#f4f7fc' : '#08111f');
>>>>>>> a1e974b89ff0cf5e41d5de6d6d70e2a7f9ce0d08
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      const nextTheme = selected === 'dark' ? 'light' : 'dark';
      const label = nextTheme === 'light' ? 'الوضع النهاري' : 'الوضع الليلي';
      const symbol = nextTheme === 'light' ? '☀' : '☾';
      const icon = button.querySelector('.theme-toggle-symbol');
      const text = button.querySelector('.theme-toggle-label');
      if (icon) icon.textContent = symbol;
      if (text) text.textContent = label;
      button.setAttribute('aria-label', `التبديل إلى ${label}`);
      button.setAttribute('title', `التبديل إلى ${label}`);
      button.setAttribute('aria-pressed', String(selected === 'light'));
    });
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, selected); } catch (_) { /* Storage may be blocked. */ }
    }
  };

  applyTheme(getStoredTheme(), false);

  const pad = (number) => String(number).padStart(2, '0');
  const toKey = (date) => `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
  const fromKey = (key) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '')) return null;
    const [year, month, day] = key.split('-').map(Number);
    const date = new Date(year, month-1, day);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const shiftDays = (date, amount) => {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    next.setDate(next.getDate()+amount);
    return next;
  };
  const arabicDate = (key) => {
    const date = fromKey(key);
    if (!date) return '';
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {day:'numeric', month:'short', year:'numeric'}).format(date);
  };
  const fireChange = (input) => input.dispatchEvent(new Event('change', {bubbles:true}));

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function buildRangePicker(fromId, toId, title) {
    const fromInput = document.getElementById(fromId);
    const toInput = document.getElementById(toId);
    if (!fromInput || !toInput || fromInput.dataset.nxRangeBound === 'true') return;

    const isDashboard = fromId === 'globalDateFrom';
    const sourceFrom = fromInput.closest('.global-filter-field') || fromInput.closest('label') || fromInput.parentElement;
    const sourceTo = toInput.closest('.global-filter-field') || toInput.closest('label') || toInput.parentElement;
    if (!sourceFrom || !sourceTo || sourceFrom === sourceTo) return;

    const root = makeEl('div', `nx-date-range${isDashboard ? ' global-filter-field nx-date-range-global' : ' nx-date-range-admin'}`);
    const caption = makeEl('label', 'nx-date-range-caption', title);
    const trigger = makeEl('button', 'nx-date-range-trigger');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    const triggerCopy = makeEl('span', 'nx-date-range-copy');
    const triggerTop = makeEl('span', 'nx-date-range-kicker', 'الفترة الزمنية');
    const triggerValue = makeEl('strong', 'nx-date-range-value', 'كل الفترات');
    triggerCopy.append(triggerTop, triggerValue);
    const triggerIcon = makeEl('span', 'nx-date-range-icon');
    triggerIcon.setAttribute('aria-hidden','true');
    triggerIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M7.5 3v4M16.5 3v4M4 9.5h16M8 13h2m4 0h2m-8 4h2m4 0h2"/></svg>';
    trigger.append(triggerCopy, triggerIcon);

    const pop = makeEl('div', 'nx-date-range-popover');
    pop.hidden = true;
    pop.setAttribute('role','dialog');
    pop.setAttribute('aria-label','اختيار الفترة الزمنية');
    const popHead = makeEl('div','nx-calendar-head');
    const prev = makeEl('button','nx-calendar-nav','›'); prev.type='button'; prev.setAttribute('aria-label','الشهر السابق');
    const monthTitle = makeEl('strong','nx-calendar-month','');
    const next = makeEl('button','nx-calendar-nav','‹'); next.type='button'; next.setAttribute('aria-label','الشهر التالي');
    popHead.append(prev,monthTitle,next);
    const weekdayRow = makeEl('div','nx-calendar-weekdays');
    const weekdays = [];
    // Sunday-first, matching the normal Arabic calendar convention.
    for (let day=0; day<7; day++) {
      const date = new Date(2024,0,7+day);
      weekdays.push(new Intl.DateTimeFormat('ar-EG',{weekday:'short'}).format(date));
    }
    weekdays.forEach((day)=>weekdayRow.append(makeEl('span','',day)));
    const grid = makeEl('div','nx-calendar-days');
    const hint = makeEl('div','nx-calendar-hint','اختر تاريخ البداية ثم تاريخ النهاية');
    const presets = makeEl('div','nx-calendar-presets');
    const presetDefinitions = [
      ['اليوم', (today)=>[today,today]],
      ['آخر 7 أيام', (today)=>[shiftDays(today,-6),today]],
      ['آخر 30 يومًا', (today)=>[shiftDays(today,-29),today]],
      ['هذا الشهر', (today)=>[new Date(today.getFullYear(),today.getMonth(),1),today]],
      ['الشهر الماضي', (today)=>[new Date(today.getFullYear(),today.getMonth()-1,1),new Date(today.getFullYear(),today.getMonth(),0)]]
    ];
    const clear = makeEl('button','nx-calendar-clear','مسح الفترة'); clear.type='button';
    const close = makeEl('button','nx-calendar-close','إغلاق'); close.type='button';
    const footer = makeEl('div','nx-calendar-footer'); footer.append(clear,close);
    pop.append(popHead,weekdayRow,grid,hint,presets,footer);
    root.append(caption,trigger,pop);

    // Keep the source inputs in the DOM for legacy business logic, but hide their visual wrappers.
    sourceFrom.classList.add('nx-date-source-hidden');
    sourceTo.classList.add('nx-date-source-hidden');
    sourceFrom.before(root);
    fromInput.dataset.nxRangeBound = 'true';
    toInput.dataset.nxRangeBound = 'true';

    let viewDate = fromKey(fromInput.value) || fromKey(toInput.value) || new Date();
    let selectingStart = false;
    let range = {from:fromInput.value || '', to:toInput.value || ''};

    function updateLabel() {
      const a = range.from, b = range.to;
      if (a && b) triggerValue.textContent = `${arabicDate(a)}  —  ${arabicDate(b)}`;
      else if (a) triggerValue.textContent = `${arabicDate(a)}  —  اختر النهاية`;
      else triggerValue.textContent = 'كل الفترات';
      trigger.setAttribute('aria-label', a && b ? `الفترة من ${arabicDate(a)} إلى ${arabicDate(b)}` : 'اختيار الفترة الزمنية');
      hint.textContent = a && !b ? `البداية: ${arabicDate(a)} — اختر تاريخ النهاية` : 'اختر تاريخ البداية ثم تاريخ النهاية';
    }
    function syncRange(emit=true) {
      fromInput.value = range.from;
      toInput.value = range.to;
      updateLabel();
      if (emit) { fireChange(fromInput); fireChange(toInput); }
    }
    function closePopover() {
      pop.hidden = true;
      root.classList.remove('is-open');
      trigger.setAttribute('aria-expanded','false');
<<<<<<< HEAD
      if (activeRangePickerClose === closePopover) activeRangePickerClose = null;
    }
    function openPopover() {
      if (activeRangePickerClose && activeRangePickerClose !== closePopover) activeRangePickerClose();
      activeRangePickerClose = closePopover;
=======
    }
    function openPopover() {
>>>>>>> a1e974b89ff0cf5e41d5de6d6d70e2a7f9ce0d08
      viewDate = fromKey(range.from) || fromKey(range.to) || new Date();
      viewDate = new Date(viewDate.getFullYear(),viewDate.getMonth(),1);
      pop.hidden = false;
      root.classList.add('is-open');
      trigger.setAttribute('aria-expanded','true');
      renderCalendar();
    }
    function chooseDate(key) {
      if (!range.from || (range.from && range.to)) {
        range = {from:key,to:''};
        selectingStart = true;
      } else if (key < range.from) {
        range = {from:key,to:''};
        selectingStart = true;
      } else {
        range.to = key;
        selectingStart = false;
        syncRange(true);
        closePopover();
      }
      updateLabel();
      renderCalendar();
    }
    function renderCalendar() {
      monthTitle.textContent = new Intl.DateTimeFormat('ar-EG',{month:'long',year:'numeric'}).format(viewDate);
      grid.replaceChildren();
      const first = new Date(viewDate.getFullYear(),viewDate.getMonth(),1);
      const startOffset = first.getDay();
      const start = new Date(first.getFullYear(),first.getMonth(),1-startOffset);
      for (let index=0; index<42; index++) {
        const date = new Date(start.getFullYear(),start.getMonth(),start.getDate()+index);
        const key = toKey(date);
        const day = makeEl('button','nx-calendar-day',String(date.getDate()));
        day.type='button';
        day.dataset.date=key;
        if (date.getMonth() !== viewDate.getMonth()) day.classList.add('is-outside');
        if (key === toKey(todayForPicker())) day.classList.add('is-today');
        const maxKey = fromInput.max || toInput.max || '';
        if (maxKey && key > maxKey) { day.disabled = true; day.classList.add('is-disabled'); }
        if (range.from && key === range.from) day.classList.add('is-range-start','is-selected');
        if (range.to && key === range.to) day.classList.add('is-range-end','is-selected');
        if (range.from && range.to && key > range.from && key < range.to) day.classList.add('is-in-range');
        if (range.from && !range.to && key === range.from) day.classList.add('is-pending-start');
        day.addEventListener('click',()=>chooseDate(key));
        grid.append(day);
      }
    }
    function todayForPicker() {
      const zone = isDashboard ? 'Asia/Riyadh' : 'Africa/Cairo';
      const parts = new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
      const values = Object.fromEntries(parts.map((part)=>[part.type,part.value]));
      return fromKey(`${values.year}-${values.month}-${values.day}`) || new Date();
    }
    function setPreset(getRange) {
      const today = todayForPicker();
      const [start,end] = getRange(today);
      range = {from:toKey(start),to:toKey(end)};
      syncRange(true);
      closePopover();
    }
    presetDefinitions.forEach(([label,fn])=>{
      const button=makeEl('button','nx-calendar-preset',label); button.type='button';
      button.addEventListener('click',()=>setPreset(fn));
      presets.append(button);
    });

    trigger.addEventListener('click',()=>pop.hidden ? openPopover() : closePopover());
    prev.addEventListener('click',()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1);renderCalendar();});
    next.addEventListener('click',()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()+1,1);renderCalendar();});
    clear.addEventListener('click',()=>{range={from:'',to:''};syncRange(true);closePopover();});
    close.addEventListener('click',closePopover);
    [fromInput,toInput].forEach((input)=>input.addEventListener('change',()=>{
      range={from:fromInput.value||'',to:toInput.value||''};
      if (range.from) viewDate=fromKey(range.from);
      updateLabel();
    }));
    document.addEventListener('pointerdown',(event)=>{if(!root.contains(event.target))closePopover();});
    document.addEventListener('keydown',(event)=>{if(event.key==='Escape'&&!pop.hidden)closePopover();});
    updateLabel();
  }

  function initRangePickers() {
    buildRangePicker('globalDateFrom','globalDateTo','الفترة الزمنية');
    buildRangePicker('workspaceAdminFrom','workspaceAdminTo','تاريخ الإنشاء');
    buildRangePicker('auditAdminFrom','auditAdminTo','تاريخ التعديل');
  }
  function bindToggles() {
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      if (button.dataset.themeBound === 'true') return;
      button.dataset.themeBound = 'true';
      button.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme || 'dark';
        applyTheme(current === 'dark' ? 'light' : 'dark', true);
      });
    });
    applyTheme(document.documentElement.dataset.theme || 'dark', false);
  }

  const init = () => { bindToggles(); initRangePickers(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) applyTheme(event.newValue, false);
  });
})();
