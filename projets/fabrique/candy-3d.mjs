// Petit objet de confiserie autonome. Aucun lien avec les ressources ou la sauvegarde du jeu.
// Three.js r160 est servi localement ; le SVG reste disponible pendant le chargement.
const TURN_MS=21500;
const FRAME_MS=1000/30;

function finishTexture(THREE) {
  // Une seule petite carte scalaire : relief en rouge, rugosité en vert.
  const size=256,data=new Uint8Array(size*size*4);let seed=7319;
  for(let i=0;i<size*size;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/4294967296,x=i%size,y=Math.floor(i/size),grain=Math.sin(x*.31)*Math.sin(y*.27);
    data[i*4]=Math.round(128+(noise-.5)*38+grain*5);data[i*4+1]=Math.round(205+noise*43);data[i*4+2]=0;data[i*4+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}

function stripeTexture(THREE) {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('Texture indisponible');
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.flipY=false;
  return {texture,paint(color){
    context.fillStyle=color;context.fillRect(0,0,canvas.width,canvas.height);
    context.fillStyle='#fff1db';
    const period=canvas.width/3,width=period*.41,shift=period;
    for(let i=-2;i<6;i++){
      const start=i*period;context.beginPath();context.moveTo(start,0);context.lineTo(start+width,0);
      context.lineTo(start+width-shift,canvas.height);context.lineTo(start-shift,canvas.height);context.closePath();context.fill();
    }
    texture.needsUpdate=true;
  }};
}

function studioEnvironment(THREE,renderer) {
  const studio=new THREE.Scene();studio.background=new THREE.Color('#85818b');
  // Une grande fenêtre latérale, un réflecteur et une bande derrière l'objet.
  const panels=[[[-2.8,3.8,4],2.2,4.2,3],[[3.5,1.3,1.5],1.4,2.4,1.3],[[-.8,2,-3],3.5,.9,2.6]];
  for(const [position,width,height,intensity] of panels){
    const material=new THREE.MeshBasicMaterial({color:new THREE.Color(intensity,intensity,intensity),side:THREE.DoubleSide,toneMapped:false});
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(width,height),material);panel.position.set(...position);panel.lookAt(0,0,0);studio.add(panel);
  }
  const generator=new THREE.PMREMGenerator(renderer),target=generator.fromScene(studio,.04);
  generator.dispose();studio.traverse(object=>{object.geometry?.dispose();object.material?.dispose();});
  return target;
}

function groundShadow(THREE) {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const context=canvas.getContext('2d');if(!context)return null;
  const gradient=context.createRadialGradient(64,64,1,64,64,64);
  gradient.addColorStop(0,'rgba(70,24,46,0.23)');gradient.addColorStop(.28,'rgba(70,24,46,0.13)');gradient.addColorStop(1,'rgba(70,24,46,0)');
  context.fillStyle=gradient;context.fillRect(0,0,128,128);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(3.2,.35),material);shadow.position.set(0,-.8,-.4);
  return shadow;
}

