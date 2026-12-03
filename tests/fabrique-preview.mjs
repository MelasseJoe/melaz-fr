// Aperçu de développement isolé : aucune connexion aux comptes ou à la base réelle.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
import {validateState} from '../projets/fabrique/engine.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
export async function startPreview({port=0,seed=null}={}) {
  const game={state:seed?structuredClone(seed):null,backup:null,revision:0,lastRequest:null};
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    try{
      if(url.pathname==='/auth/api.php')return json({user:{id:'local-preview',displayName:'Aperçu local'},csrf:'preview',settings:{}});
      if(url.pathname==='/projets/fabrique/api.php'){
        if(req.method==='POST'){
          let text='';for await(const chunk of req){text+=chunk;if(text.length>32768)return json({error:'Trop volumineux'},413);}
          const input=JSON.parse(text);validateState(input.state);
          if(input.requestId!==game.lastRequest){if(input.revision!==game.revision)return json({error:'Une autre sauvegarde existe.',code:'conflict'},409);game.backup=game.state;game.state=input.state;game.revision++;game.lastRequest=input.requestId;}
          return json({revision:game.revision,serverNow:Date.now()});
        }
        return json({...game,serverNow:Date.now()});
      }
      if(url.pathname==='/assets/pwa.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end('');}
      let path=decodeURIComponent(url.pathname);
      const allowed=path.startsWith('/projets/fabrique/')||path.startsWith('/assets/')||path==='/projets/plateaux/assets/instrument-serif.ttf'||['/','/index.html','/styles.css','/app.js','/projets.js','/manifest.webmanifest'].includes(path);
      if(!allowed)throw new Error('Not found');
      if(path.endsWith('/'))path+='index.html';if(path.endsWith('/index.php'))path=path.slice(0,-3)+'html';
      if(path.endsWith('.php'))throw new Error('Not found');
      const full=resolve(root,'.'+path);if(!full.startsWith(root.replace(/\/$/,'')+sep))throw new Error('Not found');
      const body=await readFile(full),type={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg'}[extname(path)]||'application/octet-stream';
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body);
    }catch{res.writeHead(404);res.end('Aperçu : ressource introuvable.');}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});
  return {server,game,url:`http://127.0.0.1:${server.address().port}/projets/fabrique/`};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const preview=await startPreview({port:Number(process.env.PORT)||8796});console.log(`Aperçu local sans compte réel : ${preview.url}`);
}
