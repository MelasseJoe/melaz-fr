import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source = await readFile(new URL('../assets/auth/session.js', import.meta.url), 'utf8');
class Element {
  constructor(parent = null) { this.parent = parent; this.children = []; this.attributes = new Map(); this.events = {}; this.textContent = ''; this.offsetWidth = 100; this.style = {setProperty: (name,value) => {this.style[name] = value;}}; }
  append(...children) { for (const child of children) { this.children.push(child); child.parent = this; } }
  closest(selector) { return selector === '#hub-galerie' ? this.parent : null; }
  contains(element) { return this === element || this.children.some(child => child.contains(element)); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, value) { if (value) this.setAttribute(name, ''); else this.removeAttribute(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  addEventListener(name, callback) { this.events[name] = callback; }
  focus() { this.focused = true; }
  querySelector(selector) { return selector === '[data-book-entry]' && this.entering ? this : null; }
}
let stored, fail = false, writes = 0;
async function setup(isHub = true) {
  const hub = new Element();
  const nav = new Element(isHub ? hub : null);
  const doc = new Element();
  Object.assign(doc, {
    currentScript: {src:'https://melaz.test/assets/auth/session.js'},
    querySelector: () => nav,
    createElement: () => new Element(),
  });
  const window = new Element();
  const timers = new Map();
  let time = 0, id = 0;
  const setTimeout = (callback, delay) => { timers.set(++id, {callback, at:time + delay}); return id; };
  const clearTimeout = key => timers.delete(key);
  async function advance(ms) {
    const end = time + ms;
    while (true) {
      const current = [...timers.entries()].sort((a,b) => a[1].at - b[1].at)[0];
      if (!current || current[1].at > end) break;
      const [key, timer] = current;
      timers.delete(key); time = timer.at; timer.callback();
      await new Promise(resolve => setImmediate(resolve));
    }
    time = end;
    await new Promise(resolve => setImmediate(resolve));
  }
  const fetch = async (url, options) => {
    const action = url.searchParams.get('action');
    if (action === 'me') return {ok:true, json:async () => ({user:{id:1,displayName:'Arnaud'},csrf:'token',settings:stored === undefined ? {} : {hub:{fastAnimations:stored}}})};
    assert.equal(action, 'settings');
    assert.equal(options.headers['X-Hub-CSRF'], 'token');
    const data = JSON.parse(options.body);
    assert.equal(data.namespace, 'hub');
    assert.equal(typeof data.settings.fastAnimations, 'boolean');
    writes++;
    if (fail) return {ok:false,status:503,json:async () => ({error:'Indisponible'})};
    stored = data.settings.fastAnimations;
    return {ok:true,json:async () => ({settings:{fastAnimations:stored}})};
  };
  runInNewContext(source, {URL, AbortSignal, document:doc, window, fetch, setTimeout, clearTimeout, location:{replace(){throw Error('Unexpected login');}}});
  await window.HubSession.ready;
  return {hub,nav,doc,window,advance};
}
const {hub, nav, doc, window, advance} = await setup();
const [trigger, panel] = nav.children;
const [toggle, logout, notice] = panel.children;
assert.equal(panel.inert,true);
assert.equal(panel.getAttribute('aria-hidden'),'true');
assert.equal(toggle.getAttribute('aria-checked'),'false');
assert.equal(hub.hasAttribute('data-fast-animations'),false);
assert.equal(logout.textContent,'Déconnexion');
assert.equal(toggle.children[0].textContent,'Accélérer les animations');
trigger.events.click();
assert.equal(panel.inert,false);
assert.equal(panel.getAttribute('aria-hidden'),'false');
assert.equal(trigger.getAttribute('aria-expanded'),'true');
assert.equal(panel.style['--account-anchor-x'],'62px');
toggle.events.click();
assert.equal(writes,0);
assert.equal(toggle.getAttribute('aria-checked'),'true');
assert(hub.hasAttribute('data-fast-animations'));
await advance(499);
assert.equal(writes,0);
hub.entering = true;
await advance(1);
assert.equal(writes,0);
hub.entering = false;
await advance(500);
assert.equal(stored,true);
assert.equal(writes,1);
nav.events.keydown({key:'Escape',preventDefault(){}});
assert.equal(panel.inert,true);
assert.equal(panel.getAttribute('aria-hidden'),'true');
assert(trigger.focused);
// Un clic rapide pendant la fermeture doit rouvrir sans attendre un timer.
trigger.events.click();
trigger.events.click();
trigger.events.click();
assert.equal(panel.inert,false);
assert.equal(trigger.getAttribute('aria-expanded'),'true');
trigger.events.click();
trigger.events.click();
doc.events.pointerdown({target:new Element()});
assert.equal(panel.inert,true);
assert.equal(panel.getAttribute('aria-hidden'),'true');

const reopened = await setup();
const newToggle = reopened.nav.children[1].children[0];
assert(reopened.hub.hasAttribute('data-fast-animations'));
assert.equal(newToggle.getAttribute('aria-checked'),'true');
fail = true;
toggle.events.click();
assert.equal(toggle.getAttribute('aria-checked'),'false');
assert.equal(writes,1);
await advance(500);
assert.equal(stored,true);
assert.equal(toggle.getAttribute('aria-checked'),'true');
assert(notice.textContent.includes('Impossible'));
assert(hub.hasAttribute('data-fast-animations'));
fail = false;
// Un aller-retour avant la fin de la temporisation ne crée aucune écriture.
toggle.events.click();
toggle.events.click();
await advance(500);
assert.equal(writes,2);
toggle.events.click();
assert.equal(writes,2);
// Un départ immédiat déclenche une écriture keepalive au lieu de perdre la préférence.
window.events.pagehide();
await advance(0);
assert.equal(stored,false);
assert.equal(toggle.getAttribute('aria-checked'),'false');
assert(!hub.hasAttribute('data-fast-animations'));
assert.equal(writes,3);
const otherProject = await setup(false);
assert.deepEqual(otherProject.nav.children.map(child => child.className), ['account-name','account-logout','account-notice']);
console.log('PASS : défaut désactivé, sauvegarde différée hors animation d’entrée, clics regroupés, départ immédiat, restauration, erreurs et isolation du hub.');
