// Display-only views of SpatialWorld-R1's archived map figures. Inputs are JPEG
// visualizations, not metric depth or calibrated lighting measurements.
window.SpatialWorldGeometryRenderer = (() => {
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
    const colors=rendered ? ramps.display : item.id==="cats" ? "000000 ffffff" : ramps.source;
    return "linear-gradient(to right, #"+colors.split(" ").join(", #")+")";
  }
  const source=ramp("source"), display=ramp("display");
  // Display parameters only. A power curve redistributes the colors along
  // relative depth without changing the order of samples or the 3D lift.
  // Use smaller footprints for thin structures and softer light for foliage.
  const profiles = {
    library:   { gamma: .86,  steps: [1,2,4,2],   edge: .044, soft: .30, light: [-.60,.48] },
    racer:     { gamma: .76,  steps: [1,2,3,1],   edge: .052, soft: .38, light: [ .55,.57] },
    courtyard: { gamma: .73,  steps: [1,1,2,3,1], edge: .069, soft: .85, light: [-.41,.63] },
    dining:    { gamma: .88,  steps: [1,2,4,3,1], edge: .046, soft: .47, light: [ .64,.32] },
    terrace:   { gamma: .93,  steps: [1,2,3,1],   edge: .038, soft: .38, light: [-.34,.69] },
    train:     { gamma: .82,  steps: [1,1,2,1],   edge: .032, soft: .44, light: [ .32,-.37] },
    desk:      { gamma: 1.04, steps: [1,2,1],     edge: .036, soft: .33, light: [-.40,.35] },
    camcorder: { gamma: 1.38, steps: [1,2,3,2,1], edge: .058, soft: .53, light: [ .66,.23] },
    cats:      { gamma: 1.06, steps: [1,2,3,1],   edge: .042, soft: .40, light: [-.63,.18] }
  };
  const standard={gamma:1,steps:[1,2,4],edge:.049,soft:.32,light:[-.72,.68]};
  // The two-cat figure uses only the middle of the grayscale range.
  // A smooth S curve keeps detail in both tails without a hard cutoff.
  function distanceColor(rho, profile) {
    const v=profile===profiles.cats ? rho*rho*(3-2*rho) : rho;
    return display[Math.round(255*Math.pow(clamp(v),profile.gamma))];
  }

  // Seed each color cell with a nearby segment, then project the actual
  // 8-bit color onto the polyline. Avoid visible 5-bit bands on flat planes.
  const segments=ramps.source.split(" ").map(c=>c.match(/../g).map(s=>parseInt(s,16)));
  const seeds=new Int16Array(32768).fill(-1);
  function position(r,g,b) {
    const key=(r>>3)*1024+(g>>3)*32+(b>>3);
    let seed=seeds[key], best=Infinity, index=0;
    if(seed<0){
      const R=(r&248)+4,G=(g&248)+4,B=(b&248)+4;
      for(let i=0;i<segments.length;i++){
        const v=segments[i], d=(R-v[0])**2+(G-v[1])**2+(B-v[2])**2;
        if(d<best){best=d;seed=i;}
      }
      seeds[key]=seed;
    }
    best=Infinity;
    const last=Math.min(seed+1,segments.length-2);
    for(let i=Math.max(0,seed-2);i<=last;i++){
      const u=segments[i],v=segments[i+1];
      const a=v[0]-u[0], h=v[1]-u[1], c=v[2]-u[2];
      const dr=r-u[0],dg=g-u[1],db=b-u[2];
      const t=clamp((a*dr+h*dg+c*db)/(a*a+h*h+c*c));
      const error=(dr-t*a)**2+(dg-t*h)**2+(db-t*c)**2;
      if(error<best){best=error;index=i+t;}
    }
    return index*255/(segments.length-1);
  }

  // Remove isolated compression colors at depth edges only when opposing
  // samples agree. A one-pixel strap supported along its axis is retained.
  function cleanFringes(src,w,h){
    const copy=src.slice(), row=w*4;
    const axes=[4,row,row-4,row+4];
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
      const i=(y*w+x)*4+3, center=copy[i];
      let supported=false, matches=0, total=0;
      for(let j=0;j<4;j++){
        const a=copy[i-axes[j]], b=copy[i+axes[j]];
        if(Math.abs(a-center)<.048 || Math.abs(b-center)<.048){supported=true;break;}
        if(Math.abs(a-b)<.026){
          const mean=.5*(a+b);
          if(!matches || Math.abs(mean-total/matches)<.05){matches++;total+=mean;}
        }
      }
      if(!supported && matches>=3)src[i]=total/matches;
    }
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
  function filter(src,dst,w,h,step,vertical,profile){
    const angle=step===1 ? 1.45-profile.soft : 4.6-2*profile.soft;
    const stride=step*(vertical?w:1)*4, limit=(vertical?h:w)-step;
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      const a=vertical?y:x;
      const nx=src[i],ny=src[i+1],nz=src[i+2],rho=src[i+3];
      const valid=nx!==0||ny!==0||nz!==0;
      let r=nx*2,g=ny*2,b=nz*2,d=rho*2,count=2;
      for(let dir=-1;dir<=1;dir+=2){
        if(dir<0?a<step:a>=limit)continue;
        const k=i+dir*stride, delta=src[k+3]-rho;
        const wt=Math.max(0,1-(delta/profile.edge)**2);
        d+=wt*src[k+3];count+=wt;
        if(!valid || !wt)continue;
        const dot=nx*src[k]+ny*src[k+1]+nz*src[k+2];
        if(!src[k]&&!src[k+1]&&!src[k+2])continue;
        const wn=wt*Math.max(0,1-(1-dot)*angle);
        r+=wn*src[k];g+=wn*src[k+1];b+=wn*src[k+2];
      }
      const inv=valid?1/Math.sqrt(r*r+g*g+b*b):0;
      dst[i]=r*inv;dst[i+1]=g*inv;dst[i+2]=b*inv;dst[i+3]=d/count;
    }
  }

  // Anti-alias one-pixel quantization artifacts in the display alone.
  // Limit smoothing to neighboring samples with similar relative depth,
  // and leave missing normals untouched.
  function finishMaps(key, orientation, vectors, profile, lighting) {
    const {width:w,height:h}=key, step=w*4;
    const depth=key.data, normals=orientation.data;
    const a=depth.slice(), b=normals.slice();
    const center=5.2-4.6*profile.soft;
    // Pre-filter lighting once per scene, keeping the interactive pass cheap.
    const light=lighting && lighting.slice();
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
      const i=(y*w+x)*4;
      const missing=!vectors[i]&&!vectors[i+1]&&!vectors[i+2];
      const d=vectors[i+3];
      let weight=0, valid=0, r=0,g=0,bl=0,u=0,v=0,z=0;
      let lx=0,ly=0,lz=0,gain=0;
      for(let dy=-step;dy<=step;dy+=step)for(let dx=-4;dx<=4;dx+=4){
        const j=i+dy+dx;
        if(i===j)continue;
        const k=(dy && dx ? .5 : 1)*(.26+.74*Math.max(0,1-10*Math.abs(vectors[j+3]-d)));
        weight+=k;
        r+=k*a[j];g+=k*a[j+1];bl+=k*a[j+2];
        if(missing || (!vectors[j]&&!vectors[j+1]&&!vectors[j+2]))continue;
        valid+=k;
        u+=k*b[j];v+=k*b[j+1];z+=k*b[j+2];
        if(light){
          lx+=k*light[j];ly+=k*light[j+1];lz+=k*light[j+2];
          gain+=k*light[j+3];
        }
      }
      if(weight<1)continue;
      let inv=1/(weight+center);
      depth[i]=(center*a[i]+r)*inv;
      depth[i+1]=(center*a[i+1]+g)*inv;
      depth[i+2]=(center*a[i+2]+bl)*inv;
      if(missing)continue;
      inv=1/(valid+center);
      normals[i]=(center*b[i]+u)*inv;
      normals[i+1]=(center*b[i+1]+v)*inv;
      normals[i+2]=(center*b[i+2]+z)*inv;
      if(light){
        lighting[i]=(center*light[i]+lx)*inv;
        lighting[i+1]=(center*light[i+1]+ly)*inv;
        lighting[i+2]=(center*light[i+2]+lz)*inv;
        lighting[i+3]=(center*light[i+3]+gain)*inv;
      }
    }
  }

  // Keep the published normals as the only source of pixels. Tighten
  // existing transitions for display without changing the lighting vectors.
  function detailView(image, id) {
    const profile=profiles[id];
    const {width:w,height:h,data:src}=image, row=w*4;
    const out=new ImageData(2*w,2*h), dst=out.data;
    const line=new Uint8ClampedArray(w*h*8);
    const sharp=src.slice();
    // Avoid amplifying isolated JPEG speckles, flat fields and missing
    // normals. Limit the boost to the existing local color envelope.
    // Only the relative contrast of matching edges informed these scalar
    // gains. No generated color samples or contours enter the renderer.
    const gainByScene={library:.78,racer:.79,dining:.75,train:.64,terrace:.82};
    const amount=(gainByScene[id] || .77)-.37*profile.soft;
    for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
      const i=(w*y+x)*4;
      if(src[i]===128&&src[i+1]===128&&src[i+2]===128)continue;
      let contrast=0, edge=0, u=0, v=0;
      for(let c=i;c<i+3;c++){
        const dx=src[c+4]-src[c-4],dy=src[c+row]-src[c-row];
        const energy=dx*dx+dy*dy;
        contrast+=energy;
        if(energy>edge){
          edge=energy;
          u=2*dx+src[c+8]-src[c-8];v=2*dy+src[c+2*row]-src[c-2*row];
        }
      }
      const gain=amount*contrast/(contrast+384);
      if(gain<.04)continue;
      // Smooth a short distance along the edge before adding contrast
      // across it. This limits the visibility of stair steps on thin rods.
      const vertical=Math.abs(u)>Math.abs(v);
      const step=vertical?row:4;
      const slope=Math.min(Math.abs(u),Math.abs(v))/Math.max(1,Math.abs(u),Math.abs(v));
      const offset=(u*v>0?-1:1)*(vertical?4:row);
      const along=.42*contrast/(contrast+750);
      for(let c=i;c<i+3;c++){
        const l=src[c-8],r=src[c+8],t=src[c-row*2],b=src[c+row*2];
        const here=src[c];
        const axis=src[c-step]+src[c+step];
        const diagonal=src[c-step-offset]+src[c+step+offset];
        const tangent=.5*(axis+slope*(diagonal-axis));
        const center=here+clamp((tangent-here)*along,-13,13);
        const detail=(center-.25*(l+r+t+b))*gain;
        sharp[c]=clamp(center+clamp(detail,-15,15),
          Math.min(l,r,t,b,here),Math.max(l,r,t,b,here));
      }
    }
    // Clamped cubic interpolation. At quarter-pixel offsets the two
    // weights for samples outside the central pair are -9/128 and -3/128.
    function doubleAxis(from,to,lines,length,inRow,outRow,stride) {
      for(let n=0;n<lines;n++){
        let i=n*inRow,j=n*outRow;
        const last=i+(length-1)*stride;
        for(let c=0;c<4;c++){
          to[j+c]=from[i+c];to[j+(2*length-1)*stride+c]=from[last+c];
        }
        j+=stride;
        for(let k=0;k<length-1;k++,i+=stride,j+=stride*2) {
          const left=k===0?i:i-stride, next=i+stride;
          const right=k>=length-2?next:next+stride;
          for(let c=0;c<3;c++){
            const a=from[left+c],b=from[i+c],d=from[next+c],e=from[right+c];
            const low=Math.min(b,d),high=Math.max(b,d);
            to[j+c]=clamp((111*b+29*d-9*a-3*e)/128,low,high);
            to[j+stride+c]=clamp((29*b+111*d-3*a-9*e)/128,low,high);
          }
          to[j+3]=to[j+stride+3]=255;
        }
      }
    }
    doubleAxis(sharp,line,h,w,row,row*2,4);
    doubleAxis(line,dst,2*w,h,4,4,row*2);
    return out;
  }

  // Only aligned inputs without annotations can contribute texture to relighting.
  const textured=new Set(["library","terrace","camcorder","courtyard","cats"]);
  async function prepare(item, paper) {
    const profile=profiles[item.id] || standard;
    const [depth, normal, input]=await Promise.all([read(item.depth),read(item.normals),
      !paper && textured.has(item.id)?read(item.rgb).catch(()=>null):null]);
    const {width:w,height:h}=depth;
    if(normal.width!==w || normal.height!==h) throw new Error("Map dimensions differ");
    const n=w*h, vectors=new Float32Array(n*4), temp=new Float32Array(n*4);
    const strength=new Uint8ClampedArray(n);
    const rgb=depth.data,map=normal.data,grey=item.grayscale || item.id==="cats";
    const albedo=input?.width===w && input.height===h?input.data:null;
    for(let j=0;j<n*4;j+=4){
      const r=map[j]-127.5,g=map[j+1]-127.5,b=map[j+2]-127.5;
      const len=r*r+g*g+b*b, inv=len>900?1/Math.sqrt(len):0;
      // Near-gray JPEG pixels encode little directional information.
      // Fade their display chroma instead of amplifying compression noise.
      strength[j/4]=inv?(1/inv-30)*5.5:0;
      vectors[j]=r*inv;vectors[j+1]=g*inv;vectors[j+2]=b*inv;
      vectors[j+3]=grey?rgb[j]/255:position(rgb[j],rgb[j+1],rgb[j+2])/255;
    }
    // A small binomial window avoids imprinting JPEG blocks onto smooth
    // surfaces. Pixels with no normal remain neutral.
    const weights=strength.slice();
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(!weights[i])continue;
      const cross=weights[i-w]+weights[i+w]+weights[i-1]+weights[i+1];
      const corners=weights[i-w-1]+weights[i-w+1]+weights[i+w-1]+weights[i+w+1];
      strength[i]=(4*weights[i]+2*cross+corners)/16;
    }
    if (!grey) cleanFringes(vectors,w,h);
    for(const step of profile.steps){
      filter(vectors,temp,w,h,step,false,profile);
      filter(temp,vectors,w,h,step,true,profile);
    }
    const key=new ImageData(w,h),orientation=new ImageData(w,h);
    const colors=orientation.data, radii=[2,7,20], offsets=new Int32Array(4);
    // Keep normal directions separate from texture. Use neighboring depths
    // to approximate contact shadows in the shaded views.
    for(let y=0,j=0;y<h;y++) for(let x=0;x<w;x++,j+=4){
      const rho=vectors[j+3],nx=vectors[j],ny=vectors[j+1],nz=vectors[j+2];
      const chroma=strength[j/4]/255;
      // The paper-color view uses the original scale and no extra lighting.
      if(paper){
        const idx=Math.round(clamp(rho)*255), c=source[idx];
        key.data[j]=grey?idx:c[0];key.data[j+1]=grey?idx:c[1];key.data[j+2]=grey?idx:c[2];key.data[j+3]=255;
        colors[j]=127.5*(1+chroma*nx);colors[j+1]=127.5*(1+chroma*ny);colors[j+2]=127.5*(1+chroma*nz);colors[j+3]=255;
        continue;
      }
      const color=distanceColor(rho,profile);
      key.data[j]=color[0];key.data[j+1]=color[1];key.data[j+2]=color[2];key.data[j+3]=255;
      colors[j+3]=255;
      const lightness=albedo?(.22*albedo[j]+.7*albedo[j+1]+.08*albedo[j+2])/255:.55;
      if(!nx&&!ny&&!nz){
        colors[j]=colors[j+1]=colors[j+2]=128;
        // Do not invent a surface where the figure has no normal.
        for(let c=0;c<3;c++)key.data[j+c]*=.95;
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
      const rough=clamp(variation*.31)*profile.soft;
      const ambient=1-(.034*occlusion+.033*corners)*(1-rough);
      const light=profile.light[0]*nx+profile.light[1]*ny+.69*nz;
      const rim=clamp(.55*nx+.8*ny+.16*nz);
      const value=clamp(ambient*(.917+(.18*light+.064*rim)*(1-rough)),.65,1.12);
      const facing=clamp(.5+.5*light);
      const intensity=clamp(ambient*(.79+.17*rho+.18*facing),.68,1.06);
      for(let c=0;c<3;c++) {
        key.data[j+c]=color[c]*value;
        colors[j+c]=128+(colors[j+c]*intensity-128)*chroma;
      }
      // Reduce harsh specular transitions in areas of rapid normal variation.
      const diffuse=1-.12*variation;
      temp[j]=nx*diffuse;temp[j+1]=ny*diffuse;temp[j+2]=nz*diffuse;
      temp[j+3]=(1-.035*occlusion)*(.96+.11*rho)*(1-.023*corners)*(.67+.55*lightness);
    }
    finishMaps(key,orientation,vectors,profile,paper?null:temp);
    return {w,h,key,orientation,vectors:paper?null:temp,strength:paper?null:strength,light:profile.light};
  }
  function dataFor(item) {
    const key=item.id+(item.paper?"-paper":"");
    if(!cache.has(key)){
      if(cache.size>=3)cache.delete(cache.keys().next().value);
      const load=prepare(item,item.paper);
      cache.set(key,load);
      load.catch(()=>{if(cache.get(key)===load)cache.delete(key);});
    }
    return cache.get(key);
  }

  const tone = value => value<174?value:255-6561/(value-93);
  // A broad warm key and cyan rim against a cool sky. Dragging moves
  // the key and its highlight without re-filtering the maps.
  function shade(output,{w,h,vectors:v,strength},x,y){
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
        const falloff=.40+.96/(1+1.45*(dx*dx+dy*dy));
        const direct=clamp((dot+.37)*.70)*falloff;
        const rim=Math.max(0,.81*nx+.44*ny+.16*nz);
        let spec=Math.max(0,(dot+nz)*half);
        spec*=spec;spec*=spec;spec*=spec;
        const shine=spec*spec*48*falloff;
        const ambient=ny*12+nz*23;
        const vertical=2*sky-1;
        const edge=1-.125*(side*side+vertical*vertical);
        const sheen=Math.max(0,ny)*(.28+.72*sky);
        const streak=sheen/(1+10*(side-.39*x)*(side-.39*x));
        const power=edge*gain;
        const opacity=strength[i/4]/255;
        const indirect=1-opacity;
        px[i]   = indirect*90 + opacity*tone(power*(47+ambient+256*direct+9*rim+shine+42*streak-12*sheen));
        px[i+1] = indirect*118 + opacity*tone(power*(60+ambient+159*direct+117*rim+shine+52*streak+9*sheen));
        px[i+2] = indirect*156 + opacity*tone(power*(112+ambient+54*direct+98*rim+shine+52*streak+42*sheen));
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
      if(kind==="orientation" && profiles[item.id] && !data.detail){
        data.detail=detailView(data.orientation,item.id);
      }
      const fixed=kind==="depth"?data.key:kind==="orientation"?(data.detail || data.orientation):null;
      canvas.width=fixed?.width || data.w;
      canvas.height=fixed?.height || data.h;
      const ctx=canvas.getContext("2d");
      const output=fixed || ctx.createImageData(data.w,data.h);
      let [x,y]=data.light, frame=0;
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
      canvas.addEventListener("dblclick",()=>move(...data.light),{signal});
      canvas.addEventListener("keydown",e=>{
        const directions={ArrowLeft:[x-.14,y],ArrowRight:[x+.14,y],ArrowUp:[x,y+.14],
                          ArrowDown:[x,y-.14],Home:data.light};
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
