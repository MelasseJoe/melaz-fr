const replayKey = 'echiquier:replay';
const replayPage = new URL('./replay.html', import.meta.url);

export function openReplay(game, username) {
  const replay = JSON.stringify({ game, username });
  const tab = window.open('about:blank', '_blank');
  if (tab) {
    try {
      tab.sessionStorage.setItem(replayKey, replay);
      tab.opener = null;
      tab.location.replace(replayPage.href);
      return;
    } catch {
      tab.close();
    }
  }
  sessionStorage.setItem(replayKey, replay);
  location.assign(replayPage.href);
}

export function readReplay() {
  try { return JSON.parse(sessionStorage.getItem(replayKey)); }
  catch { return null; }
}
