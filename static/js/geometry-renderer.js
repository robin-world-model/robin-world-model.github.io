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
    display: "191742 302979 364bb9 1978d2 08a2d9 0dc5cc 67e0c5 bceec1 ffeec1 fffbea"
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
        const wn=wt*Math.max(0,1-(1-dot)*(step===1?1.7:5));
        r+=wn*src[k];g+=wn*src[k+1];b+=wn*src[k+2];
      }
      const inv=valid?1/Math.sqrt(r*r+g*g+b*b):0;
      dst[i]=r*inv;dst[i+1]=g*inv;dst[i+2]=b*inv;dst[i+3]=d/count;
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
    const rgb=depth.data,map=normal.data,grey=item.id==="cats";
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
    // to approximate soft contact shadows only for the relit illustration.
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
      // A less saturated orientation view; invalid pixels stay neutral gray.
      colors[j]=135+110*nx+10*ny;
      colors[j+1]=140+105*ny-14*nx;
      colors[j+2]=154+95*nz+12*ny-15*nx;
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
      // Reduce harsh specular transitions in areas of rapid normal variation.
      const diffuse=1-.15*variation;
      temp[j]=nx*diffuse;temp[j+1]=ny*diffuse;temp[j+2]=nz*diffuse;
      temp[j+3]=(1-.043*occlusion)*(.98+.13*rho)*(1-.031*corners)*(.61+.71*lightness);
    }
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
    dataFor(item).then(data=>{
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
  return {bind,unbind,gradient,display,position};
})();
