<?php
declare(strict_types=1);
namespace Plateaux;

final class TaskError extends \RuntimeException
{
    public function __construct(string $message, public int $status = 503, public string $kind = 'unavailable') { parent::__construct($message); }
}
function id(mixed $value): string
{
    if (!is_string($value) || !preg_match('/^[a-f0-9]{32}$/D', $value)) throw new TaskError('Cette tâche est invalide.', 422, 'invalid_input');
    return $value;
}
function title(mixed $value): string
{
    if (!is_string($value) || strlen($value) > 640 || !preg_match('//u', $value) || preg_match('/[\x00-\x1f\x7f]/', $value)) throw new TaskError('Saisis une tâche de 160 caractères maximum, sur une seule ligne.', 422, 'invalid_input');
    $value = trim($value);
    if ($value === '' || preg_match('/^\s*$/u', $value) || preg_match_all('/./us', $value) > 160) throw new TaskError('Saisis une tâche de 160 caractères maximum.', 422, 'invalid_input');
    return $value;
}
function priority(mixed $value): string
{
    if (!is_string($value) || !in_array($value, ['high', 'normal', 'low'], true)) throw new TaskError('Choisis une des trois priorités.', 422, 'invalid_input');
    return $value;
}
function revision(mixed $value): int
{
    if (!is_int($value) || $value < 1 || $value > 2147483646) throw new TaskError('Recharge les tâches avant de réessayer.', 422, 'invalid_input');
    return $value;
}
function done(mixed $value): bool
{
    if (!is_bool($value)) throw new TaskError('L’état de la tâche est invalide.', 422, 'invalid_input');
    return $value;
}
function listName(mixed $value, bool $default = false): string
{
    if (!is_string($value) || strlen($value) > 168 || !preg_match('//u', $value) || preg_match('/[\x00-\x1f\x7f]/', $value)) {
        throw new TaskError('Saisis un nom de liste de 42 caractères maximum, sur une seule ligne.', 422, 'invalid_input');
    }
    $value = preg_replace('/^\s+|\s+$/u', '', $value);
    if ($value === '' || preg_match_all('/./us', $value) > 42) throw new TaskError('Saisis un nom de liste de 42 caractères maximum.', 422, 'invalid_input');
    if (preg_match('/^toutes les tâches$/iu', $value) || (!$default && strcasecmp($value, 'Rappels') === 0)) throw new TaskError('Ce nom de liste est déjà utilisé.', 409, 'list_name_taken');
    return $value;
}
final class Tasks
{
    // Le nom de la liste par défaut utilise la table existante. Ses tâches gardent list_id = NULL.
    private const DEFAULT_LIST_ROW = '00000000000000000000000000000000';
    private const LIST_ORDER = 'sort_position IS NULL, sort_position, created_at, id';

