<?php
declare(strict_types=1);
require __DIR__ . '/../projets/fabrique/lib.php';
require __DIR__ . '/../auth/lib.php';
function verify(bool $condition, string $label): void { if (!$condition) throw new RuntimeException('FAIL : ' . $label); }
function rejects(callable $run, int $status = 422): void { try { $run(); throw new RuntimeException('Une sauvegarde invalide a été acceptée.'); } catch (Fabrique\GameError $error) { verify($error->status === $status, 'statut de rejet'); } }
$state = [
    'version'=>1,'createdAt'=>0,'lastAt'=>0,'stock'=>0,'ideas'=>0,'essences'=>0,'lifeProduced'=>0,'runProduced'=>0,'knowledge'=>0,'marks'=>0,'stars'=>0,'eraKnowledge'=>0,'worldMarks'=>0,
    'machines'=>array_fill(0,16,0),'research'=>array_fill(0,6,0),'talents'=>array_fill(0,36,0),'brandUpgrades'=>array_fill(0,6,0),'starUpgrades'=>array_fill(0,3,0),
    'recipes'=>array_merge([true],array_fill(0,11,false)),'recipeProduction'=>array_fill(0,12,0),'recipe'=>0,'policy'=>0,'allocation'=>0,
    'relics'=>array_fill(0,12,0),'challenges'=>array_fill(0,6,0),'challenge'=>-1,'contracts'=>[0,0,0],
    'auto'=>['enabled'=>false,'strategy'=>0,'reserve'=>25,'target'=>0,'nextAt'=>60000],'expeditions'=>[null,null,null],'repeatExpeditions'=>false,
    'stats'=>['clicks'=>0,'transmissions'=>0,'brands'=>0,'renaissances'=>0,'expeditions'=>0,'contracts'=>0,'seconds'=>0,'challengeWins'=>0],
];
verify(Fabrique\validateState($state) === $state, 'état initial valide');
$fixture = getenv('FABRIQUE_FIXTURE');
if ($fixture) foreach (json_decode(file_get_contents($fixture),true,32,JSON_THROW_ON_ERROR) as $generated) Fabrique\validateState($generated);
foreach ([['stock',-1],['stock',INF],['allocation',51],['policy',4],['recipe',99],['version',2]] as [$key,$value]) { $broken=$state;$broken[$key]=$value;rejects(fn()=>Fabrique\validateState($broken)); }
$broken=$state;$broken['talents'][1]=1;rejects(fn()=>Fabrique\validateState($broken));
$broken=$state;$broken['machines'][0]=1001;rejects(fn()=>Fabrique\validateState($broken));
$broken=$state;$broken['lastAt']=1e14;rejects(fn()=>Fabrique\validateState($broken));
rejects(fn()=>Fabrique\validateState($state+['unknown'=>1]));
$db=new PDO('sqlite::memory:');$db->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);
$db->exec('CREATE TABLE hub_user_settings (user_id INTEGER, namespace TEXT, settings_json TEXT, PRIMARY KEY(user_id,namespace))');
$db->exec("INSERT INTO hub_user_settings VALUES (1, 'en-route', '{\"line\":\"existante\"}')");
$saves=new Fabrique\Saves($db);verify($saves->load(1)['revision']===0,'partie absente');
$input=['revision'=>0,'requestId'=>str_repeat('a',32),'state'=>$state,'user_id'=>2];
verify($saves->save(1,$input)['revision']===1,'première sauvegarde');
verify($saves->save(1,$input)['revision']===1,'réessai idempotent après réponse perdue');
verify($saves->load(2)['state']===null,'isolation des comptes et user_id ignoré');
$second=$input;$second['revision']=1;$second['requestId']=str_repeat('b',32);$second['state']['stock']=42;
verify($saves->save(1,$second)['revision']===2,'mise à jour');
verify($saves->load(1)['state']['stock']===42,'données persistantes');
verify($saves->load(1)['backup']['stock']===0,'copie précédente conservée');
$stale=$second;$stale['requestId']=str_repeat('c',32);rejects(fn()=>$saves->save(1,$stale),409);
$changed=$second;$changed['state']['stock']=99;rejects(fn()=>$saves->save(1,$changed));
verify($db->query("SELECT settings_json FROM hub_user_settings WHERE namespace='en-route'")->fetchColumn()==='{"line":"existante"}','préférences existantes intactes');
foreach (['/projets/fabrique/api.php','/sous-dossier/projets/fabrique/index.php'] as $script) {
    $_SERVER['SCRIPT_NAME']=$script;$base=str_starts_with($script,'/sous-dossier/')?'/sous-dossier/':'/';
    verify(HubAuth\basePath()===$base,'base de session du cinquième projet');
    verify(HubAuth\nextPath($base.'projets/fabrique/')===$base.'projets/fabrique/','retour après connexion');
    verify(HubAuth\nextPath('https://evil.example')===$base,'redirection externe refusée');
}
echo "PASS PHP : validation, états issus du moteur JS, sauvegardes privées, idempotence, conflits, copie précédente, préférences préservées et routes de connexion.\n";
