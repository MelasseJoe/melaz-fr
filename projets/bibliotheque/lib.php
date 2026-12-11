<?php
declare(strict_types=1);
namespace Bibliotheque;

final class LibraryError extends \RuntimeException
{
    public function __construct(string $message, public int $status = 503, public string $kind = 'unavailable', public int $retryAfter = 2) { parent::__construct($message); }
}

function today(): string { return (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Paris')))->format('Y-m-d'); }
function text(mixed $value, int $max, string $label, bool $required = true): string
{
    if (!is_string($value) || !preg_match('//u', $value) || strlen($value) > $max * 4 || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/', $value)) throw new LibraryError($label . ' est invalide.', 422, 'invalid_input');
    $value = trim($value);
    if (($required && $value === '') || preg_match_all('/./us', $value) > $max) throw new LibraryError($label . ' est trop long ou vide.', 422, 'invalid_input');
    return $value;
}
function date(mixed $value, ?string $now = null): string
{
    if (!is_string($value) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1]) || $value < '1900-01-01' || $value > ($now ?? today())) throw new LibraryError('Choisis une date de fin existante, entre 1900 et aujourd’hui.', 422, 'invalid_input');
    return $value;
}
function id(mixed $value): string
{
    if (!is_string($value) || !preg_match('/^[a-f0-9]{32}$/D', $value)) throw new LibraryError('Ce livre n’est pas reconnu.', 422, 'invalid_input');
    return $value;
}
function revision(mixed $value): int
{
    if (!is_int($value) || $value < 1 || $value > 2147483646) throw new LibraryError('Recharge la fiche avant de réessayer.', 422, 'invalid_input');
    return $value;
}
function key(mixed $value, string $type): ?string
{
    if ($value === null || $value === '') return null;
    $pattern = $type === 'work' ? '~^/works/OL[0-9]+W$~D' : '~^/books/OL[0-9]+M$~D';
    if (!is_string($value) || strlen($value) > 50 || !preg_match($pattern, $value)) throw new LibraryError('La référence Open Library est invalide.', 422, 'invalid_input');
    return $value;
}
function coverId(mixed $value): ?int
{
    if ($value === null) return null;
    if (!is_int($value) || $value < 1 || $value > 2147483647) throw new LibraryError('La couverture est invalide.', 422, 'invalid_input');
    return $value;
}

function rating(mixed $value): ?float
{
    if ($value === null) return null;
    if ((!is_int($value) && !is_float($value)) || !is_finite((float) $value) || $value < 0.5 || $value > 5 || floor($value * 2) !== $value * 2.0) throw new LibraryError('Choisis une note de 0,5 à 5 par pas de 0,5.', 422, 'invalid_input');
    return (float) $value;
}

function anilistId(mixed $value): ?int
{
    if ($value === null) return null;
    if (!is_int($value) || $value < 1 || $value > 2147483647) throw new LibraryError('La référence AniList est invalide.', 422, 'invalid_input');
    return $value;
}
function anilistCover(mixed $value): ?string
{
    if ($value === null || $value === '') return null;
    if (!is_string($value) || strlen($value) > 500 || !preg_match('~^https://s4\.anilist\.co/file/anilistcdn/media/manga/cover/(?:small|medium|large)/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)$~D', $value)) throw new LibraryError('La couverture AniList est invalide.', 422, 'invalid_input');
    return $value;
}

final class Books
{
    public function __construct(private \PDO $db) {}
    private function publicBook(array $row): array
    {
        if (!array_key_exists('rating', $row)) throw new LibraryError('La notation nécessite la mise à jour de la base. Importe projets/bibliotheque/upgrade-rating.sql.', 503, 'setup_required');
        return ['id' => $row['id'], 'title' => $row['title'], 'author' => $row['author'], 'date' => $row['finished_on'], 'note' => $row['note'], 'rating' => $row['rating'] === null ? null : (float) $row['rating'], 'workKey' => $row['work_key'], 'editionKey' => $row['edition_key'], 'coverId' => $row['cover_id'] === null ? null : (int) $row['cover_id'], 'kind' => $row['kind'] ?? 'book', 'anilistId' => isset($row['anilist_id']) ? (int) $row['anilist_id'] : null, 'coverUrl' => $row['cover_url'] ?? null, 'revision' => (int) $row['revision']];
    }
    public function all(int $user): array
    {
        $q = $this->db->prepare('SELECT * FROM library_books WHERE user_id = ? AND deleted_at IS NULL ORDER BY finished_on DESC, created_at DESC, id');
        $q->execute([$user]); return array_map($this->publicBook(...), $q->fetchAll(\PDO::FETCH_ASSOC));
    }
    private function find(int $user, string $id, bool $deleted = false): array
    {
        $q = $this->db->prepare('SELECT * FROM library_books WHERE user_id = ? AND id = ?' . ($deleted ? '' : ' AND deleted_at IS NULL'));
        $q->execute([$user, $id]); $row = $q->fetch(\PDO::FETCH_ASSOC);
        if (!$row) throw new LibraryError('Ce livre n’est plus dans ta bibliothèque.', 404, 'not_found');
        return $row;
    }
    public function create(int $user, array $input): array
    {
        $id = id($input['id'] ?? null);
        $kind = $input['kind'] ?? 'book';
        if (!in_array($kind, ['book', 'manhwa'], true)) throw new LibraryError('Le type de lecture est invalide.', 422, 'invalid_input');
        $anilist = anilistId($input['anilistId'] ?? null);
        $image = anilistCover($input['coverUrl'] ?? null);
        if (($kind === 'book' && ($anilist !== null || $image !== null)) || ($kind === 'manhwa' && (!empty($input['workKey']) || !empty($input['editionKey']) || isset($input['coverId'])))) throw new LibraryError('Les références du catalogue ne correspondent pas au type de lecture.', 422, 'invalid_input');
        $values = [$user, $id, text($input['title'] ?? null, 200, 'Le titre'), text($input['author'] ?? null, 200, 'Le nom de l’auteur'), date($input['date'] ?? null), text($input['note'] ?? '', 2000, 'Le souvenir', false), key($input['workKey'] ?? null, 'work'), key($input['editionKey'] ?? null, 'edition'), coverId($input['coverId'] ?? null), rating($input['rating'] ?? null)];
        // Une nouvelle tentative réseau utilise le même identifiant et ne crée pas de doublon.
        $sql = 'INSERT INTO library_books (user_id,id,title,author,finished_on,note,work_key,edition_key,cover_id,rating) VALUES (?,?,?,?,?,?,?,?,?,?) ';
        if ($kind === 'manhwa') {
            $sql = 'INSERT INTO library_books (user_id,id,title,author,finished_on,note,work_key,edition_key,cover_id,rating,kind,anilist_id,cover_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ';
            array_push($values, $kind, $anilist, $image);
        }
        $sql .= $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite' ? 'ON CONFLICT(user_id,id) DO NOTHING' : 'ON DUPLICATE KEY UPDATE id = VALUES(id)';
        $this->db->prepare($sql)->execute($values);
        $row = $this->find($user, $id, true);
        if ($row['deleted_at'] !== null) throw new LibraryError('Ce livre a été retiré. Recommence son ajout.', 409, 'conflict');
        return $this->publicBook($row);
    }
    public function update(int $user, array $input): array
    {
        $id = id($input['id'] ?? null); $version = revision($input['revision'] ?? null);
        $previous = $this->find($user, $id);
        $edition = $previous['edition_key'];
        $cover = $previous['cover_id'];
        $title = $previous['title'];
        if (array_key_exists('editionKey', $input)) {
            $edition = key($input['editionKey'], 'edition');
            if ($edition === null || $previous['work_key'] === null) throw new LibraryError('Choisis une édition du livre.', 422, 'invalid_input');
            $cover = coverId($input['coverId'] ?? null);
            $title = text($input['title'] ?? $title, 200, 'Le titre');
        }
        $q = $this->db->prepare('UPDATE library_books SET finished_on = ?, note = ?, rating = ?, edition_key = ?, cover_id = ?, title = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL');
        $q->execute([date($input['date'] ?? null), text($input['note'] ?? $previous['note'], 2000, 'Le souvenir', false), rating(array_key_exists('rating', $input) ? $input['rating'] : ($previous['rating'] === null ? null : (float) $previous['rating'])), $edition, $cover, $title, $user, $id, $version]);
        if ($q->rowCount() !== 1) throw new LibraryError('Ce livre a changé sur un autre appareil. Recharge la bibliothèque avant de réessayer.', 409, 'conflict');
        return $this->publicBook($this->find($user, $id));
    }
    public function remove(int $user, array $input): array
    {
        $id = id($input['id'] ?? null); $version = revision($input['revision'] ?? null);
        $this->find($user, $id);
        $q = $this->db->prepare('UPDATE library_books SET deleted_at = CURRENT_TIMESTAMP, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL');
        $q->execute([$user, $id, $version]);
        if ($q->rowCount() !== 1) throw new LibraryError('Ce livre a changé sur un autre appareil. Recharge la bibliothèque avant de réessayer.', 409, 'conflict');
        return $this->publicBook($this->find($user, $id, true));
    }
    public function restore(int $user, array $input): array
    {
        $id = id($input['id'] ?? null); $version = revision($input['revision'] ?? null);
        $row = $this->find($user, $id, true);
        if ($row['deleted_at'] === null) throw new LibraryError('Ce livre est déjà dans ta bibliothèque.', 409, 'conflict');
        $q = $this->db->prepare('UPDATE library_books SET deleted_at = NULL, revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NOT NULL');
        $q->execute([$user, $id, $version]);
        if ($q->rowCount() !== 1) throw new LibraryError('Ce livre a changé sur un autre appareil. Recharge la bibliothèque.', 409, 'conflict');
        return $this->publicBook($this->find($user, $id));
    }
}

const SEARCH_PAGE_SIZE = 24;

final class HiddenRecommendations
{
    private const NAMESPACE = 'bibliotheque-hidden';

    public function __construct(private \PDO $db) {}

    public function entries(int $user): array
    {
        $query = $this->db->prepare('SELECT settings_json FROM hub_user_settings WHERE user_id = ? AND namespace = ?');
        $query->execute([$user, self::NAMESPACE]);
        return json_decode((string) $query->fetchColumn(), true) ?? [];
    }

    private function keyFor(mixed $kind, mixed $reference): string
    {
        $id = match ($kind) {
            'book' => key($reference, 'work'),
            'manhwa' => anilistId($reference),
            default => null,
        };
        if ($id === null) throw new LibraryError('Cette recommandation est invalide.', 422, 'invalid_input');
        return $kind === 'book' ? 'book_' . substr($id, 7) : 'manhwa_' . $id;
    }

    public function hide(int $user, mixed $kind, mixed $reference, mixed $title = null, mixed $author = null): string
    {
        $id = $this->keyFor($kind, $reference);
        $value = $title === null ? 1 : [
            'title' => text($title, 200, 'Le titre'),
            'author' => text($author ?? '', 200, 'Le nom de l’auteur', false),
        ];
        // Une seule mise à jour atomique conserve les masquages effectués depuis d’autres onglets.
        $operation = $title === null ? 'JSON_INSERT' : 'JSON_SET';
        $update = $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite'
            ? "ON CONFLICT(user_id, namespace) DO UPDATE SET settings_json = $operation(settings_json, ?, JSON(?))"
            : "ON DUPLICATE KEY UPDATE settings_json = $operation(settings_json, ?, JSON_EXTRACT(?, '$'))";
        $query = $this->db->prepare('INSERT INTO hub_user_settings (user_id, namespace, settings_json) VALUES (?, ?, ?) ' . $update);
        $query->execute([$user, self::NAMESPACE, json_encode([$id => $value], JSON_THROW_ON_ERROR), '$.' . $id, json_encode($value, JSON_THROW_ON_ERROR)]);
        return $id;
    }

    public function restore(int $user, mixed $kind, mixed $reference): string
    {
        $id = $this->keyFor($kind, $reference);
        $query = $this->db->prepare('UPDATE hub_user_settings SET settings_json = JSON_REMOVE(settings_json, ?) WHERE user_id = ? AND namespace = ?');
        $query->execute(['$.' . $id, $user, self::NAMESPACE]);
        return $id;
    }
}

function catalogFacets(array $doc): array
{
    $subjects = is_array($doc['subject'] ?? null) ? $doc['subject'] : [];
    return [
        'catalogTitle' => is_string($doc['title'] ?? null) ? $doc['title'] : '',
        'subjects' => array_slice(array_values(array_filter($subjects,
            static fn($subject) => is_string($subject) && strlen($subject) <= 120 && !preg_match('/[\x00-\x1f\x7f]/', $subject))), 0, 60),
        'authors' => array_values(array_filter(is_array($doc['author_key'] ?? null) ? $doc['author_key'] : [],
            static fn($author) => is_string($author) && preg_match('/^OL[0-9]{1,14}A$/D', $author))),
    ];
}

function normalizeSearch(array $data): array
{
    if (!isset($data['docs']) || !is_array($data['docs'])) throw new LibraryError('Open Library a renvoyé une réponse inattendue. Réessaie dans un instant.');
    $result = []; $seen = [];
    foreach (array_slice($data['docs'], 0, SEARCH_PAGE_SIZE) as $doc) {
        if (!is_array($doc)) continue;
        try {
            $work = $doc['key'] ?? null;
            if (is_string($work) && preg_match('/^OL\d+W$/D', $work)) $work = '/works/' . $work;
            $work = key($work, 'work'); if (!$work || isset($seen[$work])) continue;
            $edition = $doc['editions']['docs'][0] ?? [];
            if (!is_array($edition)) $edition = [];
            $title = text($edition['title'] ?? $doc['title'] ?? null, 200, 'Le titre');
            $authors = array_filter(is_array($doc['author_name'] ?? null) ? $doc['author_name'] : [], 'is_string');
            $author = text(implode(', ', array_slice($authors, 0, 3)) ?: 'Auteur non renseigné', 200, 'Le nom de l’auteur');
            $editionKey = $edition['key'] ?? null;
            if (!$editionKey && is_string($doc['cover_edition_key'] ?? null)) $editionKey = '/books/' . $doc['cover_edition_key'];
            $cover = $editionKey ? ($edition['cover_i'] ?? $edition['covers'][0] ?? null) : ($doc['cover_i'] ?? null);
            if (!is_int($cover) || $cover < 1 || $cover > 2147483647) $cover = null;
            $result[] = ['workKey' => $work, 'editionKey' => key($editionKey, 'edition'), 'title' => $title, 'author' => $author, 'coverId' => $cover]; $seen[$work] = true;
        } catch (LibraryError) { continue; }
    }
    return $result;
}

function normalizeEditions(array $data, string $work, int $offset): array
{
    if (!isset($data['entries']) || !is_array($data['entries']) || !array_is_list($data['entries'])) {
        throw new LibraryError('Les éditions de ce livre n’ont pas pu être lues. Réessaie dans un instant.');
    }
    $editions = [];
    $seen = [];
    foreach (array_slice($data['entries'], 0, 30) as $entry) {
        if (!is_array($entry)) continue;
        try {
            $editionKey = key($entry['key'] ?? null, 'edition');
            if (!$editionKey || isset($seen[$editionKey])) continue;
            if (isset($entry['works']) && (!is_array($entry['works']) || !in_array($work, array_column($entry['works'], 'key'), true))) continue;
            $publishers = array_filter(is_array($entry['publishers'] ?? null) ? $entry['publishers'] : [], 'is_string');
            $languages = [];
            foreach (is_array($entry['languages'] ?? null) ? $entry['languages'] : [] as $language) {
                if (is_array($language) && is_string($language['key'] ?? null) && preg_match('~^/languages/([a-z]{2,3})$~D', $language['key'], $match)) $languages[] = $match[1];
            }
            $isbn = null;
            foreach (['isbn_13', 'isbn_10'] as $field) {
                foreach (is_array($entry[$field] ?? null) ? $entry[$field] : [] as $value) {
                    if (is_string($value) && preg_match('/^(?:\d{13}|\d{9}[0-9Xx])$/D', $value)) { $isbn = strtoupper($value); break 2; }
                }
            }
            $cover = null;
            foreach (is_array($entry['covers'] ?? null) ? $entry['covers'] : [] as $value) {
                if (is_int($value) && $value > 0 && $value <= 2147483647) { $cover = $value; break; }
            }
            $editions[] = [
                'workKey' => $work,
                'editionKey' => $editionKey,
                'title' => text($entry['title'] ?? null, 200, 'Le titre'),
                'coverId' => $cover,
                'publisher' => text(implode(', ', array_slice($publishers, 0, 2)), 400, 'L’éditeur', false),
                'publishDate' => text($entry['publish_date'] ?? '', 100, 'La date de publication', false),
                'languages' => array_values(array_unique($languages)),
                'isbn' => $isbn,
                'format' => text($entry['physical_format'] ?? '', 100, 'Le format', false),
            ];
            $seen[$editionKey] = true;
        } catch (LibraryError) { continue; }
    }
    $count = count($data['entries']);
    $total = is_int($data['size'] ?? null) && $data['size'] >= 0 ? $data['size'] : null;
    $more = $count > 0 && ($total !== null ? $offset + $count < $total : isset($data['links']['next']));
    return ['editions' => $editions, 'total' => $total, 'nextOffset' => $more ? $offset + $count : null];
}

function normalizeManhwa(array $response): array
{
    $media = $response['data']['Page']['media'] ?? null;
    if (!empty($response['errors']) || !is_array($media) || !array_is_list($media)) throw new LibraryError('La réponse AniList n’a pas pu être lue. Réessaie dans un instant.');
    $result = []; $seen = [];
    foreach (array_slice($media, 0, SEARCH_PAGE_SIZE) as $entry) {
        if (!is_array($entry) || ($entry['countryOfOrigin'] ?? null) !== 'KR' || ($entry['type'] ?? null) !== 'MANGA' || ($entry['isAdult'] ?? true) !== false) continue;
        try {
            $id = anilistId($entry['id'] ?? null);
            if ($id === null || isset($seen[$id])) continue;
            $title = ($entry['title']['english'] ?? null) ?: (($entry['title']['romaji'] ?? null) ?: ($entry['title']['native'] ?? null));
            $authors = [];
            foreach ($entry['staff']['edges'] ?? [] as $edge) {
                if (!is_array($edge) || !preg_match('/story|art|original creator|author/i', $edge['role'] ?? '')) continue;
                $name = $edge['node']['name']['full'] ?? null;
                if (is_string($name) && trim($name) !== '') $authors[] = trim($name);
            }
            // Une image absente conserve la même couverture typographique que les livres.
            try { $image = anilistCover($entry['coverImage']['extraLarge'] ?? $entry['coverImage']['large'] ?? null); } catch (LibraryError) { $image = null; }
            $result[] = ['kind' => 'manhwa', 'anilistId' => $id, 'title' => text($title, 200, 'Le titre'), 'author' => text(implode(', ', array_slice(array_unique($authors), 0, 3)) ?: 'Auteur non renseigné', 200, 'Le nom de l’auteur'), 'coverUrl' => $image, 'workKey' => null, 'editionKey' => null, 'coverId' => null];
            $seen[$id] = true;
        } catch (LibraryError) { continue; }
    }
    return $result;
}

final class Catalog
{
    private ?\Closure $transport;
    public function __construct(private string $directory, ?callable $transport = null) { $this->transport = $transport ? \Closure::fromCallable($transport) : null; }
    public function search(string $query): array
    {
        return $this->searchPage($query, 1)['books'];
    }
    public function searchPage(string $query, int $page): array
    {
        $query = text($query, 160, 'La recherche');
        if (preg_match_all('/./us', $query) < 2) throw new LibraryError('Saisis au moins deux caractères.', 422, 'invalid_input');
        $url = 'https://openlibrary.org/search.json?' . http_build_query(['q' => $query, 'lang' => 'fr', 'limit' => SEARCH_PAGE_SIZE, 'page' => $page, 'fields' => 'key,title,author_name,cover_i,cover_edition_key,editions'], '', '&', PHP_QUERY_RFC3986);
        return $this->cached('fr:v4:' . $page . ':' . strtolower($query), $url, static function (array $data) use ($page): array {
            $books = normalizeSearch($data);
            $total = $data['numFound'] ?? $data['num_found'] ?? null;
            $hasMore = count($data['docs']) > 0 && (is_int($total) ? $total > $page * SEARCH_PAGE_SIZE : count($data['docs']) === SEARCH_PAGE_SIZE);
            return ['books' => $books, 'nextPage' => $hasMore && $page < 1000 ? $page + 1 : null];
        });
    }
    private function bookWorkSearch(array $works, string $fields, callable $normalize): array
    {
        if (!$works || count($works) > SEARCH_PAGE_SIZE) throw new LibraryError('La liste de lectures est invalide.', 422, 'invalid_input');
        $works = array_unique(array_map(static function ($work) {
            return key($work, 'work') ?? throw new LibraryError('Cette lecture est invalide.', 422, 'invalid_input');
        }, $works));
        sort($works);
        $query = 'key:("' . implode('" OR "', $works) . '")';
        return $this->bookRecommendationSearch($query, $fields, count($works), $normalize);
    }
    public function bookRecommendationSeeds(array $works): array
    {
        return $this->bookWorkSearch($works, 'key,title,subject,author_key', static function (array $docs): array {
            $seeds = [];
            foreach ($docs as $doc) {
                $work = $doc['key'] ?? null;
                if (is_string($work) && preg_match('~^(?:/works/)?(OL[0-9]+W)$~D', $work, $matches)) {
                    $seeds['/works/' . $matches[1]] = catalogFacets($doc);
                }
            }
            return ['seeds' => (object) $seeds];
        });
    }
    public function hiddenBookDetails(array $works): array
    {
        return $this->bookWorkSearch($works, 'key,title,author_name,editions',
            static fn(array $docs) => ['books' => normalizeSearch(['docs' => $docs])]);
    }
    public function bookRecommendations(array $subjects, array $authors, bool $french): array
    {
        if (count($subjects) > 10 || count($authors) > 6) throw new LibraryError('La sélection de thèmes est invalide.', 422, 'invalid_input');
        $terms = [];
        foreach ($subjects as $subject) {
            $subject = text($subject, 120, 'Le thème');
            $terms[] = 'subject:"' . addcslashes($subject, '\\"') . '"';
        }
        foreach ($authors as $author) {
            if (!is_string($author) || !preg_match('/^OL[0-9]{1,14}A$/D', $author)) throw new LibraryError('La référence d’auteur est invalide.', 422, 'invalid_input');
            $terms[] = 'author_key:' . $author;
        }
        if (!$terms) return ['books' => []];
        $terms = array_unique($terms);
        sort($terms);
        $query = '(' . implode(' OR ', $terms) . ')' . ($french ? ' AND language:fre' : '');
        return $this->bookRecommendationSearch($query, 'key,title,author_name,author_key,cover_i,cover_edition_key,editions,subject,language', SEARCH_PAGE_SIZE, static function (array $docs) use ($french): array {
            $metadata = [];
            foreach ($docs as $doc) {
                $work = $doc['key'] ?? null;
                if (!is_string($work)) continue;
                $work = str_starts_with($work, '/works/') ? $work : '/works/' . $work;
                $languages = is_array($doc['language'] ?? null) ? $doc['language'] : [];
                $metadata[$work] = catalogFacets($doc) + ['french' => $french || (bool) array_intersect(['fre', 'fra', 'fr'], $languages)];
            }
            $books = array_map(static fn(array $book) => $book + ($metadata[$book['workKey']] ?? []), normalizeSearch(['docs' => $docs]));
            return ['books' => $books];
        });
    }
    private function bookRecommendationSearch(string $query, string $fields, int $limit, callable $normalize): array
    {
        $url = 'https://openlibrary.org/search.json?' . http_build_query(['q' => $query, 'lang' => 'fr', 'limit' => $limit, 'fields' => $fields], '', '&', PHP_QUERY_RFC3986);
        return $this->cached('book-recommendations:v2:' . $url, $url, static function (array $data) use ($normalize): array {
            if (!is_array($data['docs'] ?? null)) throw new LibraryError('Open Library a renvoyé une réponse inattendue.');
            return $normalize($data['docs']);
        });
    }
    public function manhwa(string $query): array
    {
        return $this->manhwaPage($query, 1)['books'];
    }
    public function manhwaPage(string $query, int $page): array
    {
        $query = text($query, 160, 'La recherche');
        if (preg_match_all('/./us', $query) < 2) throw new LibraryError('Saisis au moins deux caractères.', 422, 'invalid_input');
        $payload = ['query' => 'query ($search: String!, $page: Int!) { Page(page: $page, perPage: ' . SEARCH_PAGE_SIZE . ') { pageInfo { hasNextPage } media(search: $search, type: MANGA, countryOfOrigin: "KR", format_in: [MANGA, ONE_SHOT], isAdult: false, sort: SEARCH_MATCH) { id type countryOfOrigin isAdult title { english romaji native } coverImage { extraLarge large } staff(perPage: 25) { edges { role node { name { full } } } } } } }', 'variables' => ['search' => $query, 'page' => $page]];
        return $this->cached('anilist:v3:' . $page . ':' . strtolower($query), 'https://graphql.anilist.co', static function (array $data) use ($page): array {
            $books = normalizeManhwa($data);
            $hasMore = ($data['data']['Page']['pageInfo']['hasNextPage'] ?? false) === true;
            return ['books' => $books, 'nextPage' => $hasMore && $page < 1000 ? $page + 1 : null];
        }, $payload);
    }
    public function manhwaRecommendations(?int $seed, int $page): array
    {
        $fields = 'id type format countryOfOrigin isAdult title { english romaji native } coverImage { extraLarge large } staff(perPage: 8) { edges { role node { name { full } } } }';
        $limit = SEARCH_PAGE_SIZE;
        if ($seed === null) {
            $payload = ['query' => "{ Page(perPage: $limit) { media(type: MANGA, countryOfOrigin: \"KR\", format_in: [MANGA, ONE_SHOT], isAdult: false, sort: POPULARITY_DESC) { $fields } } }"];
        } else {
            $payload = [
                'query' => 'query ($id: Int!, $page: Int!) { Media(id: $id, type: MANGA) { recommendations(page: $page, perPage: ' . $limit . ', sort: RATING_DESC) { pageInfo { hasNextPage } nodes { mediaRecommendation { ' . $fields . ' } } } } }',
                'variables' => ['id' => $seed, 'page' => $page],
            ];
        }
        $cacheKey = 'anilist:recommendations:v1:' . ($seed === null ? 'popular' : "$seed:$page");
        return $this->cached($cacheKey, 'https://graphql.anilist.co', static function (array $data) use ($seed, $page): array {
            $media = $data['data']['Page']['media'] ?? null;
            $hasMore = false;
            if ($seed !== null) {
                $connection = $data['data']['Media']['recommendations'] ?? [];
                $nodes = $connection['nodes'] ?? null;
                $hasMore = ($connection['pageInfo']['hasNextPage'] ?? false) === true;
                if (is_array($nodes) && array_is_list($nodes)) {
                    $media = array_column($nodes, 'mediaRecommendation');
                }
            }
            if (!empty($data['errors']) || !is_array($media) || !array_is_list($media)) {
                throw new LibraryError('La réponse AniList n’a pas pu être lue. Réessaie dans un instant.');
            }
            $media = array_values(array_filter($media, static fn($entry) => in_array($entry['format'] ?? null, ['MANGA', 'ONE_SHOT'], true)));
            return ['books' => normalizeManhwa(['data' => ['Page' => ['media' => $media]]]), 'nextPage' => $hasMore ? $page + 1 : null];
        }, $payload);
    }
    public function hiddenManhwaDetails(array $ids): array
    {
        if (!$ids || count($ids) > SEARCH_PAGE_SIZE) throw new LibraryError('La liste de manhwa est invalide.', 422, 'invalid_input');
        $ids = array_unique(array_map(static function ($id) {
            if (!is_string($id) || !preg_match('/^[1-9][0-9]{0,9}$/D', $id)) throw new LibraryError('La référence AniList est invalide.', 422, 'invalid_input');
            return anilistId((int) $id);
        }, $ids));
        sort($ids);
        $payload = ['query' => 'query ($ids: [Int]!, $limit: Int!) { Page(perPage: $limit) { media(id_in: $ids, type: MANGA, isAdult: false) { id type countryOfOrigin isAdult title { english romaji native } staff(perPage: 8) { edges { role node { name { full } } } } } } }',
            'variables' => ['ids' => $ids, 'limit' => count($ids)]];
        return $this->cached('anilist:hidden:v1:' . implode(',', $ids), 'https://graphql.anilist.co',
            static fn(array $data) => ['books' => normalizeManhwa($data)], $payload);
    }
    public function editions(string $work, int $offset = 0, string $group = 'all'): array
    {
        $work = key($work, 'work');
        if ($work === null || $offset < 0 || $offset > 1000000 || !in_array($group, ['all', 'fr', 'other'], true)) throw new LibraryError('La liste d’éditions est invalide.', 422, 'invalid_input');
        if ($group === 'fr') {
            $parameters = [
                'type' => '/type/edition',
                'works' => $work,
                'languages' => '/languages/fre',
                'title' => '', 'publishers' => '', 'publish_date' => '',
                'isbn_13' => '', 'isbn_10' => '', 'covers' => '', 'physical_format' => '',
                'limit' => 30, 'offset' => $offset,
            ];
            $url = 'https://openlibrary.org/query.json?' . http_build_query($parameters, '', '&', PHP_QUERY_RFC3986);
            return $this->cached('editions:fr:v1:' . $work . ':' . $offset, $url, function (array $entries) use ($work, $offset): array {
                if (!array_is_list($entries)) throw new LibraryError('Les éditions françaises n’ont pas pu être lues. Réessaie dans un instant.');
                // Le filtre porte sur /languages/fre. Ce champ n’est pas inclus dans les projections retournées.
                foreach ($entries as &$entry) {
                    if (is_array($entry)) $entry['languages'] = [['key' => '/languages/fre']];
                }
                unset($entry);
                $result = normalizeEditions(['entries' => $entries], $work, $offset);
                $moreFrench = count($entries) === 30;
                $result['nextGroup'] = $moreFrench ? 'fr' : 'other';
                $result['nextOffset'] = $moreFrench ? $offset + 30 : 0;
                return $result;
            });
        }
        $url = 'https://openlibrary.org' . $work . '/editions.json?limit=30&offset=' . $offset;
        $result = $this->cached('editions:v1:' . $work . ':' . $offset, $url, fn(array $data) => normalizeEditions($data, $work, $offset));
        if ($group === 'other') $result['nextGroup'] = $result['nextOffset'] === null ? null : 'other';
        return $result;
    }
    private function cached(string $cacheKey, string $url, callable $normalize, ?array $payload = null): array
    {
        if (!is_dir($this->directory) && !@mkdir($this->directory, 0700, true) && !is_dir($this->directory)) throw new LibraryError('Le catalogue ne peut pas être ouvert pour le moment.');
        $file = $this->directory . '/' . hash('sha256', $cacheKey) . '.json';
        $cached = $this->read($file); if ($cached !== null) return $cached;
        $lock = @fopen($this->directory . '/catalog.lock', 'c+');
        if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) { if (is_resource($lock)) fclose($lock); throw new LibraryError('Une recherche est déjà en cours. Réessaie dans un instant.', 429, 'rate_limited'); }
        try {
            $cached = $this->read($file); if ($cached !== null) return $cached;
            rewind($lock); $last = (float) stream_get_contents($lock);
            $interval = $payload === null ? 1.1 : 2.1;
            $wait = $interval - (microtime(true) - $last);
            if ($wait > $interval + 1) throw new LibraryError('Le catalogue reçoit trop de demandes. Réessaie dans quelques instants.', 429, 'rate_limited', (int) ceil($wait));
            if ($wait > 0) usleep((int) ceil(min($wait, $interval) * 1000000));
            ftruncate($lock, 0); rewind($lock); fwrite($lock, (string) microtime(true)); fflush($lock);
            try { $data = $this->transport ? ($this->transport)($url, $payload) : $this->download($url, $payload); }
            catch (LibraryError $error) {
                if ($error->status === 429) { ftruncate($lock, 0); rewind($lock); fwrite($lock, (string) (microtime(true) + max(60, $error->retryAfter))); fflush($lock); }
                throw $error;
            }
            if (!is_array($data)) throw new LibraryError('La recherche est momentanément indisponible.');
            $result = $normalize($data);
            $temporary = $file . '.' . bin2hex(random_bytes(5)) . '.tmp';
            if (@file_put_contents($temporary, json_encode($result, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), LOCK_EX) === false || !@rename($temporary, $file)) { @unlink($temporary); throw new LibraryError('Le catalogue ne peut pas être mis en cache pour le moment.'); }
            // Seul le catalogue public est stocké ici, jamais les lectures ou souvenirs.
            foreach (glob($this->directory . '/*.json') ?: [] as $old) if (filemtime($old) < time() - 86400) @unlink($old);
            return $result;
        } finally { flock($lock, LOCK_UN); fclose($lock); }
    }
    private function read(string $file): ?array
    {
        if (!is_file($file) || filemtime($file) < time() - 86400 || filesize($file) > 200000) return null;
        $data = json_decode((string) @file_get_contents($file), true);
        return is_array($data) ? $data : null;
    }
    private function download(string $url, ?array $payload = null): array
    {
        $provider = $payload === null ? 'Open Library' : 'AniList';
        if (!function_exists('curl_init')) throw new LibraryError('La recherche de livres nécessite l’extension cURL sur le serveur. La saisie manuelle reste disponible.');
        $curl = curl_init($url); $body = ''; $retryAfter = 60;
        curl_setopt_array($curl, [CURLOPT_RETURNTRANSFER => false, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15, CURLOPT_USERAGENT => 'MelazBibliotheque/1.0 (+https://melaz.fr)', CURLOPT_HTTPHEADER => ['Accept: application/json'], CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$body): int { if (strlen($body) + strlen($chunk) > 2097152) return 0; $body .= $chunk; return strlen($chunk); }]);
        if ($payload !== null) curl_setopt_array($curl, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($payload, JSON_THROW_ON_ERROR), CURLOPT_HTTPHEADER => ['Accept: application/json', 'Content-Type: application/json']]);
        curl_setopt($curl, CURLOPT_HEADERFUNCTION, static function ($handle, string $header) use (&$retryAfter): int {
            if (preg_match('/^Retry-After:\s*(\d+)/i', $header, $match)) $retryAfter = max(60, min(86400, (int) $match[1]));
            return strlen($header);
        });
        $ok = curl_exec($curl); $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE); curl_close($curl);
        if ($status === 429) throw new LibraryError($provider . ' reçoit trop de demandes. Réessaie dans quelques instants.', 429, 'rate_limited', $retryAfter);
        if ($ok === false || $status !== 200) throw new LibraryError($provider . ' est momentanément indisponible. Réessaie ou utilise la saisie manuelle.');
        try { $data = json_decode($body, true, 32, JSON_THROW_ON_ERROR); } catch (\JsonException) { throw new LibraryError('La réponse ' . $provider . ' n’a pas pu être lue.'); }
        if (!is_array($data)) throw new LibraryError('La réponse ' . $provider . ' n’a pas pu être lue.');
        return $data;
    }
}
