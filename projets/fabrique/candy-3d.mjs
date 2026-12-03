// Petit objet de confiserie autonome. Aucun lien avec les ressources ou la sauvegarde du jeu.
// Three.js r160 est servi localement ; le SVG reste disponible pendant le chargement.
const TURN_MS=24000;
const FRAME_MS=1000/30;

function surface(THREE,sample,along,around=64,reverse=false) {
  const positions=[],uvs=[],indices=[];
  for(let i=0;i<=along;i++)for(let j=0;j<=around;j++){
    positions.push(...sample(i/along,j/around));uvs.push(i/along,j/around);
    if(i<along&&j<around){
      const a=i*(around+1)+j,b=a+around+1;
      indices.push(...(reverse?[a,a+1,b,b,a+1,b+1]:[a,b,a+1,b,b+1,a+1]));
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  // La couture UV ne doit pas introduire une couture dans l'éclairage.
  const normals=geometry.attributes.normal;
  for(let i=0;i<=along;i++){
    const first=i*(around+1),last=first+around;
    const n=new THREE.Vector3().fromBufferAttribute(normals,first).add(new THREE.Vector3().fromBufferAttribute(normals,last)).normalize();
    normals.setXYZ(first,n.x,n.y,n.z);normals.setXYZ(last,n.x,n.y,n.z);
  }
  return geometry;
}

function candyGeometry(THREE) {
  const body=surface(THREE,(u,v)=>{
    const x=(u-.5)*1.92,theta=v*Math.PI*2;
    const radius=Math.max(0,1-Math.abs(x/.96)**4)**.34;
    return [x,.56*radius*Math.sin(theta),.43*radius*Math.cos(theta)];
  },48);
  const ends=[-1,1].map(side=>surface(THREE,(u,v)=>{
    const theta=v*Math.PI*2,twist=theta+1.65*(1-u);
    const radius=(.12+.39*u**1.05)*(1+(.07+.15*u)*Math.cos(8*theta+2*u));
    return [side*(.925+.73*u+.022*Math.sin(8*theta)*u**4),radius*Math.sin(twist),radius*.72*Math.cos(twist)];
  },20,64,side<0));
  return {body,ends};
}

// Les deux papiers, puis les deux collerettes, bougent chacun d'un seul bloc.
function mergeSurfaces(THREE,parts) {
  const count=parts.reduce((n,g)=>n+g.attributes.position.count,0),merged=new THREE.BufferGeometry(),indices=[];
  for(const name of ['position','normal','uv']){
    const size=parts[0].attributes[name].itemSize,values=new Float32Array(count*size);let offset=0;
    for(const part of parts){values.set(part.attributes[name].array,offset);offset+=part.attributes[name].array.length;}
    merged.setAttribute(name,new THREE.BufferAttribute(values,size));
  }
  let offset=0;
  for(const part of parts){for(const index of part.index.array)indices.push(index+offset);offset+=part.attributes.position.count;part.dispose();}
  merged.setIndex(indices);merged.computeBoundingSphere();return merged;
}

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
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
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
  const THREE=await import('./vendor/three.module.mjs');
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
  camera.position.set(0,.65,6);camera.lookAt(0,-.02,0);
  let environment;
  try {environment=studioEnvironment(THREE,renderer);scene.environment=environment.texture;}
  catch {renderer.dispose();return null;}
  const texture=stripeTexture(THREE);texture.texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const finish=finishTexture(THREE);
  // En r160, envMapIntensity règle aussi scene.environment ; les guides r186
  // utilisent la nouvelle propriété scene.environmentIntensity, absente ici.
  const materials={
    body:new THREE.MeshPhysicalMaterial({map:texture.texture,bumpMap:finish,bumpScale:.004,roughnessMap:finish,roughness:.34,metalness:0,
      clearcoat:.9,clearcoatRoughness:.19,ior:1.47,envMapIntensity:.8,dithering:true}),
    paper:new THREE.MeshStandardMaterial({bumpMap:finish,bumpScale:.009,roughness:.58,metalness:0,side:THREE.DoubleSide,envMapIntensity:.7,dithering:true}),
    neck:new THREE.MeshStandardMaterial({roughness:.4,metalness:0,envMapIntensity:.7}),
  };
  const geometry=candyGeometry(THREE),candy=new THREE.Group(),pose=new THREE.Group();
  candy.add(new THREE.Mesh(geometry.body,materials.body));
  candy.add(new THREE.Mesh(mergeSurfaces(THREE,geometry.ends),materials.paper));
  const neck=new THREE.TorusGeometry(.124,.017,8,40);
  candy.add(new THREE.Mesh(mergeSurfaces(THREE,[-1,1].map(side=>neck.clone().rotateY(Math.PI/2).translate(side*.98,0,0))),materials.neck));neck.dispose();
  pose.rotation.y=-.12;pose.add(candy);scene.add(pose);
  candy.children.forEach(part=>{part.matrixAutoUpdate=false;part.updateMatrix();});
  const shadow=groundShadow(THREE);if(shadow)scene.add(shadow);
  scene.add(new THREE.HemisphereLight('#fff7ee','#917489',.65));
  for(const [color,intensity,position] of [['#fff5ed',2.4,[-2.8,3,4]],['#f3f5ff',.65,[3,1,2]],['#ffe8ed',1.4,[1,2,-3]]]){
    const light=new THREE.DirectionalLight(color,intensity);light.position.set(...position);scene.add(light);
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),dark=matchMedia('(prefers-color-scheme: dark)');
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
    color=next;texture.paint(color);materials.paper.color.set(color).lerp(new THREE.Color('#fff5ef'),.28);
    materials.neck.color.set(color).lerp(new THREE.Color('#fff1db'),.12);draw();
  }
  function theme() {if(shadow)shadow.material.opacity=dark.matches ? .6 : 1;draw();}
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
  document.addEventListener('visibilitychange',syncMotion);reduced.addEventListener('change',syncMotion);dark.addEventListener('change',theme);
  canvas.addEventListener('webglcontextlost',lose);canvas.addEventListener('webglcontextrestored',restore);
  function destroy() {
    if(destroyed)return;destroyed=true;renderer.setAnimationLoop(null);
    resizeObserver.disconnect();styleObserver.disconnect();intersection.disconnect();
    document.removeEventListener('visibilitychange',syncMotion);reduced.removeEventListener('change',syncMotion);dark.removeEventListener('change',theme);
    canvas.removeEventListener('webglcontextlost',lose);canvas.removeEventListener('webglcontextrestored',restore);
    scene.traverse(object=>{object.geometry?.dispose();});Object.values(materials).forEach(material=>material.dispose());
    texture.texture.dispose();finish.dispose();environment.dispose();shadow?.material.map.dispose();shadow?.material.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();
    button.dataset.visual='svg';window.removeEventListener('pagehide',destroy);
  }
  window.addEventListener('pagehide',destroy);
  candy.rotation.x=angle;palette();theme();resize();
  try {await renderer.compileAsync(scene,camera);}catch{destroy();return null;}
  if(destroyed)return null;
  ready=true;draw();button.dataset.visual='3d';syncMotion();
  return {destroy};
}
