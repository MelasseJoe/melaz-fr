import {escapeHTML as e, dateLabel, validDate} from './core.mjs?v=20261112-editions-2';

const months = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const iso = date => `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
const asDate = value => new Date(value+'T12:00:00Z');

export function dateField(value) {
  return `<div class="cl-label cl-reading-date"><span>Dernière page tournée le</span><input type="hidden" name="date" value="${e(value)}"><button type="button" class="cl-date-trigger" aria-label="Modifier la date de fin, ${e(dateLabel(value))}" aria-haspopup="dialog" aria-expanded="false" aria-controls="library-date-calendar" popovertarget="library-date-calendar"><span class="cl-date-text">${e(dateLabel(value))}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button><dialog class="cl-calendar" id="library-date-calendar" popover="auto" aria-labelledby="library-date-title"><div class="cl-calendar-title"><span id="library-date-title">Fin de lecture</span><button type="button" class="cl-calendar-close" aria-label="Fermer le calendrier">×</button></div><div class="cl-calendar-nav"><button type="button" class="cl-calendar-prev" aria-label="Mois précédent">‹</button><div class="cl-calendar-period"><select class="cl-calendar-month" aria-label="Mois">${months.map((month,i)=>`<option value="${i}">${month}</option>`).join('')}</select><select class="cl-calendar-year" aria-label="Année"></select></div><button type="button" class="cl-calendar-next" aria-label="Mois suivant">›</button></div><div class="cl-calendar-weekdays" aria-hidden="true"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div><div class="cl-calendar-days" role="group" aria-label="Jour de fin de lecture"></div><button type="button" class="cl-calendar-today">Aujourd’hui</button></dialog></div>`;
}

export function wireDatePicker(form, today) {
  const field = form.querySelector('.cl-reading-date');
  const trigger = field.querySelector('.cl-date-trigger');
  const panel = field.querySelector('.cl-calendar');
  const input = form.elements.date;
  const monthSelect = panel.querySelector('.cl-calendar-month');
  const yearSelect = panel.querySelector('.cl-calendar-year');
  const days = panel.querySelector('.cl-calendar-days');
  const limit = asDate(today);
  const nativePopover = typeof panel.showPopover === 'function';
  let visible = asDate(input.value), focused = input.value, listeners = null;
  yearSelect.replaceChildren(...Array.from({length:limit.getUTCFullYear()-1899}, (_,i)=>new Option(String(limit.getUTCFullYear()-i),String(limit.getUTCFullYear()-i))));

  const isOpen = () => nativePopover ? panel.matches(':popover-open') : panel.open;
  function position() {
    const rect = trigger.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, innerWidth-box.width-12));
    const below = rect.bottom+8;
    const top = below+box.height <= innerHeight-12 ? below : Math.max(12, rect.top-box.height-8);
    Object.assign(panel.style,{left:left+'px',top:top+'px'});
  }
  function render() {
    const year = visible.getUTCFullYear(), month = visible.getUTCMonth();
    yearSelect.value=String(year); monthSelect.value=String(month);
    for (const option of monthSelect.options) option.disabled=year===limit.getUTCFullYear() && Number(option.value)>limit.getUTCMonth();
    panel.querySelector('.cl-calendar-prev').disabled=year===1900 && month===0;
    panel.querySelector('.cl-calendar-next').disabled=year===limit.getUTCFullYear() && month===limit.getUTCMonth();
    days.setAttribute('aria-label',`${months[month]} ${year}, choisir le jour de fin de lecture`);
    const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;
    const count=new Date(Date.UTC(year,month+1,0)).getUTCDate();
    days.replaceChildren();
    for(let i=0;i<42;i++) {
      const day=i-offset+1;
      if(day<1 || day>count) {days.append(document.createElement('span'));continue;}
      const value=iso(new Date(Date.UTC(year,month,day,12)));
      const button=document.createElement('button');
      button.type='button';button.textContent=day;button.dataset.day=value;
      button.disabled=!validDate(value,today);
      button.tabIndex=value===focused ? 0 : -1;
      button.setAttribute('aria-label',dateLabel(value));
      button.setAttribute('aria-pressed',String(value===input.value));
      if(value===today)button.setAttribute('aria-current','date');
      days.append(button);
    }
    if(!days.querySelector('button[tabindex="0"]')) {
      const first=days.querySelector('button:not(:disabled)');
      if(first) {first.tabIndex=0;focused=first.dataset.day;}
    }
  }
  function close(restoreFocus=true) {
    if(!isOpen())return;
    if(nativePopover)panel.hidePopover();else panel.close();
    listeners?.abort();trigger.setAttribute('aria-expanded','false');
    if(restoreFocus && trigger.isConnected)trigger.focus({preventScroll:true});
  }
  function open() {
    focused=input.value;visible=asDate(input.value);render();
    if(nativePopover)panel.showPopover({source:trigger});else panel.showModal();
    trigger.setAttribute('aria-expanded','true');position();
    days.querySelector('button[tabindex="0"]')?.focus({preventScroll:true});
    listeners?.abort();listeners=new AbortController();
    const signal=listeners.signal;
    window.addEventListener('resize',position,{signal});
    window.addEventListener('scroll',position,{capture:true,passive:true,signal});
    document.addEventListener('pointerdown',event=>{
      if(!field.contains(event.target))close(false);
    },{signal});
  }
  function choose(value) {
    if(!validDate(value,today))return;
    const changed=input.value!==value;
    input.value=value;
    trigger.querySelector('.cl-date-text').textContent=dateLabel(value);
    trigger.setAttribute('aria-label',`Modifier la date de fin, ${dateLabel(value)}`);
    close();
    if(changed)input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function changeMonth(delta) {
    const next=new Date(Date.UTC(visible.getUTCFullYear(),visible.getUTCMonth()+delta,1,12));
    if(next.getUTCFullYear()<1900 || iso(next).slice(0,7)>today.slice(0,7))return;
    visible=next;render();position();
  }
  trigger.addEventListener('click',event=>{event.preventDefault();isOpen()?close():open();});
  panel.querySelector('.cl-calendar-close').addEventListener('click',()=>close());
  panel.querySelector('.cl-calendar-prev').addEventListener('click',()=>changeMonth(-1));
  panel.querySelector('.cl-calendar-next').addEventListener('click',()=>changeMonth(1));
  panel.querySelector('.cl-calendar-today').addEventListener('click',()=>choose(today));
  [monthSelect,yearSelect].forEach(select=>select.addEventListener('change',()=>{
    let month=Number(monthSelect.value),year=Number(yearSelect.value);
    if(year===limit.getUTCFullYear())month=Math.min(month,limit.getUTCMonth());
    visible=new Date(Date.UTC(year,month,1,12));render();position();
  }));
  days.addEventListener('click',event=>{
    const button=event.target.closest('button[data-day]');
    if(button && !button.disabled)choose(button.dataset.day);
  });
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape') {event.preventDefault();close();return;}
    const button=event.target.closest('button[data-day]');
    if(!button)return;
    const target=asDate(button.dataset.day);
    const weekday=(target.getUTCDay()+6)%7;
    const steps={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-weekday,End:6-weekday};
    if(event.key in steps)target.setUTCDate(target.getUTCDate()+steps[event.key]);
    else if(event.key==='PageUp'||event.key==='PageDown') {
      const original=target.getUTCDate();target.setUTCDate(1);
      target.setUTCMonth(target.getUTCMonth()+(event.key==='PageUp'?-1:1)*(event.shiftKey?12:1));
      const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
      target.setUTCDate(Math.min(original,last));
    } else return;
    event.preventDefault();
    const value=iso(target);
    if(!validDate(value,today))return;
    focused=value;visible=target;render();position();
    days.querySelector(`button[data-day="${value}"]`)?.focus({preventScroll:true});
  });
  panel.addEventListener('toggle',event=>{
    if(event.newState==='closed') {listeners?.abort();trigger.setAttribute('aria-expanded','false');}
  });
  panel.addEventListener('cancel',event=>{event.preventDefault();close();});
}
