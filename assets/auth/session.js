(() => {
  'use strict';
  const base = new URL('../../', document.currentScript.src);
  const endpoint = new URL('auth/api.php', base);
  let identity = null, csrf = null, settings = {}, checking = false;
  const login = () => { location.replace(new URL('login.php?next=' + encodeURIComponent(location.pathname), base)); };
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('melaz-session') : null;
  channel?.addEventListener('message', event => { if (event.data === 'logout') login(); });
  async function request(action, body) {
    const url = new URL(endpoint); url.searchParams.set('action', action);
    const response = await fetch(url, { method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(15000), keepalive: !!body, headers: body ? { 'Content-Type': 'application/json', 'X-Hub-CSRF': csrf || '' } : { Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json();
    if (response.status === 401 && action !== 'me') { login(); throw new Error('Connecte-toi pour continuer.'); }
    if (!response.ok) throw new Error(data.error || 'Le compte est momentanément indisponible.');
    return data;
  }
  function renderAccount(user) {
    const target = document.querySelector('[data-hub-account]'); if (!target) return;
    const name = document.createElement('span'); name.className = 'account-name'; name.textContent = user.displayName;
    const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Déconnexion'; button.className = 'account-logout';
    const notice = document.createElement('span'); notice.className = 'account-notice'; notice.setAttribute('role', 'status');
    let saveBeforeLogout = async () => {};
    button.addEventListener('click', async () => {
      button.disabled = true; notice.textContent = '';
      try { await saveBeforeLogout(); await request('logout', {}); channel?.postMessage('logout'); login(); }
      catch (error) { notice.textContent = error.message; button.disabled = false; }
    });
    const hub = target.closest('#hub-galerie');
    if (!hub) {
      target.append(name, button, notice);
      return;
    }
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'account-trigger';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'hub-account-panel');
    const chevron = document.createElement('span');
    chevron.className = 'account-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    trigger.append(name, chevron);

    const panel = document.createElement('div');
    panel.id = 'hub-account-panel';
    panel.className = 'account-panel';
    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'account-toggle';
    toggle.setAttribute('role', 'switch');
    const label = document.createElement('span');
    label.textContent = 'Accélérer les animations';
    const track = document.createElement('span');
    track.className = 'account-switch';
    track.setAttribute('aria-hidden', 'true');
    toggle.append(label, track);
    const apply = enabled => {
      hub.toggleAttribute('data-fast-animations', enabled);
      toggle.setAttribute('aria-checked', String(enabled));
    };
    let saved = settings.hub?.fastAnimations === true;
    let desired = saved, revision = 0, timer = null, pending = null, leaving = false;
    apply(saved);

    // L'interrupteur répond immédiatement. La sauvegarde attend la fin de son
    // animation, regroupe les clics rapprochés et ne concurrence pas l'entrée dans un livre.
    const saveDelay = 500;
    function scheduleSave() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (hub.querySelector('[data-book-entry]')) {
          scheduleSave();
          return;
        }
        void flush();
      }, saveDelay);
    }
    function flush() {
      clearTimeout(timer);
      timer = null;
      if (pending) return pending;
      if (desired === saved) return Promise.resolve();
      const next = desired, sentRevision = revision;
      // Appel direct pour que keepalive puisse aussi être utilisé au départ de la page.
      // Aucun changement visuel n'est nécessaire lorsque le serveur confirme la sauvegarde.
      pending = request('settings', {namespace: 'hub', settings: {fastAnimations: next}})
        .then(data => {
          settings.hub = data.settings;
          saved = data.settings.fastAnimations === true;
        })
        .catch(() => {
          if (revision !== sentRevision) return;
          desired = saved;
          apply(saved);
          notice.textContent = 'Impossible d’enregistrer le réglage. Réessaie.';
        })
        .finally(() => {
          pending = null;
          if (desired !== saved && timer === null) {
            if (leaving) void flush();
            else scheduleSave();
          }
        });
      return pending;
    }
    toggle.addEventListener('click', () => {
      revision++;
      desired = !desired;
      if (notice.textContent) notice.textContent = '';
      apply(desired);
      scheduleSave();
    });
    saveBeforeLogout = async () => {
      while (pending || desired !== saved) await flush();
    };
    window.addEventListener('pagehide', () => {
      leaving = true;
      void flush();
    });
    let menuOpen = false;
    const setOpen = (open, restoreFocus = false) => {
      if (open === menuOpen) return;
      menuOpen = open;
      if (open) {
        // Le menu se déploie depuis le centre réel du bouton, même avec un pseudo long.
        panel.style.setProperty('--account-anchor-x', `${trigger.offsetWidth / 2 + 12}px`);
      }
      trigger.setAttribute('aria-expanded', String(open));
      if (restoreFocus) trigger.focus();
      panel.inert = !open;
      panel.setAttribute('aria-hidden', String(!open));
    };
    trigger.addEventListener('click', () => setOpen(!menuOpen));
    document.addEventListener('pointerdown', event => {
      if (menuOpen && !target.contains(event.target)) setOpen(false);
    });
    target.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menuOpen) {
        event.preventDefault();
        setOpen(false, true);
      }
    });
    target.addEventListener('focusout', event => {
      if (menuOpen && event.relatedTarget && !target.contains(event.relatedTarget)) setOpen(false);
    });
    panel.append(toggle, button, notice);
    target.append(trigger, panel);
  }
  const ready = request('me').then(data => {
    if (!data.user) { login(); throw new Error('Connexion requise.'); }
    identity = data.user; csrf = data.csrf; settings = data.settings || {}; renderAccount(identity);
    return { user: identity, settings };
  });
  ready.catch(error => {
    const target = document.querySelector('[data-hub-account]');
    if (target && !target.textContent) target.textContent = error.message;
  });
  window.HubSession = {
    ready, base: base.href,
    get csrf() { return csrf; },
    get user() { return identity; },
    async saveSetting(namespace, value) {
      await ready;
      const data = await request('settings', { namespace, settings: value });
      settings[namespace] = data.settings; return data.settings;
    },
  };
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !identity || checking) return;
    checking = true;
    try { const data = await request('me'); if (!data.user) login(); else if (data.user.id !== identity.id || data.csrf !== csrf) location.reload(); }
    catch { /* Les prochains appels affichent leurs propres erreurs réseau. */ }
    finally { checking = false; }
  });
})();
