import {createState,validateState} from './engine.mjs';

export class SaveClient {
  constructor(user,csrf,{onStatus=()=>{},onConflict=()=>{}}={}) {
    this.key=`melaz:fabrique:v1:${user}`;this.csrf=csrf;this.onStatus=onStatus;this.onConflict=onConflict;
    this.revision=0;this.generation=0;this.dirty=false;this.pending=null;this.state=null;this.busy=false;this.conflicted=false;
    this.anchor=Date.now();this.clock=performance.now();
  }
  now() { return Math.floor(this.anchor+performance.now()-this.clock); }
  setClock(now) { this.anchor=now;this.clock=performance.now(); }
  read(key=this.key) { try{return JSON.parse(localStorage.getItem(key));}catch{return null;} }
  write(value,key=this.key) {
    try { localStorage.setItem(key,JSON.stringify(value));return true; }
    catch {this.onStatus('La copie sur cet appareil est indisponible. Exporte ta partie par précaution.','warning');return false;}
  }
  local() {
    if(!this.state)return;
    this.write({state:this.state,revision:this.revision,generation:this.generation,dirty:this.dirty,pending:this.pending});
  }
  mark() { this.generation++;this.dirty=true;this.local(); }
  async request(body) {
    let response,data;
    try {response=await fetch('api.php',{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000),keepalive:!!body,
      headers:body?{'Content-Type':'application/json','X-Hub-CSRF':this.csrf}:{Accept:'application/json'},body:body?JSON.stringify(body):undefined});}
    catch {throw new Error('La connexion à la sauvegarde est interrompue.');}
    try {data=await response.json();}catch {throw new Error('La sauvegarde en ligne ne répond pas correctement. Réessaie dans un instant.');}
    if(!response.ok){const error=new Error(data.error||'La sauvegarde en ligne est indisponible.');error.code=data.code;error.status=response.status;throw error;}
    return data;
  }
  async init() {
    const remote=await this.request();this.setClock(remote.serverNow);this.remote=remote;
    let local=this.read();
    if(local)try{local.state=validateState(local.state);}catch{this.write(local,`${this.key}:damaged`);local=null;}
    const state=remote.state ? validateState(remote.state) : createState(remote.serverNow);
    if(local?.dirty) {
      this.state=local.state;this.generation=local.generation||0;this.dirty=true;this.pending=local.pending||null;this.revision=local.revision;
      if(this.pending?.body.requestId===remote.lastRequest) {this.revision=remote.revision;this.pending=null;}
      else if(local.revision!==remote.revision || local.state.lastAt>remote.serverNow+120000) {
        this.conflicted=true;this.onConflict(remote);return this.state;
      }
    } else {this.state=state;this.revision=remote.revision;this.dirty=!remote.state;}
    this.local();this.onStatus(this.dirty?'Partie à synchroniser':'Partie sauvegardée','ok');return this.state;
  }
  async save() {
    if(this.busy || !this.dirty || this.conflicted || !this.state)return;
    this.busy=true;this.onStatus('Sauvegarde…','saving');
    try {
      if(!this.pending) this.pending={body:{revision:this.revision,requestId:crypto.randomUUID().replaceAll('-',''),state:structuredClone(this.state)},generation:this.generation};
      this.local();const result=await this.request(this.pending.body);
      this.revision=result.revision;this.setClock(result.serverNow);this.dirty=this.generation!==this.pending.generation;this.pending=null;this.local();
      this.onStatus(this.dirty?'Dernières actions à synchroniser':'Partie sauvegardée','ok');
    } catch(error) {
      if(error.status===409){
        this.conflicted=true;
        try {this.remote=await this.request();this.onConflict(this.remote);}
        catch {this.conflicted=false;this.onStatus('Une autre partie existe en ligne. Rétablis la connexion puis synchronise pour choisir la version à reprendre.','warning');}
      }
      else this.onStatus(error.status===401?'Reconnecte-toi au hub pour sauvegarder. Ta copie locale est conservée.':`${error.message} Copie conservée sur cet appareil.`,'warning');
    } finally {this.busy=false;}
  }
  async refresh() {
    if(this.busy || this.conflicted)return;
    try {
      const remote=await this.request();this.setClock(remote.serverNow);this.remote=remote;
      if(this.pending?.body.requestId===remote.lastRequest){this.revision=remote.revision;this.pending=null;this.local();}
      else if(remote.revision!==this.revision){this.conflicted=true;this.onConflict(remote);}
    } catch {this.onStatus('Connexion interrompue. La production continue sur cet appareil.','warning');}
  }
  choose(useLocal) {
    if(!this.remote)return;
    this.write({state:useLocal ? this.remote.state : this.state,at:Date.now()},`${this.key}:recovery`);
    if(!useLocal)this.state=this.remote.state ? validateState(this.remote.state) : createState(this.now());
    this.revision=this.remote.revision;this.pending=null;this.conflicted=false;this.mark();
  }
  replace(state) {
    this.write({state:this.state,at:Date.now()},`${this.key}:recovery`);
    this.state=validateState(state);this.pending=null;this.mark();
  }
}

export async function exportSave(state) {
  const clean=validateState(state),json=JSON.stringify(clean);
  const checksum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json))),n=>n.toString(16).padStart(2,'0')).join('');
  return JSON.stringify({format:'melaz-fabrique',version:1,checksum,state:clean},null,2);
}
export async function importSave(text,now=Date.now()) {
  if(text.length>100000)throw new Error('Ce fichier est trop volumineux.');
  let data;try{data=JSON.parse(text);}catch{throw new Error('Ce fichier ne contient pas une sauvegarde JSON valide.');}
  if(data?.format!=='melaz-fabrique' || data.version!==1)throw new Error('Choisis une sauvegarde de La Fabrique.');
  const state=validateState(data.state);
  const checked=JSON.parse(await exportSave(state));
  if(data.checksum!==checked.checksum)throw new Error('Ce fichier est incomplet ou a été modifié.');
  if(state.lastAt>now+120000)throw new Error('Cette sauvegarde est datée dans le futur. Vérifie l’horloge de l’appareil.');
  return state;
}
