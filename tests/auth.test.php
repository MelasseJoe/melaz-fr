<?php
declare(strict_types=1);
require __DIR__ . '/../auth/lib.php';
function check(bool $condition, string $label): void { if (!$condition) throw new RuntimeException('FAIL: ' . $label); $GLOBALS['checks'][] = $label; }
$db = new PDO('sqlite::memory:');
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$db->exec('CREATE TABLE hub_users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, display_name TEXT, password_hash TEXT, active INTEGER DEFAULT 1, auth_version INTEGER DEFAULT 1)');
$db->exec('CREATE TABLE hub_user_settings (user_id INTEGER, namespace TEXT, settings_json TEXT, PRIMARY KEY(user_id,namespace))');
$db->exec('CREATE TABLE hub_login_attempts (bucket_key TEXT PRIMARY KEY, attempts INTEGER, expires_at INTEGER)');
$db->exec('CREATE TABLE tempo_sport_days (user_id INTEGER, sport_date TEXT, PRIMARY KEY(user_id,sport_date))');
$db->exec('CREATE TABLE hub_remember_tokens (selector TEXT PRIMARY KEY, user_id INTEGER, auth_version INTEGER, validator_hash TEXT, previous_hash TEXT, previous_until INTEGER, expires_at INTEGER)');
$password = 'Mot-de-passe-de-test-2026';
$hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 4]);
$accounts = new HubAuth\Accounts($db);
$db->exec("INSERT INTO tempo_sport_days VALUES (1, '2026-10-12')");
try {
    $accounts->register('guest', $password, 'signup-test');
    check(false, 'historique Tempo orphelin');
} catch (HubAuth\AuthError $e) {
    check($e->status === 503 && (int) $db->query('SELECT COUNT(*) FROM hub_users')->fetchColumn() === 0, 'l’inscription préserve le compte propriétaire d’un historique Tempo existant');
}
$q = $db->prepare('INSERT INTO hub_users (id,username,display_name,password_hash) VALUES (?,?,?,?)');
$q->execute([1, 'owner', 'Propriétaire', $hash]); $q->execute([2, 'second', 'Deuxième compte', $hash]);
$registered = $accounts->register(' Camille ', $password, 'signup-test');
check($registered['id'] > 2 && $registered['username'] === 'camille' && $registered['display_name'] === 'Camille' && !isset($registered['password_hash']), 'inscription avec un identifiant propre et conservation de la casse du pseudo');
check((int) $accounts->authenticate('CAMILLE', $password, 'signup-test')['id'] === $registered['id'], 'connexion possible avec les identifiants du nouveau compte');
try {
    $accounts->register('CAMILLE', $password, 'signup-test');
    check(false, 'pseudo en doublon');
} catch (HubAuth\AuthError $e) {
    check($e->status === 409, 'un pseudo déjà pris est refusé quelle que soit sa casse');
}
try {
    $accounts->register('other', str_repeat('é', 37), 'signup-test');
    check(false, 'mot de passe tronqué');
} catch (HubAuth\AuthError $e) {
    check($e->status === 422, 'un mot de passe dépassant 72 octets est refusé');
}
$user = $accounts->authenticate('OWNER', $password, 'test-a');
check((int) $user['id'] === 1 && !isset($user['password_hash']), 'identification normalisée sans fuite de l’empreinte');
check(password_get_info($db->query('SELECT password_hash FROM hub_users WHERE id=1')->fetchColumn())['options']['cost'] === 12, 'renforcement automatique du coût bcrypt');
try { $accounts->authenticate('owner', 'incorrect', 'test-b'); check(false,'mauvais mot de passe'); } catch (HubAuth\AuthError $e) { check($e->status === 401,'mauvais mot de passe refusé'); }
$db->exec('UPDATE hub_users SET active=0 WHERE id=2');
try { $accounts->authenticate('second', $password, 'test-c'); check(false,'compte désactivé'); } catch (HubAuth\AuthError $e) { check($e->status === 401,'compte désactivé refusé'); }
$db->exec('UPDATE hub_users SET active=1 WHERE id=2');
for ($i=0;$i<8;$i++) $accounts->consumeAttempt('locked','limited-ip',time());
try { $accounts->consumeAttempt('locked','limited-ip',time()); check(false,'limitation'); } catch (HubAuth\AuthError $e) { check($e->status === 429,'tentatives répétées limitées côté serveur'); }
$accounts->saveSettings(1,'en-route',['line'=>'line:IDFM:C01384','stop'=>'stop_area:IDFM:71324']);
check($accounts->settings(2) === [], 'un autre compte ne voit pas les préférences du propriétaire');
$accounts->saveSettings(2,'en-route',['line'=>'line:IDFM:C01371','stop'=>'']);
check($accounts->settings(1)['en-route']['line'] === 'line:IDFM:C01384', 'écriture des préférences isolée par compte');
$accounts->saveSettings(1,'en-route',['line'=>'line:IDFM:C01384','stop'=>'','user_id'=>2]);
check($accounts->settings(2)['en-route']['line'] === 'line:IDFM:C01371', 'identifiant de compte envoyé dans les préférences ignoré');
try { $accounts->saveSettings(1,'en-route',['line'=>'javascript:evil','stop'=>'']); check(false,'injection'); } catch (HubAuth\AuthError $e) { check($e->status === 422,'sélection de transport invalide refusée'); }
check(!isset($accounts->settings(1)['hub']), 'animations normales par défaut sans préférence enregistrée');
check($accounts->saveSettings(1, 'hub', ['fastAnimations' => true, 'user_id' => 2]) === ['fastAnimations' => true], 'accélération sauvegardée avec un booléen strict');
check((new HubAuth\Accounts($db))->settings(1)['hub']['fastAnimations'] === true && !isset($accounts->settings(2)['hub']), 'accélération restaurée et isolée par compte');
foreach ([[], ['fastAnimations' => null], ['fastAnimations' => 'true'], ['fastAnimations' => 1]] as $invalid) {
    try { $accounts->saveSettings(1, 'hub', $invalid); check(false, 'vitesse invalide'); }
    catch (HubAuth\AuthError $e) { check($e->status === 422, 'préférence hub non booléenne refusée'); }
}
$accounts->saveSettings(1, 'hub', ['fastAnimations' => false]);
check($accounts->settings(1)['hub']['fastAnimations'] === false && isset($accounts->settings(1)['en-route']), 'désactivation sauvegardée sans modifier les préférences des projets');
$favoriteDays = [['line'=>'line:IDFM:C01384','stop'=>'stop_area:IDFM:71324'],['line'=>'line:IDFM:C01371','stop'=>'stop_area:IDFM:70001'],['line'=>'line:IDFM:C01376','stop'=>'stop_area:IDFM:70002']];
$accounts->saveSettings(1,'en-route',['favorites'=>$favoriteDays]);
check($accounts->settings(1)['en-route']['favorites'] === $favoriteDays, 'trois lignes favorites sauvegardées pour le propriétaire');
check($accounts->settings(2)['en-route']['favorites'] === [], 'favoris isolés entre utilisateurs');
$accounts->saveSettings(1,'en-route',['line'=>'line:IDFM:C01384','stop'=>'stop_area:IDFM:71324']);
check($accounts->settings(1)['en-route']['favorites'] === $favoriteDays, 'une recherche de passage conserve les favoris');
$accounts->saveSettings(1,'en-route',['favorites'=>[]]);
check($accounts->settings(1)['en-route']['stop'] === 'stop_area:IDFM:71324' && $accounts->settings(1)['en-route']['favorites'] === [], 'supprimer les favoris conserve la recherche');
foreach ([null, 'invalid', array_merge($favoriteDays, [$favoriteDays[0]]), [$favoriteDays[0],$favoriteDays[0]], [['line'=>'line:IDFM:C01384','stop'=>'']], [['line'=>'javascript:evil','stop'=>'stop_area:IDFM:70001']]] as $invalid) {
    try { $accounts->saveSettings(1,'en-route',['favorites'=>$invalid]); check(false,'favoris invalides'); }
    catch (HubAuth\AuthError $e) { check($e->status === 422, 'favoris incomplets, doublons, plus de trois ou format invalide refusés'); }
}
$salt = random_bytes(16);
$pbkdf = 'pbkdf2-sha256$600000$' . base64_encode($salt) . '$' . base64_encode(hash_pbkdf2('sha256',$password,$salt,600000,32,true));
check(HubAuth\passwordMatches($password,$pbkdf) && !HubAuth\passwordMatches('incorrect',$pbkdf),'empreinte de l’outil hors ligne compatible avec PHP');
check(!HubAuth\passwordMatches(str_repeat('a',73),password_hash(str_repeat('a',72), PASSWORD_BCRYPT, ['cost'=>4])),'absence de troncature silencieuse des mots de passe bcrypt');
$tokens = $accounts->tokens();
$now = time();
$issued = $tokens->issue($user, $now);
check($issued['expires'] === $now + 30 * 86400, 'connexion persistante limitée à 30 jours');
$stored = $db->query('SELECT validator_hash FROM hub_remember_tokens')->fetchColumn();
check($stored !== explode(':', $issued['value'])[1] && strlen($stored) === 64, 'seule l’empreinte du secret est stockée en base');
$restored = $tokens->recover($issued['value'], $accounts, $now + 1);
check((int) $restored['user']['id'] === 1 && $restored['value'] !== $issued['value'], 'reconnexion sans mot de passe avec rotation du jeton');
check($restored['expires'] === $issued['expires'], 'une reconnexion ne repousse pas indéfiniment l’expiration');
$parallel = $tokens->recover($issued['value'], $accounts, $now + 2);
check($parallel !== null && $parallel['value'] === null, 'requêtes simultanées acceptées sans écraser le cookie renouvelé');
check($tokens->recover($issued['value'], $accounts, $now + 32) === null, 'ancien jeton inutilisable après le délai de concurrence');
$forged = $issued['selector'] . ':' . str_repeat('f', 64);
check($tokens->recover($forged, $accounts, $now + 3) === null, 'cookie falsifié refusé');
check($tokens->recover('invalid-cookie', $accounts, $now) === null && $tokens->recover(['invalid'], $accounts, $now) === null, 'cookies malformés refusés sans erreur');
$secondUser = $accounts->user(2); $otherDevice = $tokens->issue($secondUser, $now);
check((int) $tokens->recover($otherDevice['value'], $accounts, $now + 1)['user']['id'] === 2, 'le jeton reconnecte uniquement son propre compte');
$expired = $tokens->issue($user, $now - 30 * 86400);
check($tokens->recover($expired['value'], $accounts, $now) === null, 'jeton expiré refusé et supprimé');
$deviceA = $tokens->issue($user, $now); $deviceB = $tokens->issue($user, $now);
$tokens->revoke($deviceA['selector'], 1);
check($tokens->recover($deviceA['value'], $accounts, $now + 1) === null && $tokens->recover($deviceB['value'], $accounts, $now + 1) !== null, 'déconnexion limitée à l’appareil concerné');
$disabled = $tokens->issue($secondUser, $now); $db->exec('UPDATE hub_users SET active=0 WHERE id=2');
check($tokens->recover($disabled['value'], $accounts, $now + 1) === null, 'désactivation du compte bloque aussi la reconnexion persistante');
$db->exec('UPDATE hub_users SET active=1 WHERE id=2');
$revoked = $tokens->issue($secondUser, $now); $db->exec('UPDATE hub_users SET auth_version=2 WHERE id=2');
check($tokens->recover($revoked['value'], $accounts, $now + 1) === null, 'changement de mot de passe/version révoque les jetons persistants');
$_SERVER['SCRIPT_NAME']='/auth/api.php';
check(HubAuth\nextPath('/projets/bibliotheque/') === '/projets/bibliotheque/', 'retour à la bibliothèque après connexion autorisé');
check(HubAuth\nextPath('/projets/plateaux/') === '/projets/plateaux/', 'retour aux Plateaux après connexion autorisé');
$_SERVER['SCRIPT_NAME']='/sous-dossier/projets/plateaux/index.php';
check(HubAuth\basePath() === '/sous-dossier/' && HubAuth\nextPath('/sous-dossier/projets/plateaux/') === '/sous-dossier/projets/plateaux/', 'Plateaux protégés aussi dans un sous-dossier');
$_SERVER['SCRIPT_NAME']='/sous-dossier/projets/bibliotheque/index.php';
check(HubAuth\basePath() === '/sous-dossier/' && HubAuth\nextPath('/sous-dossier/projets/bibliotheque/') === '/sous-dossier/projets/bibliotheque/', 'bibliothèque protégée aussi dans un sous-dossier');
$_SERVER['SCRIPT_NAME']='/auth/api.php';
check(HubAuth\nextPath('https://evil.example') === '/' && HubAuth\nextPath('//evil.example') === '/', 'redirections externes refusées');
$_SERVER['SCRIPT_NAME']='/sous-dossier/auth/api.php';
check(HubAuth\basePath() === '/sous-dossier/' && HubAuth\nextPath('/sous-dossier/projets/tempo/') === '/sous-dossier/projets/tempo/', 'déploiement en sous-dossier pris en charge');
$_SERVER['SCRIPT_NAME']='/auth/api.php';
HubAuth\startSession(); $before = session_id();
HubAuth\establish($user);
check(session_id() !== $before && HubAuth\currentUser($accounts)['id'] === 1, 'session renouvelée à la connexion');
try { HubAuth\checkCsrf('incorrect'); check(false,'CSRF'); } catch (HubAuth\AuthError $e) { check($e->status === 403,'écritures sans jeton CSRF refusées'); }
HubAuth\checkCsrf(HubAuth\csrf()); check(true,'jeton valide accepté');
$db->exec('UPDATE hub_users SET auth_version=2 WHERE id=1');
check(HubAuth\currentUser($accounts) === null,'sessions révoquées après changement de version');
$user['auth_version']=2; HubAuth\establish($user); $_SESSION['hub_user']['seen']=time()-43201;
check(HubAuth\currentUser($accounts) === null,'expiration de la session côté serveur');
HubAuth\establish($user);
HubAuth\currentUser($accounts);
$remembered = $_COOKIE['melaz_remember'];
$oldSession = session_id();
HubAuth\clearIdentity();
check(HubAuth\currentUser($accounts)['id'] === 1 && session_id() !== $oldSession, 'session reconstituée depuis le cookie après fermeture du navigateur');
$activeSelector = $_SESSION['hub_remember'];
$tokens->revoke($activeSelector, 1);
check(HubAuth\currentUser($accounts) === null && !isset($_COOKIE['melaz_remember']), 'révocation du jeton invalide aussi la session active associée');
HubAuth\establish($user); HubAuth\currentUser($accounts);
$logoutToken = $_COOKIE['melaz_remember'];
HubAuth\forgetDevice(['id'=>1], $tokens); HubAuth\clearIdentity();
check($tokens->recover($logoutToken, $accounts) === null && HubAuth\currentUser($accounts) === null, 'la déconnexion empêche toute reconnexion automatique');
session_write_close();
foreach ($GLOBALS['checks'] as $label) echo 'PASS: ' . $label . "\n";
echo "Tests authentification terminés.\n";
