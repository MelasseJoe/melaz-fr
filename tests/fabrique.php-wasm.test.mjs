// Alternative à PHP natif, avec @php-wasm/node installé hors du dépôt.
import assert from 'node:assert/strict';
import {readFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createState,perform,advance} from '../projets/fabrique/engine.mjs';
const modulePath=process.env.PHP_WASM_MODULE;
if(!modulePath)throw new Error('Définis PHP_WASM_MODULE vers le fichier index.js de @php-wasm/node.');
const req=createRequire(await realpath(modulePath));
const {PHP}=await import(pathToFileURL(req.resolve('@php-wasm/universal').replace(/\.cjs$/,'.js')));
const {loadNodeRuntime}=await import(pathToFileURL(modulePath));
const php=new PHP(await loadNodeRuntime(process.env.PHP_WASM_VERSION||'8.1',{emscriptenOptions:{processId:1}}));
const files=['projets/fabrique/lib.php','projets/fabrique/api.php','projets/fabrique/index.php','projets/fabrique/index.html','auth/lib.php','auth/remember.php','auth/api.php','tests/fabrique.test.php','tests/auth.test.php'];
try{
  for(const file of files){php.mkdirTree('/www/'+file.slice(0,file.lastIndexOf('/')));php.writeFile('/www/'+file,await readFile(new URL('../'+file,import.meta.url)));}
  const states=[],s=createState(Date.now()-86400000);states.push(structuredClone(s));s.stock=1e9;s.lifeProduced=1e10;s.ideas=1e6;s.essences=1e6;s.knowledge=100;
  perform(s,{type:'machine',index:0,count:25},s.lastAt);perform(s,{type:'research',index:3},s.lastAt);perform(s,{type:'expedition',index:0},s.lastAt);states.push(structuredClone(s));advance(s,Date.now());states.push(s);
  php.writeFile('/tmp/fabrique-fixture.json',JSON.stringify(states));
  let result=await php.run({scriptPath:'/www/tests/fabrique.test.php',env:{FABRIQUE_FIXTURE:'/tmp/fabrique-fixture.json'}});
  assert.equal(result.exitCode,0,result.errors+result.text);assert.match(result.text,/PASS PHP/);console.log(result.text.trim());
  result=await php.run({scriptPath:'/www/tests/auth.test.php'});assert.equal(result.exitCode,0,result.errors+result.text);console.log('PASS PHP : régression des comptes et routes existantes.');
  for(const file of files.filter(f=>f.endsWith('.php'))){result=await php.run({code:`<?php token_get_all(file_get_contents(${JSON.stringify('/www/'+file)}), TOKEN_PARSE);`});assert.equal(result.exitCode,0,result.errors);}

  // Vraies requêtes PHP avec base et sessions éphémères, aucune API simulée ici.
  php.writeFile('/www/hub-config.php',`<?php return ['connection'=>new PDO('sqlite:/tmp/fabrique-api.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION])];`);
  result=await php.run({code:`<?php $db=new PDO('sqlite:/tmp/fabrique-api.sqlite');$db->exec('CREATE TABLE hub_users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, display_name TEXT, password_hash TEXT, active INTEGER DEFAULT 1, auth_version INTEGER DEFAULT 1); CREATE TABLE hub_user_settings(user_id INTEGER, namespace TEXT, settings_json TEXT, PRIMARY KEY(user_id,namespace)); CREATE TABLE hub_login_attempts(bucket_key TEXT PRIMARY KEY, attempts INTEGER, expires_at INTEGER); CREATE TABLE hub_remember_tokens(selector TEXT PRIMARY KEY,user_id INTEGER,auth_version INTEGER,validator_hash TEXT,previous_hash TEXT,previous_until INTEGER,expires_at INTEGER)'); $q=$db->prepare('INSERT INTO hub_users(id,username,display_name,password_hash) VALUES(?,?,?,?)');foreach([1,2] as $i)$q->execute([$i,'joueur'.$i,'Joueur '.$i,password_hash('Fabrique-test-2026!',PASSWORD_BCRYPT,['cost'=>4])]);`});
  assert.equal(result.exitCode,0,result.errors);
  const client=()=>({cookies:new Map(),csrf:''});
  async function request(c,path,body,headers={},method=body?'POST':'GET'){
    const url=new URL(path,'http://localhost'),scriptPath='/www'+url.pathname.replace(/\/$/,'/index.php');
    const r=await php.run({scriptPath,relativeUri:path,protocol:'http',method,body:body?new TextEncoder().encode(JSON.stringify(body)):undefined,
      headers:{host:'localhost',cookie:[...c.cookies].map(([k,v])=>`${k}=${v}`).join('; '),...(body?{'content-type':'application/json','x-hub-csrf':c.csrf}:{}),...headers},env:{HUB_CONFIG:'/www/hub-config.php'},$_SERVER:{REMOTE_ADDR:'127.0.0.1',SERVER_NAME:'localhost'}});
    assert.equal(r.exitCode,0,r.errors+r.text);
    for(const cookie of r.headers['set-cookie']||[]){const [key,...v]=cookie.split(';')[0].split('=');c.cookies.set(key,v.join('='));}
    let data;try{data=JSON.parse(r.text);}catch{data=r.text;}if(data.csrf)c.csrf=data.csrf;
    return{status:r.httpStatusCode,data,headers:r.headers};
  }
  const api='/projets/fabrique/api.php';assert.equal((await request(client(),api)).status,401);
  const anon=await request(client(),'/projets/fabrique/');assert.equal(anon.status,302);assert.match(anon.headers.location[0],/next=%2Fprojets%2Ffabrique%2F/);
  async function login(i){const c=client();await request(c,'/auth/api.php?action=me');const r=await request(c,'/auth/api.php?action=login',{username:'joueur'+i,password:'Fabrique-test-2026!',next:'/projets/fabrique/'});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.next,'/projets/fabrique/');await request(c,'/auth/api.php?action=me');return c;}
  const one=await login(1),two=await login(2),payload={revision:0,requestId:'a'.repeat(32),state:createState(Date.now()),user_id:2};
  assert.equal((await request(one,'/projets/fabrique/')).status,200);
  assert.equal((await request(one,api,payload,{'x-hub-csrf':'invalid'})).status,403);
  assert.equal((await request(one,api,payload,{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await request(one,api,payload,{'content-type':'text/plain'})).status,415);
  assert.equal((await request(one,api,payload)).status,200);assert.equal((await request(one,api,payload)).data.revision,1);
  assert.equal((await request(two,api)).data.state,null);
  const update={...payload,revision:1,requestId:'b'.repeat(32),state:{...payload.state,stock:42}};
  assert.equal((await request(one,api,update)).status,200);
  assert.equal((await request(one,api,{...update,requestId:'c'.repeat(32)})).status,409);
  const loaded=await request(one,api);assert.equal(loaded.data.state.stock,42);assert.equal(loaded.data.backup.stock,0);assert.match(loaded.headers['cache-control'][0],/no-store/);
  assert.equal((await request(one,api,{...update,state:{...update.state,stock:-1},revision:2,requestId:'d'.repeat(32)})).status,422);
  assert.equal((await request(one,api,undefined,{},'DELETE')).status,405);
  console.log('PASS HTTP PHP : pages protégées, connexion, CSRF, intersite, types et méthodes, isolation, reprise idempotente et conflit de révision.');
}finally{php.exit();}
