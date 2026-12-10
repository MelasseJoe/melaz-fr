<?php
declare(strict_types=1);

require dirname(__DIR__, 2) . '/auth/lib.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
HubAuth\requireUser(true);
session_write_close();

$player = $_GET['player'] ?? '';
$archive = $_GET['archive'] ?? '';
if ($_SERVER['REQUEST_METHOD'] !== 'GET' || !is_string($player) || !is_string($archive)
    || !preg_match('/\A[a-z0-9_-]{2,30}\z/i', $player)
    || ($archive !== '' && $archive !== 'archives' && !preg_match('/\A\d{4}\/(0[1-9]|1[0-2])\z/', $archive))) {
    http_response_code(400);
    echo '{"error":"invalid_request"}';
    exit;
}
if (!function_exists('curl_init')) {
    http_response_code(503);
    echo '{"error":"transport_unavailable"}';
    exit;
}

$url = 'https://api.chess.com/pub/player/' . strtolower($player);
if ($archive !== '') $url .= '/games/' . $archive;
$request = curl_init($url);
curl_setopt_array($request, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 11,
    CURLOPT_HTTPHEADER => ['Accept: application/json'],
    CURLOPT_USERAGENT => 'Melaz-Echiquier/1.0',
    CURLOPT_ENCODING => '',
]);
$body = curl_exec($request);
$status = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
curl_close($request);

if ($status === 200 && is_string($body)) {
    echo $body;
    exit;
}
http_response_code(in_array($status, [404, 410, 429], true) ? $status : 502);
echo '{"error":"chess_com_unavailable"}';