export async function mountCandy(button,{onStats}={}) {
  if(!button)return null;
  const [THREE,{GLTFLoader}]=await Promise.all([
    import('./vendor/three.module.mjs'),import('./vendor/GLTFLoader.mjs'),
  ]);
  if(!button.isConnected)return null;
  const canvas=document.createElement('canvas');canvas.className='candy-canvas';canvas.setAttribute('aria-hidden','true');
  let renderer;
  try {
    const options={alpha:true,antialias:true,powerPreference:'low-power'};
    const context=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
    if(!context)return null;
    renderer=new THREE.WebGLRenderer({canvas,context,...options});
  }
  catch {return null;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;
  renderer.setClearColor(0,0);
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-2,2,1.5,-1.5,.1,30);
  camera.position.set(.35,.76,6);camera.lookAt(0,-.04,0);
  let model,environment;
  const materials=new Set();
  try {
    model=(await new GLTFLoader().loadAsync(new URL('./resources/candy.glb?v=20261208-print',import.meta.url).href)).scene;
    model.traverse(part=>{if(part.isMesh)materials.add(part.material);});
    if(!button.isConnected)throw new Error('Bonbon hors de la page');
    environment=studioEnvironment(THREE,renderer);scene.environment=environment.texture;
  } catch {
    model?.traverse(part=>part.geometry?.dispose());
    for(const material of materials){
      material.map?.image?.close?.();
      material.map?.dispose();
      material.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
    return null;
  }

  const texture=stripeTexture(THREE);texture.texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const finish=finishTexture(THREE);
  const paperTint=new THREE.Color('#fff5ef'),neckTint=new THREE.Color('#fff1db');
  for(const material of materials){
    material.envMapIntensity=.78;
    material.bumpMap=finish;
    material.bumpScale=material.name==='Candy_Print' ? .005 : .012;
    if(material.name==='Candy_Print'){
      material.map?.image?.close?.();
      material.map?.dispose();
      material.map=texture.texture;
    }
  }
  const candy=new THREE.Group(),pose=new THREE.Group();
  candy.add(model);pose.rotation.y=-.12;pose.add(candy);scene.add(pose);
  const shadow=groundShadow(THREE);if(shadow)scene.add(shadow);
  scene.add(new THREE.HemisphereLight('#fff7ee','#917489',.65));
  for(const [color,intensity,position] of [['#fff5ed',2.4,[-2.8,3,4]],['#f3f5ff',.65,[3,1,2]],['#ffe8ed',1.4,[1,2,-3]]]){
    const light=new THREE.DirectionalLight(color,intensity);light.position.set(...position);scene.add(light);
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let intersecting=true,contextLost=false,destroyed=false,ready=false,contextEpoch=0,lastTime=null,lastPaint=0,angle=-.2,color='';
  button.append(canvas);

  function draw() {
    if(!ready||destroyed||contextLost||!intersecting||document.hidden)return;
    const start=onStats ? performance.now() : 0;
    renderer.render(scene,camera);
    if(onStats)onStats({at:performance.now(),cpuMs:performance.now()-start,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,programs:renderer.info.programs.length});
  }
  function palette() {
    const next=button.style.getPropertyValue('--accent').trim()||'#b34565';if(next===color)return;
    color=next;texture.paint(color);
    for(const material of materials){
      if(material.name==='Candy_Print')material.color.set(0xffffff);
      if(material.name==='Candy_Wrapper')material.color.set(color).lerp(paperTint,.32);
      if(material.name==='Candy_Crimp')material.color.set(color).lerp(neckTint,.09);
    }
    draw();
  }
  function resize() {
    const {width,height}=button.getBoundingClientRect();if(!width||!height)return;
    camera.top=2*height/width;camera.bottom=-camera.top;camera.updateProjectionMatrix();renderer.setSize(width,height,false);draw();
  }
  function frame(time) {
    if(lastTime===null)lastTime=time;
    angle=(angle+(time-lastTime)*Math.PI*2/TURN_MS)%(Math.PI*2);lastTime=time;
    // Tolérance aux timestamps de raf : éviter de tomber à 20 Hz sur un écran 60 Hz.
    if(time-lastPaint<FRAME_MS-.5)return;
    candy.rotation.x=angle;draw();lastPaint=time;
  }
  function syncMotion() {
    const running=ready&&!reduced.matches&&intersecting&&!document.hidden&&!contextLost&&!destroyed;
    lastTime=null;renderer.setAnimationLoop(running?frame:null);
    button.dataset.candyMotion=running?'running':reduced.matches?'reduced':'hidden';
    draw();
  }
  function lose(event) {event.preventDefault();contextEpoch++;ready=false;contextLost=true;button.dataset.visual='svg';syncMotion();}
  async function restore() {
    if(destroyed)return;
    const epoch=contextEpoch;contextLost=false;
    try {
      // Une texture calculée sur le GPU ne possède pas de pixels CPU à réimporter.
      environment.dispose();environment=studioEnvironment(THREE,renderer);scene.environment=environment.texture;
      await renderer.compileAsync(scene,camera);
      if(destroyed||contextLost||epoch!==contextEpoch)return;
      ready=true;button.dataset.visual='3d';resize();syncMotion();
    } catch {contextLost=true;button.dataset.visual='svg';syncMotion();}
  }
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(button);
  const styleObserver=new MutationObserver(palette);styleObserver.observe(button,{attributes:true,attributeFilter:['style']});
  const intersection=new IntersectionObserver(entries=>{intersecting=entries[0].isIntersecting;syncMotion();});intersection.observe(button);
  document.addEventListener('visibilitychange',syncMotion);reduced.addEventListener('change',syncMotion);
  canvas.addEventListener('webglcontextlost',lose);canvas.addEventListener('webglcontextrestored',restore);
  function destroy() {
    if(destroyed)return;destroyed=true;renderer.setAnimationLoop(null);
    resizeObserver.disconnect();styleObserver.disconnect();intersection.disconnect();
    document.removeEventListener('visibilitychange',syncMotion);reduced.removeEventListener('change',syncMotion);
    canvas.removeEventListener('webglcontextlost',lose);canvas.removeEventListener('webglcontextrestored',restore);
    scene.traverse(object=>{object.geometry?.dispose();});for(const material of materials)material.dispose();
    texture.texture.dispose();finish.dispose();environment.dispose();shadow?.material.map.dispose();shadow?.material.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();
    button.dataset.visual='svg';window.removeEventListener('pagehide',destroy);
  }
  window.addEventListener('pagehide',destroy);
  candy.rotation.x=angle;palette();resize();
  try {await renderer.compileAsync(scene,camera);}catch{destroy();return null;}
  if(destroyed)return null;
  ready=true;draw();button.dataset.visual='3d';syncMotion();
  return {destroy};
}
