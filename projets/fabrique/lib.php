<?php
declare(strict_types=1);
namespace Fabrique;

final class GameError extends \RuntimeException
{
    public function __construct(string $message, public int $status = 422, public string $kind = 'invalid_save') { parent::__construct($message); }
}
function check(bool $valid, string $message = 'La sauvegarde est invalide.'): void { if (!$valid) throw new GameError($message); }
function number(mixed $n, float $max = 1e200, float $min = 0): void { check((is_int($n) || is_float($n)) && is_finite((float) $n) && $n >= $min && $n <= $max); }
function integer(mixed $n, int $max, int $min = 0): void { number($n, $max, $min); check(floor((float) $n) === (float) $n); }
function keys(array $value, array $expected): void { $actual = array_keys($value); sort($actual); sort($expected); check($actual === $expected); }
function levels(mixed $values, array $limits): void
{
    check(is_array($values) && array_is_list($values) && count($values) === count($limits));
    foreach ($limits as $i => $max) integer($values[$i], $max);
}
function validateState(mixed $state, ?int $now = null): array
{
    check(is_array($state) && !array_is_list($state));
    $version = $state['version'] ?? null;
    check(in_array($version, [1, 2, 3, 4], true), 'Cette version de sauvegarde n’est pas prise en charge.');
    $common = ['version','createdAt','lastAt','stock','ideas','essences','lifeProduced','runProduced','knowledge','marks','stars','eraKnowledge','worldMarks','machines','research','talents','brandUpgrades','starUpgrades','recipes','recipeProduction','recipe','policy','allocation','relics','challenges','challenge','contracts','expeditions','stats'];
    if ($version >= 4) $common[] = 'achievements';
    keys($state, array_merge($common, $version === 1 ? ['auto','repeatExpeditions'] : ['batch']));
    foreach (['stock','ideas','essences','lifeProduced','runProduced','knowledge','marks','stars','eraKnowledge','worldMarks'] as $key) number($state[$key]);
    if ($version >= 3) check($state['marks'] == 0 && $state['stars'] == 0);
    number($state['createdAt'], 1e14); number($state['lastAt'], 1e14);
    check($state['createdAt'] <= $state['lastAt']);
    check($state['lastAt'] <= ($now ?? (int) floor(microtime(true) * 1000)) + 120000, 'L’horloge de la partie est en avance. Recharge le jeu pour la synchroniser.');
    levels($state['machines'], array_fill(0, 16, 1000));
    levels($state['research'], [60,40,50,25,40,40]);
    $talentLimits = array_fill(0, 36, 5); $talentLimits[8] = 2;
    foreach ([9,24,28,29] as $i) $talentLimits[$i] = 1;
    levels($state['talents'], $talentLimits);
    foreach ($state['talents'] as $i => $rank) if ($rank > 0 && $i % 6 !== 0) check($state['talents'][$i - 1] > 0);
    levels($state['brandUpgrades'], array_fill(0, 6, 20)); levels($state['starUpgrades'], [20,20,20]);
    levels($state['relics'], array_fill(0, 12, 10)); levels($state['challenges'], array_fill(0, 6, 5)); levels($state['contracts'], [25,25,25]);
    check(is_array($state['recipes']) && array_is_list($state['recipes']) && count($state['recipes']) === 12);
    foreach ($state['recipes'] as $recipe) check(is_bool($recipe));
    check($state['recipes'][0]); integer($state['recipe'], 11); check($state['recipes'][$state['recipe']]);
    check(is_array($state['recipeProduction']) && array_is_list($state['recipeProduction']) && count($state['recipeProduction']) === 12);
    foreach ($state['recipeProduction'] as $production) number($production);
    integer($state['policy'], 3); integer($state['challenge'], 5, -1); integer($state['allocation'], 50); check($state['allocation'] % 5 === 0);
    if ($version === 1) {
        check(is_bool($state['repeatExpeditions']));
        check(is_array($state['auto'])); keys($state['auto'], ['enabled','strategy','reserve','target','nextAt']);
        check(is_bool($state['auto']['enabled'])); integer($state['auto']['strategy'], 2); integer($state['auto']['target'], 15);
        check(in_array($state['auto']['reserve'], [0,25,50,75], true)); number($state['auto']['nextAt'], 1e14);
    } else {
        check(is_array($state['batch']));
        keys($state['batch'], ['charges','at','used']);
        integer($state['batch']['charges'], 3);
        number($state['batch']['at'], (float) $state['lastAt'], (float) $state['createdAt']);
        integer($state['batch']['used'], 9007199254740991);
    }
    check(is_array($state['expeditions']) && array_is_list($state['expeditions']) && count($state['expeditions']) === 3);
    foreach ($state['expeditions'] as $trip) {
        if ($trip === null) continue;
        check(is_array($trip)); keys($trip, ['zone','cost','duration','reward','endAt']); integer($trip['zone'], 5);
        number($trip['cost']); number($trip['reward']); number($trip['duration'], 259200000, 1000); number($trip['endAt'], 1e14);
    }
    check(is_array($state['stats'])); keys($state['stats'], ['clicks','transmissions','brands','renaissances','expeditions','contracts','seconds','challengeWins']);
    foreach ($state['stats'] as $stat) number($stat, 9007199254740991);
    if ($version >= 4) {
        $achievements = $state['achievements'];
        check(is_array($achievements));
        keys($achievements, ['ranks','moulds','largestOrder','bestTransmission','stellarTransmissions','zones','batchBits']);
        levels($achievements['ranks'], array_fill(0, 15, 4));
        levels($achievements['batchBits'], array_fill(0, 12, 3));
        integer($achievements['moulds'], 9007199254740991);
        integer($achievements['largestOrder'], 1000);
        number($achievements['bestTransmission']);
        integer($achievements['stellarTransmissions'], 9007199254740991);
        check(is_array($achievements['zones']) && array_is_list($achievements['zones']) && count($achievements['zones']) === 6);
        foreach ($achievements['zones'] as $visited) check(is_bool($visited));
    }
    return $state;
}

