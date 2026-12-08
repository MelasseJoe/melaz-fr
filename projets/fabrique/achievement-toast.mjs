const DISPLAY_MS=5500;
const EXIT_MS=240;

export function createAchievementNotifier(toast,dialog,families,tiers) {
  const title=toast.querySelector('strong');
  const label=toast.querySelector('[data-achievement-toast-label]');
  const icon=toast.querySelector('[data-achievement-toast-icon]');
  const summary=toast.querySelector('[data-achievement-toast-summary]');
  let currentState,ranks=[],pending=[],timer=null,shown=false;
  let audio,resumingAudio;

  function unlockAudio() {
    try {
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)return;
      audio??=new Context();
      if(audio.state==='suspended'&&!resumingAudio){
        resumingAudio=audio.resume().catch(()=>{}).finally(()=>{resumingAudio=null;});
      }
    } catch { /* La notification visuelle reste disponible. */ }
  }

  async function chime() {
    await resumingAudio;
    if(audio?.state!=='running'||document.hidden||!shown)return;
    const start=audio.currentTime;
    [659.25,880,1108.73].forEach((frequency,i)=>{
      const at=start+i*.075;
      const note=audio.createOscillator(),gain=audio.createGain();
      note.type='sine';
      note.frequency.value=frequency;
      gain.gain.setValueAtTime(.001,at);
      gain.gain.exponentialRampToValueAtTime(.062/(1+i*.25),at+.014);
      gain.gain.exponentialRampToValueAtTime(.001,at+.22);
      note.connect(gain);gain.connect(audio.destination);
      note.onended=()=>{note.disconnect();gain.disconnect();};
      note.start(at);note.stop(at+.225);
    });
  }

  function flush() {
    if(timer!==null||!pending.length||document.hidden||dialog.open)return;
    const first=pending[0],rest=pending.length-1;
    pending=[];
    const family=families[first.index];
    const iconContent=family.icon==='moule' ? document.createElement('img') : family.icon;
    if(typeof iconContent!=='string'){iconContent.src='machines/moule.png';iconContent.alt='';}
    icon.className=`achievement-tile award-${first.tier}`;
    icon.replaceChildren(iconContent);
    label.textContent=rest?'Succès débloqués':'Succès débloqué';
    title.textContent=`${family.name} · ${tiers[first.tier]}`;
    summary.textContent=rest?`Et ${rest} autre${rest>1?'s':''}`:'';
    shown=true;
    toast.dataset.visible='true';
    chime().catch(()=>{});
    timer=setTimeout(()=>{
      shown=false;
      toast.dataset.visible='false';
      timer=setTimeout(()=>{
        timer=null;
        label.textContent=title.textContent=summary.textContent='';
        icon.replaceChildren();
        flush();
      },EXIT_MS);
    },DISPLAY_MS);
  }

  document.addEventListener('click',unlockAudio,{capture:true});
  document.addEventListener('keydown',unlockAudio,{capture:true});
  document.addEventListener('visibilitychange',flush);
  dialog.addEventListener('close',flush);

  return function observe(state) {
    const next=state.achievements.ranks;
    if(state!==currentState){
      currentState=state;
      ranks=[...next];
      pending=[];
      return;
    }
    let gained=false;
    next.forEach((rank,index)=>{
      if(rank===ranks[index])return;
      for(let tier=rank-1;tier>=ranks[index];tier--){pending.push({index,tier});gained=true;}
      ranks[index]=rank;
    });
    if(gained)queueMicrotask(flush);
  };
}
