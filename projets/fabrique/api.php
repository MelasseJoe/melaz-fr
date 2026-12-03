<?php
declare(strict_types=1);
require __DIR__ . '/lib.php';
require dirname(__DIR__, 2) . '/auth/lib.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
function respond(int $status, array $data): never { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR); exit; }
$user = HubAuth\requireUser();
try {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($method, ['GET','POST'], true)) { header('Allow: GET, POST'); throw new Fabrique\GameError('Méthode non autorisée.',405,'invalid_method'); }
    if (strtolower($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') throw new Fabrique\GameError('Requête intersite refusée.',403,'forbidden');
    if ($method === 'POST') HubAuth\checkCsrf($_SERVER['HTTP_X_HUB_CSRF'] ?? null);
    session_write_close();
    $saves = new Fabrique\Saves(HubAuth\database());
    if ($method === 'GET') respond(200, $saves->load($user['id']));
    if (!str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) throw new Fabrique\GameError('Le contenu doit être du JSON.',415);
    $raw = file_get_contents('php://input',false,null,0,32769);
    if ($raw === false || strlen($raw) > 32768) throw new Fabrique\GameError('La requête est trop volumineuse.',413);
    try { $input = json_decode($raw,true,32,JSON_THROW_ON_ERROR); } catch (JsonException) { throw new Fabrique\GameError('Le JSON est invalide.',400); }
    if (!is_array($input) || array_is_list($input)) throw new Fabrique\GameError('Sauvegarde invalide.');
    respond(200, $saves->save($user['id'],$input));
} catch (Fabrique\GameError | HubAuth\AuthError $error) {
    respond($error->status,['error'=>$error->getMessage(),'code'=>$error instanceof Fabrique\GameError ? $error->kind : 'forbidden']);
} catch (Throwable $error) {
    error_log('Fabrique: ' . get_class($error));
    respond(503,['error'=>'La sauvegarde en ligne est indisponible. Ta copie sur cet appareil est conservée. Réessaie dans un instant.','code'=>'unavailable']);
}