// Espace privé dans la table déjà installée pour le hub : aucune migration SQL.
// Une écriture conditionnelle protège les autres appareils et garde la version précédente.
final class Saves
{
    private const SPACE = 'fabrique-v1';
    public function __construct(private \PDO $db) {}
    private function raw(int $user): ?string
    {
        $q = $this->db->prepare('SELECT settings_json FROM hub_user_settings WHERE user_id = ? AND namespace = ?');
        $q->execute([$user, self::SPACE]); $raw = $q->fetchColumn(); return $raw === false ? null : $raw;
    }
    private function decode(?string $raw): array
    {
        if ($raw === null) return ['revision'=>0,'state'=>null,'backup'=>null,'requestId'=>null,'hash'=>null];
        $data = json_decode($raw, true, 32, JSON_THROW_ON_ERROR);
        if (!is_array($data) || !is_int($data['revision'] ?? null) || !is_array($data['state'] ?? null)) throw new GameError('La sauvegarde en ligne doit être récupérée depuis une copie.', 503, 'damaged_save');
        return $data;
    }
    public function load(int $user): array
    {
        $data = $this->decode($this->raw($user));
        return ['revision'=>$data['revision'],'state'=>$data['state'],'backup'=>$data['backup'],'lastRequest'=>$data['requestId'],'serverNow'=>(int) floor(microtime(true)*1000)];
    }
    public function save(int $user, array $input): array
    {
        check(is_int($input['revision'] ?? null) && $input['revision'] >= 0 && $input['revision'] < 2147483646);
        check(is_string($input['requestId'] ?? null) && preg_match('/^[a-f0-9]{32}$/D', $input['requestId']) === 1);
        $reset = $input['reset'] ?? false;
        check(is_bool($reset));
        $state = validateState($input['state'] ?? null);
        $hash = hash('sha256', ($reset ? 'reset:' : '') . json_encode($state, JSON_THROW_ON_ERROR));
        $raw = $this->raw($user); $old = $this->decode($raw);
        if ($old['requestId'] === $input['requestId']) {
            check(hash_equals($old['hash'], $hash), 'Cette tentative de sauvegarde a changé. Recharge le jeu.');
            return ['revision'=>$old['revision'],'serverNow'=>(int) floor(microtime(true)*1000)];
        }
        $conflict = new GameError('Une autre partie a été sauvegardée sur ce compte. Choisis la version à reprendre.', 409, 'conflict');
        if ($old['revision'] !== $input['revision']) throw $conflict;
        check($state['version'] >= ($old['state']['version'] ?? 1), 'Cette partie a été mise à jour. Recharge le jeu avant de sauvegarder.');
        $next = json_encode(['revision'=>$old['revision']+1,'state'=>$state,'backup'=>$reset ? null : $old['state'],'requestId'=>$input['requestId'],'hash'=>$hash], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        check(strlen($next) <= 60000, 'La sauvegarde est trop volumineuse.');
        if ($raw === null) {
            $sql = 'INSERT INTO hub_user_settings (user_id, namespace, settings_json) VALUES (?, ?, ?) ';
            $sql .= $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'ON CONFLICT DO NOTHING' : 'ON DUPLICATE KEY UPDATE user_id = hub_user_settings.user_id';
            $q = $this->db->prepare($sql); $q->execute([$user,self::SPACE,$next]);
        } else {
            $type = $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'BLOB' : 'BINARY';
            $q = $this->db->prepare("UPDATE hub_user_settings SET settings_json = ? WHERE user_id = ? AND namespace = ? AND CAST(settings_json AS $type) = CAST(? AS $type)");
            $q->execute([$next,$user,self::SPACE,$raw]);
        }
        if ($q->rowCount() !== 1) throw $conflict;
        return ['revision'=>$old['revision']+1,'serverNow'=>(int) floor(microtime(true)*1000)];
    }
}
