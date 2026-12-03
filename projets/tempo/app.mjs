import { dateWindow, calendarWindow, countSportDays, mondayFor, validDate, bridgeDays, seriesSummary, iso, utcDate } from './core.mjs';
import { TempoStore } from './store.mjs?v=20261018-auth-1';
import { installWeekFeedback, prepareWeekSound } from './week-feedback.mjs?v=20261203-validation-4';

(() => {
 const root=document.getElementById('tempo-app');
 const now=new Date();
 const parisParts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Paris'}).formatToParts(now).map(p=>[p.type,p.value]));
 let {end,start,yearEnd,days}=dateWindow(parisParts.year+'-'+parisParts.month+'-'+parisParts.day);
 let selectedPeriod='recent';
 const dayMS=86400000;
 const store=new TempoStore();
 let active=new Set(),ready=false,mutating=false,syncGeneration=0,syncInFlight=false;
 const networkStatus=(message,retry=false)=>{const box=root.querySelector('.sync-status');if(!box)return;box.hidden=!message;box.querySelector('span').textContent=message;box.querySelector('button').hidden=!retry;};
 const minimumDate='2000-01-01';
 const dateFormat=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const format=d=>dateFormat.format(d);
 const monthFormat=new Intl.DateTimeFormat('fr-FR',{month:'long',timeZone:'UTC'});
 const weekdays=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
 const monthNames=['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'];
 const palettes=[{"name": "Objets graphiques", "theme": "dark", "colors": {"bg": "#171d1c", "panel": "#222c29", "ink": "#edf6f1", "muted": "#acbeb4", "line": "#35483f", "empty": "#222c29", "active": "#8de0bb", "accent": "#8de0bb", "accent-ink": "#17221d"}, "mix": 23, "marker": "space", "insight": 2}];
 const configs=palettes.map(p=>({...p,cls:'tempo',brand:'tempo',title:'On tombe, on réessaye.',subtitle:'La semaine devant toi. L’année en perspective.',layout:'week',chart:'months'}));
 const yearMarkup=`
  <div class="year-panel">
   <nav class="period-nav" aria-label="Choisir une période"></nav>
   <div class="period-heading">
    <div class="period-summary" aria-live="polite"><span class="period-label">13 mois glissants</span><span class="period-total"></span></div>
    <button type="button" class="date-editor-open" aria-haspopup="dialog" disabled>Modifier une date</button>
   </div>
   <ul class="calendar-legend" aria-label="Légende">
    <li class="legend-sport">Sport</li>
    <li class="legend-rest">Repos dans la série</li>
    <li>Sans séance</li>
   </ul>
   <canvas class="heatmap" role="img" aria-label="Calendrier de treize mois glissants"></canvas>
   <dialog class="date-editor" aria-label="Calendrier des séances">
     <fieldset class="date-picker">
      <legend class="message">Choisir une date</legend>
      <div class="date-picker-nav">
       <button type="button" class="date-picker-prev" aria-label="Mois précédent">‹</button>
       <label class="date-picker-select"><select name="month" aria-label="Mois"></select></label>
       <label class="date-picker-select"><select name="year" aria-label="Année"></select></label>
       <button type="button" class="date-picker-next" aria-label="Mois suivant">›</button>
      </div>
      <p class="message date-picker-month" role="status" id="date-picker-month"></p>
      <table class="date-picker-grid" role="grid" aria-labelledby="date-picker-month">
       <thead><tr>${weekdays.map(day=>'<th scope="col">'+day+'</th>').join('')}</tr></thead>
       <tbody></tbody>
      </table>
     </fieldset>
     <p class="date-editor-error" role="alert" hidden></p>
     <button type="button" class="date-editor-close">Fermer</button>
   </dialog>
  </div>`;
 const insightsMarkup=`
  <div class="insights" aria-label="Ton rythme en deux regards">
   <article class="insight pulse" aria-label="Activité sur 28 jours">
    <div class="activity-ring">
     <canvas class="insight-canvas" data-insight-chart="pulse" aria-hidden="true"></canvas>
     <div class="activity-reading"><b class="activity-count">—</b><span class="activity-label">jours de sport sur 28</span></div>
    </div>
    <p class="activity-dates"></p>
   </article>
   <article class="insight thread" aria-label="Le fil">
    <div class="insight-copy">
     <div class="insight-value" data-insight-value="thread"></div>
     <p class="insight-detail" data-insight-detail="thread"></p>
    </div>
    <div class="insight-visual">
     <canvas class="insight-canvas" data-insight-chart="thread" role="img" aria-label="Le fil"></canvas>
     <div class="insight-caption" data-insight-caption="thread"></div>
    </div>
   </article>
  </div>`;

 const views=[];
 root.querySelectorAll('section').forEach((section,index)=>{
  const config=configs[index];
  const page=document.createElement('div');page.className='fit '+config.cls;page.setAttribute('aria-label',config.name+' — Tempo');section.append(page);page.style.colorScheme=config.theme;Object.entries(config.colors).forEach(([key,value])=>page.style.setProperty('--'+key,value));page.style.setProperty('--bridge','color-mix(in srgb,var(--active) '+config.mix+'%,var(--empty))');
  const body='<div class="week-heading"><h2 id="tempo-week-title">Cette semaine</h2><span class="week-total"></span></div><div class="week-days" role="group" aria-labelledby="tempo-week-title"></div>'+yearMarkup;
  page.innerHTML='<div class="screen-content"><div class="intro"><div><h1>'+config.title+'</h1></div></div><div class="sync-status" role="status" aria-live="polite"><span>Chargement de tes séances…</span><button type="button" hidden>Réessayer</button></div>'+body+insightsMarkup+'<span class="message tempo-save-status" role="status"></span></div>';
  const canvas=page.querySelector('.heatmap'),ctx=canvas.getContext('2d');
  const week=page.querySelector('.week-days');
  const weekFeedback=installWeekFeedback(page,page.querySelector('.week-total'));
  const activityCount=page.querySelector('.activity-count');
  const activityLabel=page.querySelector('.activity-label');
  const activityDates=page.querySelector('.activity-dates');
  const editButton=page.querySelector('.date-editor-open');
  const editor=page.querySelector('.date-editor');
  const picker=editor.querySelector('.date-picker');
  const pickerDays=picker.querySelector('tbody');
  const pickerMonth=picker.querySelector('[name="month"]');
  const pickerYear=picker.querySelector('[name="year"]');
  const pickerPrev=picker.querySelector('.date-picker-prev');
  const pickerNext=picker.querySelector('.date-picker-next');
  const pickerMonthLabel=picker.querySelector('.date-picker-month');
  const editError=editor.querySelector('.date-editor-error');
  const editClose=editor.querySelector('.date-editor-close');
  let focusedDate;
  const probes={};['ink','muted','empty','active','bridge','line','accent-ink','bg'].forEach(token=>{const p=document.createElement('span');p.className='probe';p.style.background='var(--'+token+')';page.append(p);probes[token]=p;});
  page.dataset.marker=config.marker;page.dataset.insight=config.insight;
  const state={background:config.colors.bg,squares:config.colors.active,radius:config.cls==='pause'?6:config.cls==='swiss'||config.cls==='sprint'||config.cls==='bloc'||config.cls==='atlas'?1:3,hits:[]};
  const colours=()=>Object.fromEntries(Object.entries(probes).map(([k,p])=>[k,getComputedStyle(p).backgroundColor]));
  const shortDate=d=>new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:'UTC',...(d.getUTCFullYear()!==end.getUTCFullYear()?{year:'numeric'}:{})}).format(d);
  const sportLabel=n=>n===1?'jour de sport':'jours de sport';
  const totalLabel=n=>n===1?'jour au total':'jours au total';
  const drawInsights=()=>{
   const ordered=[...active].filter(k=>k<=iso(end)).sort();
   if(!ready){page.querySelectorAll('.insight-value').forEach(el=>el.textContent='—');page.querySelectorAll('.insight-detail,.insight-caption').forEach(el=>el.textContent='');return;}
   const recentStart=new Date(+end-27*dayMS);
   const recent=ordered.filter(k=>k>=iso(recentStart)).length;
   const {current:chain,record,currentDuration,recordDuration,currentWeeks,recordWeeks,currentStart,currentEnd,recordStart,recordEnd,thisWeekCount}=seriesSummary(active,iso(end));
   const best=record.length;
   const viewStart=chain.length?new Date(Math.max(+new Date(currentStart),+new Date(currentEnd)-27*dayMS)):end;
   const chainEnd=chain.length?new Date(currentEnd):end;
   const sequence=Array.from({length:Math.max(1,Math.round((chainEnd-viewStart)/dayMS)+1)},(_,i)=>new Date(+viewStart+i*dayMS));
   activityCount.textContent=recent;
   activityLabel.textContent=sportLabel(recent)+' sur 28';
   activityDates.textContent='Du '+shortDate(recentStart)+' au '+shortDate(end);
   page.querySelector('[data-insight-value="thread"]').innerHTML='<span class="series-label">Série en cours · '+currentWeeks+' sem.</span><div class="series-numbers"><div><b>'+chain.length+'</b><span>'+sportLabel(chain.length)+'</span></div><div><b>'+currentDuration+'</b><span>'+totalLabel(currentDuration)+'</span></div></div>';

   page.querySelector('[data-insight-detail="thread"]').innerHTML='<span class="series-label">Meilleure série · '+recordWeeks+' sem.</span><span class="series-numbers"><span><b>'+best+'</b><span>'+sportLabel(best)+'</span></span><span><b>'+recordDuration+'</b><span>'+totalLabel(recordDuration)+'</span></span></span><span class="series-dates">'+(record.length?shortDate(new Date(recordStart))+' — '+shortDate(new Date(recordEnd)):'Aucune série enregistrée')+'</span>';

   page.querySelector('[data-insight-caption="thread"]').textContent=chain.length?(shortDate(new Date(currentStart))+' — '+shortDate(chainEnd)):'Aucune série en cours';


   const colors=colours();
   page.querySelectorAll('.insight-canvas').forEach(chart=>{
    const key=chart.dataset.insightChart,W=chart.clientWidth,H=chart.clientHeight;
    if(!W)return;const context=chart.getContext('2d'),dpr=Math.min(devicePixelRatio||1,2);
    chart.width=Math.round(W*dpr);chart.height=Math.round(H*dpr);context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,W,H);
    context.font='14px "DM Sans",sans-serif';context.textBaseline='middle';
    const dot=(x,y,r,color)=>{context.beginPath();context.arc(x,y,r,0,Math.PI*2);context.fillStyle=color;context.fill();};
    const label=(text,x,y,align='left',color=colors.muted)=>{context.textAlign=align;context.fillStyle=color;context.fillText(text,x,y);};
    if(key==='pulse'){
     const cx=W/2,cy=H/2,R=Math.max(0,Math.min(W,H)/2-8),segment=Math.PI*2/28;
     for(let i=0;i<28;i++){const date=new Date(+recentStart+i*dayMS);context.beginPath();context.arc(cx,cy,R,-Math.PI/2+i*segment+.035,-Math.PI/2+(i+1)*segment-.035);context.strokeStyle=active.has(iso(date))?colors.active:colors.line;context.lineWidth=6;context.lineCap='round';context.stroke();}
    }else if(key==='thread'){
     const cx=W/2,R=Math.min(W/2-22,H-80),cy=(H+R)/2-15;context.beginPath();context.arc(cx,cy,R,Math.PI,Math.PI*2);context.strokeStyle=colors.line;context.lineWidth=1.5;context.stroke();
     if(!chain.length){label('Cette semaine : '+thisWeekCount+' / 3 jours',cx,cy+28,'center');}
     else{
      sequence.forEach((d,i)=>{const a=Math.PI+i/(sequence.length-1||1)*Math.PI;dot(cx+Math.cos(a)*R,cy+Math.sin(a)*R,active.has(iso(d))?5.5:3,active.has(iso(d))?colors.active:colors.bridge);});label('Cette semaine : '+thisWeekCount+' / 3 jours',cx,cy+28,'center');
     }
     chart.setAttribute('aria-label','Série actuelle : '+chain.length+' '+sportLabel(chain.length)+' sur '+currentDuration+' '+totalLabel(currentDuration)+'. Meilleure série : '+best+' '+sportLabel(best)+' sur '+recordDuration+' '+totalLabel(recordDuration)+'. Au moins trois jours de sport du lundi au dimanche valident une semaine. Une semaine terminée sous ce seuil coupe le fil.');
    }
   });
  };

  const draw=()=>{
   if(section.hidden||!ctx||!canvas.clientWidth)return;
   drawInsights();
   const monday=new Date(+start-((start.getUTCDay()+6)%7)*dayMS),weeks=Math.ceil((Math.round((yearEnd-monday)/dayMS)+1)/7);
   const bridges=bridgeDays(active,iso(end));const w=canvas.clientWidth,c=colours(),bands=w>=660?1:w>=440?2:3,columns=Math.ceil(weeks/bands),left=36,pitch=Math.min(22,(w-left-4-(config.marker==='space'?60:0))/columns),size=Math.max(3,pitch-1.8),rowPitch=Math.max(18,Math.min(22,(w-left-4)/columns)*1.3),block=44+rowPitch*7+24,h=bands*block-10,dpr=Math.min(devicePixelRatio||1,2);
   canvas.style.height=h+'px';canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);state.hits=[];ctx.font=(w>=660?'12':'11')+'px "Space Grotesk",sans-serif';ctx.textBaseline='middle';

   for(let band=0;band<bands;band++){
    const y0=band*block+42;ctx.fillStyle=c.muted;['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].forEach((name,i)=>ctx.fillText(name,0,y0+i*rowPitch+size/2));
    let lastMonth=-1,lastLabelX=-100;const bandDate=new Date(Math.max(+start,+monday+band*columns*7*dayMS)),bandMonth=bandDate.getUTCFullYear()*12+bandDate.getUTCMonth();
    for(let column=0;column<columns;column++){
     const week=band*columns+column;if(week>=weeks)continue;
     for(let row=0;row<7;row++){
      const d=new Date(+monday+(week*7+row)*dayMS);if(d<start||d>yearEnd)continue;
      const x=left+column*pitch+(config.marker==='space'?(d.getUTCFullYear()*12+d.getUTCMonth()-bandMonth)*4+(d.getUTCFullYear()-bandDate.getUTCFullYear())*12:0),y=y0+row*rowPitch,future=d>end,played=active.has(iso(d));
      const inSeries=bridges.has(iso(d));ctx.fillStyle=played?c.active:inSeries?c.bridge:c.empty;ctx.globalAlpha=future?.35:1;ctx.beginPath();ctx.roundRect(x,y,size,size,Math.min(state.radius,size/2));ctx.fill();if(!played&&!inSeries){ctx.strokeStyle=c.line;ctx.lineWidth=.55;ctx.stroke();}ctx.globalAlpha=1;
      if(!future)state.hits.push({x,y,width:size,height:size,date:iso(d)});
      if(d.getUTCMonth()!==lastMonth&&x-lastLabelX>28){ctx.fillStyle=c.muted;const label=monthNames[d.getUTCMonth()],labelX=Math.min(x,w-ctx.measureText(label).width);ctx.fillText(label,labelX,y0-15);if(d.getUTCMonth()===0||lastMonth===-1){ctx.save();ctx.fillStyle=c.ink;ctx.fillText(String(d.getUTCFullYear()),labelX,y0-31);ctx.restore();}lastMonth=d.getUTCMonth();lastLabelX=labelX;}
     }
    }
   }
  };
  const saveDay=async (key,on)=>{
   if(!validDate(key)||key<minimumDate||key>iso(end))return 'Choisis une date entre le 1er janvier 2000 et aujourd’hui.';
   if(active.has(key)===on)return '';
   const focusedDay=week.querySelector('.week-day:focus')?.dataset.date;
   mutating=true;syncGeneration++;
   root.setAttribute('aria-busy','true');updateAll();
   networkStatus('');
   const message=page.querySelector('.tempo-save-status');
   message.textContent='Enregistrement…';
   try{
    await store.setDay(key,on);
    if(on)active.add(key);else active.delete(key);
    message.textContent=format(utcDate(key))+' · '+(on?'séance enregistrée':'séance retirée');
    return '';
   }catch(error){
    message.textContent='';
    return error.message;
   }
   finally{
    mutating=false;root.removeAttribute('aria-busy');updateAll();
    if(focusedDay)week.querySelector('.week-day[data-date="'+focusedDay+'"]')?.focus({preventScroll:true});
   }
  };
  const toggleDay=async (key,event)=>{
   if(mutating||!ready)return;
   const on=!active.has(key);
   const playSound=event&&on?prepareWeekSound():null;
   const error=await saveDay(key,on);
   if(error)networkStatus(error,true);
   else if(event&&on){
    weekFeedback.play(week.querySelector('.week-day[data-date="'+key+'"]'),{keyboard:event.detail===0});
    playSound?.();
   }
  };
  canvas.addEventListener('click',event=>{const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top;const hit=state.hits.find(p=>x>=p.x-1.5&&x<=p.x+p.width+1.5&&y>=p.y-1.5&&y<=p.y+p.height+1.5);if(hit)toggleDay(hit.date);});
  const editorError=message=>{
   editError.textContent=message;
   editError.hidden=!message;
  };
  const showEditCalendar=(key,focus=false)=>{
   const today=iso(end);
   focusedDate=key<minimumDate?minimumDate:key>today?today:key;
   const date=utcDate(focusedDate),year=date.getUTCFullYear(),month=date.getUTCMonth();
   const first=new Date(Date.UTC(year,month,1)),last=new Date(Date.UTC(year,month+1,0));
   const start=+mondayFor(first);
   const finalYear=end.getUTCFullYear();
   if(pickerYear.options[0]?.value!==String(finalYear)){
    pickerYear.replaceChildren(...Array.from({length:finalYear-1999},(_,i)=>new Option(finalYear-i,finalYear-i)));
   }
   pickerMonth.value=month;
   pickerYear.value=year;
   for(const option of pickerMonth.options)option.disabled=year===finalYear&&Number(option.value)>end.getUTCMonth();
   pickerPrev.disabled=iso(first)===minimumDate;
   pickerNext.disabled=last>=end;
   const monthLabel=monthFormat.format(first)+' '+year;
   if(pickerMonthLabel.textContent!==monthLabel)pickerMonthLabel.textContent=monthLabel;
   const rows=Math.ceil(((last-start)/dayMS+1)/7);
   pickerDays.innerHTML=Array.from({length:rows},(_,row)=>{
    const cells=Array.from({length:7},(_,col)=>{
     const day=new Date(start+(row*7+col)*dayMS);
     if(day<first||day>last)return '<td></td>';
     const dayKey=iso(day),sport=active.has(dayKey);
     return `<td><button type="button" data-pick-date="${dayKey}"
       aria-label="Sport le ${format(day)}" aria-pressed="${sport}"
       ${dayKey===today?'aria-current="date"':''}
       tabindex="${dayKey===focusedDate?0:-1}" ${dayKey>today?'disabled':''}>${day.getUTCDate()}</button></td>`;
    }).join('');
    return '<tr>'+cells+'</tr>';
   }).join('');
   if(focus)pickerDays.querySelector('[tabindex="0"]').focus({preventScroll:true});
  };
  const openEditMonth=(year,month)=>showEditCalendar(iso(new Date(Date.UTC(year,month,1))));
  pickerMonth.replaceChildren(...Array.from({length:12},(_,i)=>new Option(monthFormat.format(new Date(Date.UTC(2000,i,1))),i)));
  pickerMonth.addEventListener('change',()=>openEditMonth(Number(pickerYear.value),Number(pickerMonth.value)));
  pickerYear.addEventListener('change',()=>openEditMonth(Number(pickerYear.value),Number(pickerMonth.value)));
  for(const [button,direction] of [[pickerPrev,-1],[pickerNext,1]]){
   button.addEventListener('click',()=>{
    openEditMonth(Number(pickerYear.value),Number(pickerMonth.value)+direction);
    if(button.disabled)pickerMonth.focus();
   });
  }
  editButton.addEventListener('click',()=>{
   editorError('');
   showEditCalendar(iso(yearEnd<end?yearEnd:end));
   editor.showModal();
   pickerDays.querySelector('[tabindex="0"]').focus({preventScroll:true});
  });
  pickerDays.addEventListener('click',async event=>{
   const day=event.target.closest('[data-pick-date]');
   if(!day||day.disabled||mutating||!ready)return;
   const key=day.dataset.pickDate;
   focusedDate=key;
   editorError('');
   picker.disabled=true;
   editClose.disabled=true;
   const error=await saveDay(key,!active.has(key));
   picker.disabled=false;
   editClose.disabled=false;
   editorError(error);
   pickerDays.querySelector('[tabindex="0"]').focus({preventScroll:true});
  });
  const dayOffsets={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};
  pickerDays.addEventListener('keydown',event=>{
   if(!event.target.matches('[data-pick-date]'))return;
   const day=utcDate(event.target.dataset.pickDate);
   const monday=+mondayFor(day);
   const target=event.key==='Home'?monday:event.key==='End'?monday+6*dayMS:+day+dayOffsets[event.key]*dayMS;
   if(!Number.isFinite(target))return;
   event.preventDefault();
   showEditCalendar(iso(new Date(target)),true);
  });
  editClose.addEventListener('click',()=>editor.close());
  editor.addEventListener('cancel',event=>{if(mutating)event.preventDefault();});
  editor.addEventListener('close',()=>editButton.focus({preventScroll:true}));

  const updateWeek=()=>{
   weekFeedback.cancel();
   const monday=+mondayFor(end),today=iso(end),bridges=bridgeDays(active,today);
   let weekCount=0;
   week.innerHTML=weekdays.map((weekday,i)=>{
    const d=new Date(monday+i*dayMS),key=iso(d);
    const sport=active.has(key),inSeries=bridges.has(key),future=d>end;
    const status=sport?'Sport':inSeries?'Pause':'—';
    const stateLabel=future?'à venir':sport?'sport':inSeries?'repos dans la série':'sans séance';
    if(sport)weekCount++;
    return `<button type="button" class="week-day cursor-interaction ${sport?'is-active':inSeries?'is-bridge':''}"
      data-date="${key}" aria-label="${format(d)}, ${stateLabel}"
      ${key===today?'aria-current="date"':''}
      ${future||!ready||mutating?'disabled':''}>
      <span class="weekday">${weekday}</span><b>${d.getUTCDate()}</b>
      <span class="day-status" aria-hidden="true">${status}</span>
      ${sport?'<span class="week-check" aria-hidden="true">✓</span>':''}
     </button>`;
   }).join('');
   page.querySelector('.week-total').textContent=ready?weekCount+' '+sportLabel(weekCount):'';
   week.querySelectorAll('button:not([disabled])').forEach(button=>button.addEventListener('click',event=>toggleDay(button.dataset.date,event)));
  };
  const update=()=>{
   const nav=page.querySelector('.period-nav'),currentYear=end.getUTCFullYear();
   const earliest=Math.min(currentYear-4,selectedPeriod==='recent'?currentYear-4:Number(selectedPeriod),...[...active].map(key=>Number(key.slice(0,4))));
   const periods=['recent',...Array.from({length:currentYear-Math.max(2000,earliest)},(_,i)=>String(currentYear-i-1))];
   if(nav.dataset.periods!==periods.join(',')){
    nav.dataset.periods=periods.join(',');
    nav.innerHTML=periods.map(period=>'<button type="button" data-period="'+period+'" aria-pressed="false">'+(period==='recent'?'13 mois':period)+'</button>').join('');
    nav.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
     selectedPeriod=button.dataset.period;
     ({end,start,yearEnd,days}=calendarWindow(iso(end),selectedPeriod));updateAll();
    }));
   }
   nav.querySelectorAll('button').forEach(button=>{button.disabled=!ready;button.setAttribute('aria-pressed',String(button.dataset.period===selectedPeriod));});
   const label=selectedPeriod==='recent'?'13 mois glissants':selectedPeriod;
   const count=countSportDays(active,{start,yearEnd,end});
   page.querySelector('.period-label').textContent=label;
   page.querySelector('.period-total').textContent=ready?count+' '+sportLabel(count):'—';
   canvas.setAttribute('aria-label','Calendrier '+(selectedPeriod==='recent'?'de treize mois glissants':'de l’année '+selectedPeriod)+', du '+format(start)+' au '+format(yearEnd)+'. '+count+' '+sportLabel(count)+'. Lignes de lundi à dimanche.');
   editButton.disabled=!ready||mutating;
   if(editor.open)showEditCalendar(focusedDate,pickerDays.contains(document.activeElement));
   updateWeek();
   draw();
  };
  views.push({update,draw,section});
  const chartObserver=new ResizeObserver(draw);chartObserver.observe(canvas);page.querySelectorAll('.insight-canvas').forEach(el=>chartObserver.observe(el));
  new MutationObserver(()=>{if(!section.hidden)draw();}).observe(section,{attributes:true,attributeFilter:['hidden']});

 });
 const updateAll=()=>views.forEach(v=>v.update());
 updateAll();
 async function sync(silent=false){
  if(mutating||syncInFlight)return;
  syncInFlight=true;const generation=syncGeneration;
  if(!silent)networkStatus('Chargement de tes séances…');
  try{
   const data=await store.load();if(generation!==syncGeneration||mutating)return;
   const changed=!ready||JSON.stringify([...active].sort())!==JSON.stringify([...new Set(data.days)].sort())||data.today!==iso(end);
   active=new Set(data.days);({end,start,yearEnd,days}=calendarWindow(data.today,selectedPeriod));ready=true;
   if(changed)updateAll();networkStatus('');
  }catch(error){if(generation===syncGeneration)networkStatus(error.message,true);}
  finally{syncInFlight=false;}
 }
 root.querySelector('.sync-status button').addEventListener('click',()=>sync());
 window.addEventListener('focus',()=>sync(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync(true);}});
 window.addEventListener('online',()=>sync(true));
 setInterval(()=>{if(!document.hidden)sync(true);},30000);
 sync();
 document.fonts?.ready.then(()=>views.forEach(v=>v.draw()));
})();
