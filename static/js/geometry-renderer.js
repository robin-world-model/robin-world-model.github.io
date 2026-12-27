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
    display: "111433 282267 3841a1 266bb8 078fc2 10b6bd 5adac1 b2efc4 f9f5c0 fffbed"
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

  async function prepare(item) {
    const [depth, normal]=await Promise.all([read(item.depth),read(item.normals)]);
    const {width:w,height:h}=depth;
    if(normal.width!==w || normal.height!==h) throw new Error("Map dimensions differ");
    const n=w*h, raw=new Float32Array(n), vectors=new Float32Array(n*4);
    const rgb=depth.data, map=normal.data;
    const grey=item.id==="cats";
    const distances=[3,10,27];
    for(let i=0;i<n;i++){
      const j=i*4;
      raw[i]=grey?rgb[j]/255:position(rgb[j],rgb[j+1],rgb[j+2])/255;
    }
    const key=new ImageData(w,h);
    // Reduce JPEG banding in the display only. Average neighboring samples
    // of similar depth, also checking orientation before combining normals.
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x,j=4*i, d=raw[i];
      const r=map[j]-127.5, g=map[j+1]-127.5, b=map[j+2]-127.5;
      let t=d, count=1, nx=r, ny=g, nz=b;
      if(x>0&&y>0&&x<w-1&&y<h-1){
        for(let k=-w;k<=w;k+=w)for(let u=-1;u<=1;u++){
          const neighbor=i+k+u;
          if(Math.abs(raw[neighbor]-d)>.04)continue;
          t+=raw[neighbor];count++;
          const m=4*neighbor;
          const ax=map[m]-127.5, ay=map[m+1]-127.5, az=map[m+2]-127.5;
          const weight=1-((r-ax)**2+(g-ay)**2+(b-az)**2)/900;
          if(weight<=0)continue;
          nx+=weight*ax;ny+=weight*ay;nz+=weight*az;
        }
      }
      const tone=display[Math.round(t/count*255)];
      key.data[j]=tone[0];key.data[j+1]=tone[1];key.data[j+2]=tone[2];key.data[j+3]=255;

      // Gray or unassigned regions stay unlit.
      if(r*r+g*g+b*b<900)continue;
      const length=Math.sqrt(nx*nx+ny*ny+nz*nz);
      vectors[j]=nx/length;vectors[j+1]=ny/length;vectors[j+2]=nz/length;
      // Approximate local contact shading using nearer neighbors in the depth map.
      let contact=0;
      for(const offset of distances){
        const left=i-Math.min(x,offset), right=i+Math.min(w-1-x,offset);
        const up=i-w*Math.min(y,offset),down=i+w*Math.min(h-1-y,offset);
        contact+=clamp((raw[left]-d)*9)+clamp((raw[right]-d)*9)+
                 clamp((raw[up]-d)*9)+clamp((raw[down]-d)*9);
      }
      vectors[j+3]=(0.69+0.31*d)*(1-0.052*contact);
    }
    return {w,h,key,vectors};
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

  // A movable warm key, cool fill and broad highlights on a neutral material.
  // Recompute only the lighting when the visitor moves the light.
  function shade(output,{w,h,vectors:v},x,y){
    const px=output.data;
    const sx=x*1.42, sy=y*1.32, sz=.65;
    const inv=1/Math.sqrt(sx*sx+sy*sy+sz*sz);
    const lx=sx*inv, ly=sy*inv, lz=sz*inv;
    const half=1/Math.sqrt(2+2*lz);
    let i=0;
    for(let row=0;row<h;row++){
      const sky=row/h, dy=1-2*sky-y*.82;
      for(let col=0;col<w;col++,i+=4){
        const ao=v[i+3];
        px[i+3]=255;
        if(!ao){
          px[i]=19+48*sky;px[i+1]=37+75*sky;px[i+2]=69+96*sky;
          continue;
        }
        const nx=v[i], ny=v[i+1], nz=v[i+2];
        const dot=nx*lx+ny*ly+nz*lz;
        const dx=2*col/w-1-x*.82;
        const falloff=.75+.41/(1+dx*dx+dy*dy);
        const direct=Math.max(0,dot*.84+.16)*falloff;
        const fill=Math.max(0,.76*nx+.25*ny+.25*nz);
        let spec=Math.max(0,(dot+nz)*half);
        spec*=spec;spec*=spec;spec*=spec;spec*=spec;
        const shine=spec*34;
        const ambient=ny*18+nz*17;
        px[i]  =ao*(23+ambient+236*direct+22*fill+shine);
        px[i+1]=ao*(46+ambient+159*direct+83*fill+shine);
        px[i+2]=ao*(83+ambient+ 92*direct+98*fill+shine);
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
    canvas.setAttribute("aria-label",item.title+(kind==="depth"?" · Relative depth":" · Shaded normals"));
    dataFor(item).then(data=>{
      if(signal.aborted||!canvas.isConnected)return;
      canvas.width=data.w;canvas.height=data.h;
      const ctx=canvas.getContext("2d");
      const output=kind==="depth"?data.key:ctx.createImageData(data.w,data.h);
      let x=-.72,y=.68,frame=0;
      function paint(){
        frame=0;
        if(signal.aborted||!canvas.isConnected)return;
        if(kind!=="depth")shade(output,data,x,y);
        ctx.putImageData(output,0,0);
        onLight?.(x,y);
        canvas.dataset.state="ready";
      }
      paint();
      if(!interactive || kind==="depth")return;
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
  return {bind,unbind,gradient};
})();