    public function __construct(private \PDO $db) {}
    private function transaction(callable $work): mixed
    {
        $this->db->beginTransaction();
        try {
            $result = $work();
            $this->db->commit();
            return $result;
        } catch (\Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }
    private function writeLock(): string
    {
        return $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? '' : ' FOR UPDATE';
    }
    public function notebook(int $user): array
    {
        return $this->transaction(fn() => ['tasks' => $this->all($user)] + $this->listCatalog($user));
    }
    private function publicTask(array $row): array
    {
        return ['id' => $row['id'], 'title' => $row['title'], 'priority' => $row['priority'], 'done' => (bool) $row['completed'], 'revision' => (int) $row['revision'], 'createdAt' => $row['created_at'], 'listId' => $row['list_id'], 'position' => (int) $row['position']];
    }
    public function listCatalog(int $user): array
    {
        $query = $this->db->prepare('SELECT id, name FROM todo_lists WHERE user_id = ? ORDER BY ' . self::LIST_ORDER);
        $query->execute([$user]);
        $lists = [];
        $defaultListName = 'Rappels';
        foreach ($query->fetchAll(\PDO::FETCH_ASSOC) as $list) {
            if ($list['id'] === self::DEFAULT_LIST_ROW) $defaultListName = $list['name'];
            else $lists[] = $list;
        }
        return ['lists' => $lists, 'defaultListName' => $defaultListName];
    }
    public function reorderLists(int $user, array $input): void
    {
        $previous = $input['previous'] ?? null;
        $order = $input['order'] ?? null;
        $invalid = new TaskError('L’ordre des listes est invalide.', 422, 'invalid_input');
        if (!is_array($previous) || !array_is_list($previous) || !is_array($order) || !array_is_list($order)
            || count($order) < 2 || count($order) > 2500 || count($previous) !== count($order)) {
            throw $invalid;
        }
        $previous = array_map(static fn($value) => id($value), $previous);
        $order = array_map(static fn($value) => id($value), $order);
        if (count(array_unique($order)) !== count($order) || array_diff($previous, $order) || array_diff($order, $previous)
            || in_array(self::DEFAULT_LIST_ROW, $order, true)) {
            throw $invalid;
        }

        $this->transaction(function () use ($user, $previous, $order) {
            $query = $this->db->prepare('SELECT id FROM todo_lists WHERE user_id = ? AND id <> ? ORDER BY ' . self::LIST_ORDER . $this->writeLock());
            $query->execute([$user, self::DEFAULT_LIST_ROW]);
            $current = $query->fetchAll(\PDO::FETCH_COLUMN);
            if ($current === $order) return;
            if ($current !== $previous) {
                throw new TaskError('Les listes ont changé sur un autre appareil. Réessaie avec l’ordre actualisé.', 409, 'conflict');
            }
            $update = $this->db->prepare('UPDATE todo_lists SET sort_position = ? WHERE user_id = ? AND id = ?');
            foreach ($order as $position => $id) $update->execute([$position + 1, $user, $id]);
        });
    }
    public function createList(int $user, array $input): array
    {
        $id = id($input['id'] ?? null);
        if ($id === self::DEFAULT_LIST_ROW) throw new TaskError('Cette liste est invalide.', 422, 'invalid_input');
        $name = listName($input['name'] ?? null);
        $sql = 'INSERT INTO todo_lists (user_id, id, name) VALUES (?, ?, ?) ';
        $sql .= $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'ON CONFLICT DO NOTHING' : 'ON DUPLICATE KEY UPDATE id = todo_lists.id';
        $this->db->prepare($sql)->execute([$user, $id, $name]);
        $list = $this->findList($user, $id);
        if (!$list) throw new TaskError('Une liste porte déjà ce nom.', 409, 'list_name_taken');
        return $list;
    }
    public function renameList(int $user, array $input): array
    {
        $default = ($input['id'] ?? null) === 'rappels';
        $id = $default ? self::DEFAULT_LIST_ROW : id($input['id'] ?? null);
        if (!$default && $id === self::DEFAULT_LIST_ROW) throw new TaskError('Cette liste est invalide.', 422, 'invalid_input');
        $current = $this->findList($user, $id);
        if (!$current && !$default) throw new TaskError('Cette liste n’est plus disponible.', 404, 'not_found');

        $name = listName($input['name'] ?? null, $default);
        $original = $current['name'] ?? 'Rappels';
        $result = ['id' => $default ? 'rappels' : $id, 'name' => $name];
        if ($name === $original) return $result;
        $conflict = new TaskError('Cette liste a changé sur un autre appareil. Vérifie son nom avant de réessayer.', 409, 'conflict');
        if (($input['previousName'] ?? null) !== $original) throw $conflict;

        try {
            if (!$current) {
                $this->db->prepare('INSERT INTO todo_lists (user_id, id, name) VALUES (?, ?, ?)')->execute([$user, $id, $name]);
                return $result;
            }
            $type = $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'BLOB' : 'BINARY';
            $query = $this->db->prepare("UPDATE todo_lists SET name = ? WHERE user_id = ? AND id = ? AND CAST(name AS $type) = CAST(? AS $type)");
            $query->execute([$name, $user, $id, $original]);
            if ($query->rowCount() === 1) return $result;
        } catch (\PDOException $error) {
            if ($error->getCode() !== '23000' || !in_array((int) ($error->errorInfo[1] ?? 0), [19, 1062, 2067], true)) throw $error;
            $latest = $this->findList($user, $id)['name'] ?? $original;
            if ($latest === $name) return $result;
            if ($latest !== $original) throw $conflict;
            throw new TaskError('Une liste porte déjà ce nom.', 409, 'list_name_taken');
        }
        if (($this->findList($user, $id)['name'] ?? null) === $name) return $result;
        throw $conflict;
    }
    public function removeList(int $user, array $input): void
    {
        $id = id($input['id'] ?? null);
        $operation = id($input['operation'] ?? null);
        if ($id === self::DEFAULT_LIST_ROW) throw new TaskError('La liste par défaut ne peut pas être supprimée.', 422, 'invalid_input');

        $this->transaction(function () use ($user, $id, $operation, $input) {
            $now = time();
            $this->db->prepare('DELETE FROM todo_list_deletions WHERE user_id = ? AND expires_at <= ?')->execute([$user, $now]);
            $previous = $this->findListDeletion($user, $operation);
            if ($previous) {
                if ($previous['list_id'] === $id && $previous['snapshot'] !== null) return;
                throw new TaskError('Cette suppression a déjà été annulée ou utilisée.', 409, 'conflict');
            }

            $query = $this->db->prepare('SELECT name, created_at, sort_position FROM todo_lists WHERE user_id = ? AND id = ?' . $this->writeLock());
            $query->execute([$user, $id]);
            $list = $query->fetch(\PDO::FETCH_ASSOC);
            if (!$list) throw new TaskError('Cette liste n’est plus disponible.', 404, 'not_found');
            if ($list['name'] !== ($input['name'] ?? null)) {
                throw new TaskError('Le nom de la liste a changé. Vérifie-le avant de réessayer.', 409, 'conflict');
            }

            $query = $this->db->prepare('SELECT id, priority, position FROM todo_tasks WHERE user_id = ? AND list_id = ? AND deleted_at IS NULL ORDER BY position, created_at, id' . $this->writeLock());
            $query->execute([$user, $id]);
            $moved = $query->fetchAll(\PDO::FETCH_ASSOC);
            $positions = [];
            $move = $this->db->prepare('UPDATE todo_tasks SET list_id = NULL, position = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ?');
            foreach ($moved as $task) {
                $priority = $task['priority'];
                $positions[$priority] ??= $this->nextPosition($user, null, $priority);
                $move->execute([$positions[$priority]++, $user, $task['id']]);
            }
            $snapshot = json_encode(['list' => $list, 'tasks' => $moved], JSON_THROW_ON_ERROR);
            $this->db->prepare('INSERT INTO todo_list_deletions (user_id, operation_id, list_id, snapshot, expires_at) VALUES (?, ?, ?, ?, ?)')
                ->execute([$user, $operation, $id, $snapshot, $now + 86400]);
            $this->db->prepare('DELETE FROM todo_lists WHERE user_id = ? AND id = ?')->execute([$user, $id]);
        });
    }
    public function restoreList(int $user, array $input): void
    {
        $operation = id($input['operation'] ?? null);
        $this->transaction(function () use ($user, $operation) {
            $removed = $this->findListDeletion($user, $operation);
            if (!$removed || (int) $removed['expires_at'] <= time()) {
                throw new TaskError('Cette suppression ne peut plus être annulée.', 404, 'not_found');
            }
            if ($removed['snapshot'] === null) return;
            $id = $removed['list_id'];
            $snapshot = json_decode($removed['snapshot'], true, 8, JSON_THROW_ON_ERROR);
            try {
                $this->db->prepare('INSERT INTO todo_lists (user_id, id, name, created_at, sort_position) VALUES (?, ?, ?, ?, ?)')
                    ->execute([$user, $id, $snapshot['list']['name'], $snapshot['list']['created_at'], $snapshot['list']['sort_position'] ?? null]);
            } catch (\PDOException $error) {
                if ($error->getCode() !== '23000' || !in_array((int) ($error->errorInfo[1] ?? 0), [19, 1062, 2067], true)) throw $error;
                throw new TaskError('Une liste porte déjà ce nom. Renomme-la avant de réessayer.', 409, 'list_name_taken');
            }
            $move = $this->db->prepare('UPDATE todo_tasks SET list_id = ?, position = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND list_id IS NULL AND deleted_at IS NULL');
            foreach ($snapshot['tasks'] as $task) {
                $move->execute([$id, $task['position'], $user, $task['id']]);
            }
            $this->db->prepare('UPDATE todo_list_deletions SET snapshot = NULL WHERE user_id = ? AND operation_id = ?')->execute([$user, $operation]);
        });
    }
    private function findListDeletion(int $user, string $operation): array|false
    {
        $query = $this->db->prepare('SELECT list_id, snapshot, expires_at FROM todo_list_deletions WHERE user_id = ? AND operation_id = ?' . $this->writeLock());
        $query->execute([$user, $operation]);
        return $query->fetch(\PDO::FETCH_ASSOC);
    }
    private function findList(int $user, string $id, bool $lock = false): array|false
    {
        $query = $this->db->prepare('SELECT id, name FROM todo_lists WHERE user_id = ? AND id = ?' . ($lock ? $this->writeLock() : ''));
        $query->execute([$user, $id]);
        return $query->fetch(\PDO::FETCH_ASSOC);
    }
    private function listId(int $user, mixed $value, bool $lock = false): ?string
    {
        if ($value === null) return null;
        $id = id($value);
        if ($id === self::DEFAULT_LIST_ROW || !$this->findList($user, $id, $lock)) throw new TaskError('Cette liste n’est plus disponible.', 404, 'not_found');
        return $id;
    }
    public function all(int $user): array
    {
        $query = $this->db->prepare('SELECT id, title, priority, completed, revision, created_at, list_id, position FROM todo_tasks WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC');
        $query->execute([$user]);
        return array_map($this->publicTask(...), $query->fetchAll(\PDO::FETCH_ASSOC));
    }
    private function find(int $user, string $id, bool $includeDeleted = false): array
    {
        $query = $this->db->prepare('SELECT * FROM todo_tasks WHERE user_id = ? AND id = ?' . ($includeDeleted ? '' : ' AND deleted_at IS NULL'));
        $query->execute([$user, $id]);
        $row = $query->fetch(\PDO::FETCH_ASSOC);
        if (!$row) throw new TaskError('Cette tâche n’est plus disponible.', 404, 'not_found');
        return $row;
    }
    public function create(int $user, array $input): array
    {
        $id = id($input['id'] ?? null);
        $name = title($input['title'] ?? null);
        $priority = priority($input['priority'] ?? 'high');
        return $this->transaction(function () use ($user, $id, $name, $priority, $input) {
            return $this->insertTask($user, $id, $name, $priority, $this->listId($user, $input['listId'] ?? null, true));
        });
    }
    private function insertTask(int $user, string $id, string $title, string $priority, ?string $list): array
    {
        $values = [$user, $id, $title, $priority, $list];
        // Réutiliser le même identifiant après une coupure ne crée pas un doublon.
        $values[] = $this->nextPosition($user, $values[4], $values[3]);
        $sql = 'INSERT INTO todo_tasks (user_id, id, title, priority, list_id, position) VALUES (?, ?, ?, ?, ?, ?) ';
        $sql .= $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'ON CONFLICT(user_id, id) DO NOTHING' : 'ON DUPLICATE KEY UPDATE id = VALUES(id)';
        $this->db->prepare($sql)->execute($values);
        $row = $this->find($user, $id, true);
        if ($row['deleted_at'] !== null) throw new TaskError('Cette tâche a déjà été supprimée. Recharge les tâches avant de recommencer.', 409, 'conflict');
        return $this->publicTask($row);
    }
    public function update(int $user, array $input): array
    {
        $id = id($input['id'] ?? null);
        $version = revision($input['revision'] ?? null);
        $previous = $this->find($user, $id);
        if (array_key_exists('listId', $input)) throw new TaskError('La liste d’une tâche est définie à sa création.', 422, 'invalid_input');
        $priority = array_key_exists('priority', $input) ? priority($input['priority']) : $previous['priority'];
        $completed = array_key_exists('done', $input) ? done($input['done']) : (bool) $previous['completed'];
        $position = $priority !== $previous['priority'] || (!$completed && (bool) $previous['completed'])
            ? $this->nextPosition($user, $previous['list_id'], $priority) : (int) $previous['position'];
        $query = $this->db->prepare('UPDATE todo_tasks SET priority = ?, completed = ?, position = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL');
        $query->execute([$priority, (int) $completed, $position, $user, $id, $version]);
        if ($query->rowCount() !== 1) throw new TaskError('Cette tâche a changé sur un autre appareil. La liste a été actualisée ; réessaie ton action.', 409, 'conflict');
        return $this->publicTask($this->find($user, $id));
    }
    public function remove(int $user, array $input): array
    {
        $id = id($input['id'] ?? null);
        $version = revision($input['revision'] ?? null);
        $this->find($user, $id);
        $query = $this->db->prepare('UPDATE todo_tasks SET deleted_at = CURRENT_TIMESTAMP, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL');
        $query->execute([$user, $id, $version]);
        if ($query->rowCount() !== 1) throw new TaskError('Cette tâche a changé sur un autre appareil. Recharge les tâches avant de réessayer.', 409, 'conflict');
        return $this->publicTask($this->find($user, $id, true));
    }
    private function nextPosition(int $user, ?string $list, string $priority): int
    {
        $query = $this->db->prepare('SELECT COALESCE(MAX(position), 0) + 1 FROM todo_tasks WHERE user_id = ? AND (list_id = ? OR (list_id IS NULL AND ? IS NULL)) AND priority = ? AND completed = 0 AND deleted_at IS NULL');
        $query->execute([$user, $list, $list, $priority]);
        return (int) $query->fetchColumn();
    }
    public function reorder(int $user, array $input): array
    {
        // Le groupe complet et ses versions empêchent d’écraser un ordre plus récent.
        if (!array_key_exists('listId', $input)) throw new TaskError('Choisis une liste à réorganiser.', 422, 'invalid_input');
        $list = $this->listId($user, $input['listId']);
        $priority = priority($input['priority'] ?? null);
        $items = $input['tasks'] ?? null;
        if (!is_array($items) || !array_is_list($items) || count($items) < 2 || count($items) > 2500) throw new TaskError('Le groupe de tâches est invalide.', 422, 'invalid_input');
        $expected = [];
        foreach ($items as $item) {
            if (!is_array($item)) throw new TaskError('Le groupe de tâches est invalide.', 422, 'invalid_input');
            $id = id($item['id'] ?? null);
            if (isset($expected[$id])) throw new TaskError('Une tâche apparaît plusieurs fois.', 422, 'invalid_input');
            $expected[$id] = revision($item['revision'] ?? null);
        }
        $this->db->beginTransaction();
        try {
            $lock = $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? '' : ' FOR UPDATE';
            $query = $this->db->prepare('SELECT * FROM todo_tasks WHERE user_id = ? AND (list_id = ? OR (list_id IS NULL AND ? IS NULL)) AND priority = ? AND completed = 0 AND deleted_at IS NULL ORDER BY id' . $lock);
            $query->execute([$user, $list, $list, $priority]);
            $rows = $query->fetchAll(\PDO::FETCH_ASSOC);
            $conflict = new TaskError('Ces tâches ont changé sur un autre appareil. La liste a été actualisée ; réessaie le déplacement.', 409, 'conflict');
            if (count($rows) !== count($expected)) throw $conflict;
            $byId = [];
            foreach ($rows as $row) {
                if (($expected[$row['id']] ?? null) !== (int) $row['revision']) throw $conflict;
                $byId[$row['id']] = $row;
            }
            $update = $this->db->prepare('UPDATE todo_tasks SET position = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL');
            $result = [];
            $position = 0;
            foreach ($expected as $id => $version) {
                $row = $byId[$id];
                $position++;
                if ((int) $row['position'] !== $position) {
                    $update->execute([$position, $user, $id, $version]);
                    if ($update->rowCount() !== 1) throw $conflict;
                    $row['position'] = $position;
                    $row['revision'] = $version + 1;
                }
                $result[] = $this->publicTask($row);
            }
            $this->db->commit();
            return $result;
        } catch (\Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }
}
