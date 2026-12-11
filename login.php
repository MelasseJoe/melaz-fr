<?php
declare(strict_types=1);
require __DIR__ . '/auth/lib.php';
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
try {
    if (HubAuth\currentUser()) { header('Location: ' . HubAuth\nextPath($_GET['next'] ?? null)); exit; }
} catch (Throwable $error) { /* La page reste accessible pour expliquer une configuration manquante. */ }
session_write_close();
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#e9eef2">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#1d2534">
  <meta name="robots" content="noindex,nofollow">
  <title>Connexion — Melaz</title>
  <link rel="icon" href="assets/favicon.jpg" type="image/jpeg">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="apple-touch-icon" sizes="180x180" href="assets/pwa/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Melaz">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <link rel="stylesheet" href="assets/pwa.css?v=20261102-1">
  <script defer src="assets/pwa.js?v=20261102-1"></script>
  <link rel="stylesheet" href="assets/fonts.css">
  <link rel="stylesheet" href="assets/vitrine.css?v=20261211-auth">
  <link rel="stylesheet" href="assets/auth/login.css?v=20261211-auth-6">
  <script defer src="assets/auth/login.js?v=20261211-auth-3"></script>
</head>
<body>
<main class="login-scene">
  <div class="login-panel">
    <header class="login-intro">
      <p>Empathie<br>et curiosité</p>
      <img class="login-knight" src="assets/vitrine/chevalier-repos.webp" alt="" width="512" height="512" draggable="false">
    </header>
    <section class="login-content" aria-labelledby="login-title">
      <h1 id="login-title">Connexion</h1>
      <form id="login-form" method="post" action="login.php">
        <label for="username">Identifiant</label>
        <input id="username" name="username" type="text" placeholder="Votre identifiant" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="64" required>
        <label for="password">Mot de passe</label>
        <div class="password-field">
          <input id="password" name="password" type="password" placeholder="Votre mot de passe" autocomplete="current-password" maxlength="1024" required>
          <button id="toggle-password" type="button" aria-label="Afficher le mot de passe" aria-pressed="false">
            <svg class="eye-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" hidden>
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            <svg class="eye-closed" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.1 3.9M6.1 6.1A21 21 0 0 0 2 12s3.5 7 10 7a13 13 0 0 0 5.9-1.9M10 10a3 3 0 0 0 4 4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
        <button id="login-submit" class="enter" type="submit">
          <span>Ouvrir mon espace</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>
        </button>
      </form>
      <p id="login-error" role="alert"></p>
      <button id="switch-auth-mode" type="button" hidden>Créer un compte</button>
      <noscript><p>Active JavaScript pour te connecter.</p></noscript>
    </section>
  </div>
</main>
</body>
</html>
