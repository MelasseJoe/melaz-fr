<?php
declare(strict_types=1);
require_once __DIR__ . '/../projets/bibliotheque/lib.php';
function manhwaCheck(bool $ok, string $label): void { if (!$ok) throw new RuntimeException('FAIL: '.$label); echo 'PASS: '.$label."\n"; }
function manhwaRejects(callable $call, int $status): void { try { $call(); } catch (Bibliotheque\LibraryError $e) { manhwaCheck($e->status === $status, 'rejet attendu '.$status); return; } throw new RuntimeException('Rejet attendu'); }
$image = 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105398-b673Vt5ZSuz3.jpg';
$entry = ['id'=>105398,'type'=>'MANGA','countryOfOrigin'=>'KR','isAdult'=>false,'title'=>['english'=>'Solo Leveling','romaji'=>'Na Honjaman Level Up'],'coverImage'=>['extraLarge'=>$image],'staff'=>['edges'=>[
 ['role'=>'Art','node'=>['name'=>['full'=>'DUBU']]],['role'=>'Original Story','node'=>['name'=>['full'=>'Chugong']]],['role'=>'Story','node'=>['name'=>['full'=>'Chugong']]],['role'=>'Translator (English)','node'=>['name'=>['full'=>'Traducteur']]],
]]];
$reply = ['data'=>['Page'=>['media'=>[$entry,$entry,array_replace($entry,['id'=>2,'countryOfOrigin'=>'JP']),array_replace($entry,['id'=>3,'isAdult'=>true]),array_replace($entry,['id'=>4,'type'=>'ANIME'])]]]];
$found = Bibliotheque\normalizeManhwa($reply);
manhwaCheck(count($found)===1 && $found[0]['author']==='DUBU, Chugong' && $found[0]['title']==='Solo Leveling' && $found[0]['coverUrl']===$image, 'manhwa coréen, auteurs dédoublonnés, traducteurs exclus et couverture correspondante');
$missing = $entry; $missing['title']=['native'=>'나 혼자만 레벨업']; $missing['staff']=null; $missing['coverImage']=null;
$fallback = Bibliotheque\normalizeManhwa(['data'=>['Page'=>['media'=>[$missing]]]])[0];
manhwaCheck($fallback['title']==='나 혼자만 레벨업' && $fallback['author']==='Auteur non renseigné' && $fallback['coverUrl']===null,'titre natif et métadonnées manquantes sans erreur');
foreach (['https://evil.example/a.jpg',$image.'?a=1',str_replace('/manga/','/anime/',$image),'javascript:alert(1)'] as $bad) manhwaRejects(fn()=>Bibliotheque\anilistCover($bad),422);
manhwaRejects(fn()=>Bibliotheque\normalizeManhwa(['errors'=>[['message'=>'failure']],'data'=>['Page'=>['media'=>[]]]]),503);
manhwaRejects(fn()=>Bibliotheque\normalizeManhwa(['data'=>null]),503);
$db = new PDO('sqlite::memory:',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
$db->exec('CREATE TABLE library_books (user_id INTEGER,id TEXT,title TEXT,author TEXT,finished_on TEXT,note TEXT,rating NUMERIC DEFAULT NULL,work_key TEXT,edition_key TEXT,cover_id INTEGER,kind TEXT DEFAULT "book",anilist_id INTEGER DEFAULT NULL,cover_url TEXT DEFAULT NULL,revision INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,deleted_at TEXT DEFAULT NULL,PRIMARY KEY(user_id,id))');
$repo = new Bibliotheque\Books($db);
$input = $found[0]+['id'=>str_repeat('d',32),'date'=>'2025-03-01','rating'=>4.5];
$book=$repo->create(1,$input);
manhwaCheck($book['kind']==='manhwa' && $book['anilistId']===105398 && $book['coverUrl']===$image && $book['rating']===4.5,'type, identifiant, image, note et date enregistrés');
manhwaCheck(count($repo->all(1))===1 && $repo->all(2)===[] && $repo->create(1,$input)===$book,'isolation et ajout idempotent des manhwa');
$updated=$repo->update(1,['id'=>$book['id'],'revision'=>1,'date'=>'2025-03-02','rating'=>3]);
manhwaCheck($updated['coverUrl']===$image && $updated['anilistId']===105398 && $updated['kind']==='manhwa' && $updated['date']==='2025-03-02' && $updated['rating']===3.0,'modification de date et note préservant les références AniList');
manhwaRejects(fn()=>$repo->update(1,['id'=>$book['id'],'revision'=>1,'date'=>'2025-03-02']),409);
manhwaRejects(fn()=>$repo->update(2,['id'=>$book['id'],'revision'=>2,'date'=>'2025-03-02']),404);
manhwaRejects(fn()=>$repo->update(1,['id'=>$book['id'],'revision'=>2,'date'=>'2025-03-02','editionKey'=>'/books/OL1M']),422);
$removed=$repo->remove(1,['id'=>$book['id'],'revision'=>2]);
manhwaCheck($repo->all(1)===[] && $removed['anilistId']===105398,'retrait logique du manhwa');
$restored=$repo->restore(1,['id'=>$book['id'],'revision'=>3]);
manhwaCheck($restored['coverUrl']===$image && $restored['rating']===3.0,'annulation du retrait sans perte de métadonnées');
foreach ([['kind'=>'comic'],['coverUrl'=>'https://evil.example/a.jpg'],['anilistId'=>'105398'],['workKey'=>'/works/OL1W'],['coverId'=>22],['rating'=>3.25],['date'=>'2999-01-01']] as $invalid) manhwaRejects(fn()=>$repo->create(1,array_replace($input,$invalid)),422);
$manual = $repo->create(1,['id'=>str_repeat('e',32),'kind'=>'manhwa','title'=>'Saisie manuelle','author'=>'Autrice','date'=>'2025-01-01']);
manhwaCheck($manual['anilistId']===null && $manual['coverUrl']===null,'manhwa manuel accepté sans référence inventée');
$bookInput=['id'=>str_repeat('f',32),'title'=>'Un livre','author'=>'Auteur','date'=>'2025-02-01'];
manhwaRejects(fn()=>$repo->create(1,$bookInput+['anilistId'=>105398]),422);
$ordinary=$repo->create(1,$bookInput);
manhwaCheck($ordinary['kind']==='book' && array_column($repo->all(1),'title')===['Solo Leveling','Un livre','Saisie manuelle'],'livres et manhwa partagent la table et le tri chronologique');
$dir=sys_get_temp_dir().'/anilist-test-'.bin2hex(random_bytes(5));$calls=0;
$catalog=new Bibliotheque\Catalog($dir,function($url,$payload) use (&$calls,$reply) {
 $calls++;manhwaCheck($url==='https://graphql.anilist.co' && $payload['variables']['search']==='Solo & Leveling','endpoint fixe et recherche transmise comme variable GraphQL');
 manhwaCheck(str_contains($payload['query'],'countryOfOrigin: "KR"') && str_contains($payload['query'],'isAdult: false') && str_contains($payload['query'],'perPage: 24') && str_contains($payload['query'],'format_in: [MANGA, ONE_SHOT]'),'filtrage serveur : manhwa, vingt-quatre résultats et pas de romans');
 return $reply;
});
try {
 $a=$catalog->manhwa('Solo & Leveling');$b=$catalog->manhwa('Solo & Leveling');
 manhwaCheck($a===$b && $calls===1,'cache évitant de rappeler AniList');
 manhwaRejects(fn()=>$catalog->manhwa('x'),422);
} finally {foreach(glob($dir.'/*')?:[] as $file)unlink($file);rmdir($dir);}
$dir=sys_get_temp_dir().'/anilist-limit-'.bin2hex(random_bytes(5));$calls=0;
$limited=new Bibliotheque\Catalog($dir,function() use (&$calls) {$calls++;throw new Bibliotheque\LibraryError('Trop de requêtes',429,'rate_limited',120);});
try {
 manhwaRejects(fn()=>$limited->manhwa('Solo Leveling'),429);
 manhwaRejects(fn()=>$limited->manhwa('Tower of God'),429);
 manhwaCheck($calls===1 && (float)file_get_contents($dir.'/catalog.lock')>microtime(true)+110,'Retry-After suspend les appels sortants sans nouvelle tentative');
} finally {foreach(glob($dir.'/*')?:[] as $file)unlink($file);rmdir($dir);}
echo "Tests manhwa terminés.\n";
