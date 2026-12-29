// Display-only views of Robin-World's archived map figures. Inputs are JPEG
// visualizations, not metric depth or calibrated lighting measurements.
window.RobinGeometryRenderer = (() => {
  const cache = new Map();
  const bindings = new WeakMap();
  const clamp = (x, low=0, high=1) => Math.min(high,Math.max(low,x));
  const ramps = {
    // Samples along the color key of the archived inverse-depth figures.
    source: "30123b 382768 4146ab 4667dd 4387fc 36a8f9 23c4e3 18dcc4 2af19b 5afc6f 90fe48 bcf432 dddf37 f4c63a fda631 fc7e21 ed580e d93706 bd2102 9d0e01 7a0403",
    // An ordered lightness ramp for easier visual comparison of near and far.
    display: "201943 303283 334fbc 236fd1 0e94d0 08b6c4 2fc5b5 77d1ac c3d794 f7d581 ffe4a0 fff3d2"
  };
  function ramp(key) {
    const stops=ramps[key].split(" ").map(c=>c.match(/../g).map(s=>parseInt(s,16)));
    return Array.from({length:256},(_,i)=>{
      const p=i*(stops.length-1)/255, k=Math.min(stops.length-2,Math.floor(p));
      return stops[k].map((v,c)=>Math.round(v+(stops[k+1][c]-v)*(p-k)));
    });
  }
  function gradient(item, rendered) {
    const colors=rendered?ramps.display:item.id==="cats"?"000000 ffffff":ramps.source;
    return "linear-gradient(to right, #"+colors.split(" ").join(", #")+")";
  }
  const source=ramp("source"), display=ramp("display");
  // Lookup palette position rather than luminance, which reverses in a rainbow.
  const colorIndex=new Int16Array(32768).fill(-1);
  function position(r,g,b) {
    const key=(r>>3)*1024+(g>>3)*32+(b>>3);
    if(colorIndex[key]>=0) return colorIndex[key];
    r=(r&248)+4;g=(g&248)+4;b=(b&248)+4;
    let best=Infinity, index=0;
    for(let i=0;i<256;i++){
      const c=source[i], d=(c[0]-r)**2+(c[1]-g)**2+(c[2]-b)**2;
      if(d<best){best=d;index=i;}
    }
    return colorIndex[key]=index;
  }

  // Encode unit camera-space normals with continuous, direction-dependent
  // hues. A neutral gray is reserved for sites with no recorded normal.
  function normalColor(x,y,z,out,i) {
    if (!x && !y && !z) {
      out[i]=out[i+1]=out[i+2]=128;
      return;
    }
    // Left/right are cool/warm, the up axis is mint and +Z is violet.
    // Each row's length fits its channel, even for grazing angles.
    out[i]   = Math.round(152 + 92*x - 33*y + 9*z);
    out[i+1] = Math.round(136 - 14*x + 106*y + 19*z);
    out[i+2] = Math.round(157 - 43*x + 35*y + 77*z);
  }

  function normalKey(canvas) {
    const size=64, ctx=canvas.getContext("2d");
    canvas.width=canvas.height=size;
    const img=ctx.createImageData(size,size);
    for(let row=0,i=0;row<size;row++) for(let col=0;col<size;col++,i+=4) {
      const x=(col+.5)*2/size-1, y=1-(row+.5)*2/size, z2=1-x*x-y*y;
      if(z2<0)continue;
      normalColor(x,y,Math.sqrt(z2),img.data,i);
      img.data[i+3]=255;
    }
    ctx.putImageData(img,0,0);
  }

  async function read(src) {
    const img=new Image();
    img.src=src;
    await img.decode();
    const c=document.createElement("canvas");
    c.width=img.naturalWidth;c.height=img.naturalHeight;
    const ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,c.width,c.height);
  }

  // Smooth the display buffers along surfaces, never across a large change
  // in depth or normal. The fourth channel is inverse-depth palette position.
  function filter(src,dst,w,h,step,vertical){
    const stride=step*(vertical?w:1)*4, limit=(vertical?h:w)-step;
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      const a=vertical?y:x;
      const nx=src[i],ny=src[i+1],nz=src[i+2],rho=src[i+3];
      const valid=nx!==0||ny!==0||nz!==0;
      let r=nx*2,g=ny*2,b=nz*2,d=rho*2,count=2;
      for(let dir=-1;dir<=1;dir+=2){
        if(dir<0?a<step:a>=limit)continue;
        const k=i+dir*stride, delta=src[k+3]-rho;
        const wt=Math.max(0,1-420*delta*delta);
        d+=wt*src[k+3];count+=wt;
        if(!valid || !wt)continue;
        const dot=nx*src[k]+ny*src[k+1]+nz*src[k+2];
        if(!src[k]&&!src[k+1]&&!src[k+2])continue;
        const wn=wt*Math.max(0,1-(1-dot)*(step===1?1.35:3.8));
        r+=wn*src[k];g+=wn*src[k+1];b+=wn*src[k+2];
      }
      const inv=valid?1/Math.sqrt(r*r+g*g+b*b):0;
      dst[i]=r*inv;dst[i+1]=g*inv;dst[i+2]=b*inv;dst[i+3]=d/count;
    }
  }

  // Anti-alias one-pixel quantization artifacts in the display alone.
  // Limit smoothing to neighboring samples with similar relative depth,
  // and leave missing normals untouched.
  function finishMaps(key, orientation, vectors) {
    const {width:w,height:h}=key, step=w*4;
    const depth=key.data, normals=orientation.data;
    const a=depth.slice(), b=normals.slice();
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
      const i=(y*w+x)*4;
      if(!vectors[i]&&!vectors[i+1]&&!vectors[i+2])continue;
      const d=vectors[i+3];
      let weight=0, r=0,g=0,bl=0,u=0,v=0,z=0;
      for(let dy=-step;dy<=step;dy+=step)for(let dx=-4;dx<=4;dx+=4){
        const j=i+dy+dx;
        if(i===j || (!vectors[j]&&!vectors[j+1]&&!vectors[j+2]))continue;
        const k=(dy && dx ? .5 : 1)*Math.max(0,1-10*Math.abs(vectors[j+3]-d));
        weight+=k;
        r+=k*a[j];g+=k*a[j+1];bl+=k*a[j+2];
        u+=k*b[j];v+=k*b[j+1];z+=k*b[j+2];
      }
      if(weight<1)continue;
      const inv=1/(weight+6);
      depth[i]=(6*a[i]+r)*inv;
      depth[i+1]=(6*a[i+1]+g)*inv;
      depth[i+2]=(6*a[i+2]+bl)*inv;
      normals[i]=(6*b[i]+u)*inv;
      normals[i+1]=(6*b[i+1]+v)*inv;
      normals[i+2]=(6*b[i+2]+z)*inv;
    }
  }

  // Only aligned inputs without annotations can contribute texture to relighting.
  const textured=new Set(["library","terrace","camcorder","courtyard","cats"]);
  async function prepare(item) {
    const [depth, normal, input]=await Promise.all([read(item.depth),read(item.normals),
      textured.has(item.id)?read(item.rgb).catch(()=>null):null]);
    const {width:w,height:h}=depth;
    if(normal.width!==w || normal.height!==h) throw new Error("Map dimensions differ");
    const n=w*h, vectors=new Float32Array(n*4), temp=new Float32Array(n*4);
    const rgb=depth.data,map=normal.data,grey=item.grayscale || item.id==="cats";
    const albedo=input?.width===w && input.height===h?input.data:null;
    for(let j=0;j<n*4;j+=4){
      const r=map[j]-127.5,g=map[j+1]-127.5,b=map[j+2]-127.5;
      const len=r*r+g*g+b*b, inv=len>900?1/Math.sqrt(len):0;
      vectors[j]=r*inv;vectors[j+1]=g*inv;vectors[j+2]=b*inv;
      vectors[j+3]=grey?rgb[j]/255:position(rgb[j],rgb[j+1],rgb[j+2])/255;
    }
    for(const step of [1,2,4]){
      filter(vectors,temp,w,h,step,false);
      filter(temp,vectors,w,h,step,true);
    }
    const key=new ImageData(w,h),orientation=new ImageData(w,h);
    const colors=orientation.data, radii=[2,7,20], offsets=new Int32Array(4);
    // Keep normal directions separate from texture. Use neighboring depths
    // to approximate contact shadows in the shaded views.
    for(let y=0,j=0;y<h;y++) for(let x=0;x<w;x++,j+=4){
      const rho=vectors[j+3],nx=vectors[j],ny=vectors[j+1],nz=vectors[j+2];
      const color=display[Math.round(clamp(rho)*255)];
      key.data[j]=color[0];key.data[j+1]=color[1];key.data[j+2]=color[2];key.data[j+3]=255;
      colors[j+3]=255;
      const lightness=albedo?(.22*albedo[j]+.7*albedo[j+1]+.08*albedo[j+2])/255:.55;
      if(!nx&&!ny&&!nz){
        colors[j]=colors[j+1]=colors[j+2]=128;
        // Do not invent a surface where the figure has no normal.
        temp[j+3]=-1-lightness;continue;
      }
      normalColor(nx,ny,nz,colors,j);
      let occlusion=0, corners=0, variation=0;
      for(const radius of radii){
        offsets[0]=-4*Math.min(x,radius);
        offsets[1]=4*Math.min(w-1-x,radius);
        offsets[2]=-4*w*Math.min(y,radius);
        offsets[3]=4*w*Math.min(h-1-y,radius);
        for(let i=0;i<4;i++){
          const neighbor=j+offsets[i], delta=vectors[neighbor+3]-rho;
          const dot=nx*vectors[neighbor]+ny*vectors[neighbor+1]+nz*vectors[neighbor+2];
          corners+=clamp(.84-dot)*clamp(1-10*Math.abs(delta));
          occlusion+=clamp(delta*8);
          if(radius===2) variation+=clamp(1-dot);
        }
      }
      // Shading for the rendered gallery only. Use local geometry for
      // relief without projecting RGB texture onto the predicted maps.
      const ambient=1-.033*occlusion-.028*corners;
      const keyLight=.955+.118*ny+.043*nx+.054*nz;
      const value=Math.max(.63,ambient*keyLight);
      for(let c=0;c<3;c++) {
        key.data[j+c]=color[c]*value;
        colors[j+c]*=Math.max(.72,ambient)*(.885+.095*rho+.068*ny+.065*nz);
      }
      // Reduce harsh specular transitions in areas of rapid normal variation.
      const diffuse=1-.15*variation;
      temp[j]=nx*diffuse;temp[j+1]=ny*diffuse;temp[j+2]=nz*diffuse;
      temp[j+3]=(1-.043*occlusion)*(.98+.13*rho)*(1-.031*corners)*(.61+.71*lightness);
    }
    finishMaps(key,orientation,vectors);
    return {w,h,key,orientation,vectors:temp};
  }
  function dataFor(item) {
    if(!cache.has(item.id)){
      if(cache.size>=3)cache.delete(cache.keys().next().value);
      const load=prepare(item);
      cache.set(item.id,load);
      load.catch(()=>{if(cache.get(item.id)===load)cache.delete(item.id);});
    }
    return cache.get(item.id);
  }

  const tone = value => value<174?value:255-6561/(value-93);
  // A broad warm key and cyan rim against a cool sky. Dragging moves
  // the key and its highlight without re-filtering the maps.
  function shade(output,{w,h,vectors:v},x,y){
    const px=output.data;
    const sx=x*1.34,sy=y*1.22,sz=.73;
    const inv=1/Math.sqrt(sx*sx+sy*sy+sz*sz);
    const lx=sx*inv,ly=sy*inv,lz=sz*inv,half=1/Math.sqrt(2+2*lz);
    for(let row=0,i=0;row<h;row++){
      const sky=row/h,dy=1-2*sky-y*.85;
      for(let col=0;col<w;col++,i+=4){
        const gain=v[i+3];
        px[i+3]=255;
        if(gain<0){
          const base=137*(-gain-1);
          px[i]=27+base;px[i+1]=54+base;px[i+2]=89+base;
          continue;
        }
        const nx=v[i],ny=v[i+1],nz=v[i+2];
        const dot=nx*lx+ny*ly+nz*lz, dx=2*col/w-1-x*.85;
        const side=2*col/w-1;
        const falloff=.36+1.12/(1+1.45*(dx*dx+dy*dy));
        const direct=clamp((dot+.32)*.78)*falloff;
        const rim=Math.max(0,.81*nx+.44*ny+.16*nz);
        let spec=Math.max(0,(dot+nz)*half);
        spec*=spec;spec*=spec;spec*=spec;
        const shine=spec*spec*67*falloff;
        const ambient=ny*12+nz*23;
        const vertical=2*sky-1;
        const edge=1-.125*(side*side+vertical*vertical);
        const sheen=Math.max(0,ny)*(.28+.72*sky);
        const streak=sheen/(1+10*(side-.39*x)*(side-.39*x));
        const power=edge*gain;
        px[i]   = tone(power*(42+ambient+296*direct+9*rim+shine+42*streak-12*sheen));
        px[i+1] = tone(power*(51+ambient+179*direct+133*rim+shine+52*streak+9*sheen));
        px[i+2] = tone(power*(110+ambient+57*direct+108*rim+shine+52*streak+42*sheen));
      }
    }
  }
  // Leave the page header and its video free to load first. The comparison
  // canvas starts hidden, so observe its container rather than the canvas.
  function whenNear(canvas,item,signal) {
    const panel=canvas.closest("#geo-gallery, #geo-cmp");
    if (!panel || !window.IntersectionObserver) return dataFor(item);
    return new Promise(resolve=>{
      const observer=new IntersectionObserver(entries=>{
        if (!entries.some(e=>e.isIntersecting) || signal.aborted) return;
        observer.disconnect();
        resolve(dataFor(item));
      }, {rootMargin:"820px 0px"});
      observer.observe(panel);
      signal.addEventListener("abort",()=>observer.disconnect(),{once:true});
    });
  }
  function unbind(canvas) {
    bindings.get(canvas)?.abort();
    bindings.delete(canvas);
  }
  function bind(canvas,item,kind,{interactive=false,onError,onLight}={}) {
    unbind(canvas);
    const controller=new AbortController(),signal=controller.signal;
    bindings.set(canvas,controller);
    canvas.dataset.state="loading";
    canvas.setAttribute("aria-label",item.title+(kind==="depth"?" · Relative depth":kind==="orientation"?" · Surface orientations":" · Relit surface"));
    whenNear(canvas,item,signal).then(data=>{
      if(signal.aborted||!canvas.isConnected)return;
      canvas.width=data.w;canvas.height=data.h;
      const ctx=canvas.getContext("2d");
      const fixed=kind==="depth"?data.key:kind==="orientation"?data.orientation:null;
      const output=fixed || ctx.createImageData(data.w,data.h);
      let x=-.72,y=.68,frame=0;
      function paint(){
        frame=0;
        if(signal.aborted||!canvas.isConnected)return;
        if(!fixed)shade(output,data,x,y);
        ctx.putImageData(output,0,0);
        canvas.dataset.state="ready";
        onLight?.(x,y);
      }
      paint();
      if(!interactive || fixed)return;
      canvas.tabIndex=0;
      canvas.setAttribute("aria-label",item.title+" · Drag or use arrow keys to move the light. Home resets.");
      const move=(a,b)=>{
        x=clamp(a,-1,1);y=clamp(b,-1,1);
        if(!frame)frame=requestAnimationFrame(paint);
      };
      let drag=null;
      function point(e){
        const rect=canvas.getBoundingClientRect();
        move(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height);
      }
      canvas.addEventListener("pointerdown",e=>{
        if(e.button!==0 || drag!==null)return;
        drag=e.pointerId;canvas.setPointerCapture(drag);point(e);
      },{signal});
      canvas.addEventListener("pointermove",e=>{if(e.pointerId===drag)point(e);},{signal});
      canvas.addEventListener("lostpointercapture",()=>{drag=null;},{signal});
      canvas.addEventListener("dblclick",()=>move(-.72,.68),{signal});
      canvas.addEventListener("keydown",e=>{
        const directions={ArrowLeft:[x-.14,y],ArrowRight:[x+.14,y],ArrowUp:[x,y+.14],
                          ArrowDown:[x,y-.14],Home:[-.72,.68]};
        if(!directions[e.key])return;
        e.preventDefault();move(...directions[e.key]);
      },{signal});
    }).catch(()=>{
      if(!signal.aborted){canvas.dataset.state="unavailable";onError?.();}
    });
    return ()=>controller.abort();
  }
  return {bind,unbind,gradient,display,position,normalColor,normalKey};
})();
