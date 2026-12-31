// Four regular triangular faces, each with nine independently selectable previews.
// The face-local basis maps directly to a canvas affine transform under orthographic projection.
window.SpatialWorldTetrahedron = function (canvas, faces, select, step, getVideo) {
  const { Vector3: V, Quaternion: Q, Matrix4 } = window.THREE;
  const ctx = canvas.getContext("2d");
  const tip = canvas.parentElement.querySelector(".rw-tip");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const axis = (x, y, z, angle) => new Q().setFromAxisAngle(new V(x, y, z), angle);
  const a = Math.sqrt(2) / 3;
  const vertices = [new V(0, 1, 0), new V(-Math.sqrt(3)*a, -1/3, a),
                    new V(Math.sqrt(3)*a, -1/3, a), new V(0, -1/3, -2*a)];
  const side = 900, h = side * Math.sqrt(3) / 2;
  const top = [side/2, 0], left = [0, h], right = [side, h];
  // Three rows (1 + 3 + 5). Start with the inverted central preview.
  const tw = side/3, th = h/3;
  const at = (row,col) => [side/2 + tw*(col-row/2), row*th];
  const tiles = [];
  for (let row=0; row<3; row++) {
    for (let col=0; col<=row; col++) {
      const t=at(row,col), l=at(row+1,col), r=at(row+1,col+1);
      tiles.push([t,l,r]);
      if (col<row) tiles.push([t,at(row,col+1),r]);
    }
  }
  tiles.unshift(...tiles.splice(2,1));
  const light = new V(-0.28, 0.65, 0.71).normalize();

  function basis([i,j,k]) {
    const x = vertices[k].clone().sub(vertices[j]).normalize();
    const z = vertices[i].clone().add(vertices[j]).add(vertices[k]).normalize();
    return new Q().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
  }
  // Vertex order gives outward normals and keeps each face upright when selected.
  const layout = {sim:[0,1,2], geo:[0,2,3], qa:[0,3,1], cam:[3,2,1]};
  const home = axis(0,0,1,0.05).multiply(axis(1,0,0,0.276))
    .multiply(axis(0,1,0,-0.855)).multiply(basis(layout.sim));
  const sides = Object.entries(layout).map(([key, ids]) => {
    const frame = basis(ids);
    const normal = new V(0,0,1).applyQuaternion(frame);
    const pose = home.clone().multiply(frame.invert());
    return {key, ids, normal, pose, items:faces[key].items};
  });
  const pose = home.clone().multiply(basis(layout.sim).invert());
  const regions = [];
  let focus = "sim", index = 0, hover = null, drag = null, movement = null;
  let width, height, dpr, visible = false, frameId = 0, lastPaint = 0;

  const orbit = window.SpatialWorldOrbit?.(ctx);

  // Each face passes the camera once per orbit. Automatic selections must
  // follow the pose without starting another animation towards a preset.
  const spinAxis = new V(.335,.918,-.215).normalize();
  const spinStep = new Q();
  const orbitMs = 28000;
  const root = canvas.closest("#rw-showcase");
  const spinButton = root.querySelector("#rw-spin");
  const lastShown = new Map();
  const pointers = new Set();
  let enabled = !reduce.matches, pointerOver = false, keyFocus = false;
  let lastSpin = 0, resumeAt = 0, wake;
  function canTurn() {
    return enabled && visible && !document.hidden && !pointerOver && !keyFocus &&
      !pointers.size && !drag && !movement && !document.fullscreenElement &&
      !root.querySelector(".rw-wide") && performance.now() >= resumeAt;
  }
  function waitForIdle(ms) {
    clearTimeout(wake);
    lastSpin = 0;
    resumeAt = Math.max(resumeAt, performance.now()+ms);
    if (enabled && visible) wake = setTimeout(queue, Math.ceil(resumeAt-performance.now())+2);
  }
  function setSpin(active) {
    enabled = active;
    resumeAt = 0;
    spinButton.setAttribute("aria-pressed", active);
    spinButton.title = active ? "Pause rotation and demos" : "Resume rotation and demos";
    spinButton.setAttribute("aria-label","Automatic rotation and demo switching");
    waitForIdle(0);
    queue();
  }
  spinButton.onclick = () => setSpin(!enabled);
  setSpin(enabled);
  reduce.addEventListener("change", () => setSpin(!reduce.matches));
  document.addEventListener("visibilitychange",()=>waitForIdle(650));
  document.addEventListener("fullscreenchange",()=>waitForIdle(1500));

  // Hover can be brief. Leave more reading time after a tap, drag or answer.
  for (const area of [canvas, root.querySelector(".rw-view"), root.querySelector(".rw-faces")]) {
    area.addEventListener("pointerenter", e=>{
      if (e.pointerType!=="touch") {pointerOver=true;lastSpin=0;}
    });
    area.addEventListener("pointerleave", e=>{
      if (e.pointerType!=="touch") {pointerOver=false;waitForIdle(900);}
    });
  }
  root.addEventListener("pointerdown",e=>{
    keyFocus=false;
    if (spinButton.contains(e.target)) return;
    pointers.add(e.pointerId);
    lastSpin=0;
  },true);
  function finishInput(e) {
    if (pointers.delete(e.pointerId)) waitForIdle(8000);
  }
  for (const type of ["pointerup","pointercancel"]) document.addEventListener(type,finishInput,true);
  root.addEventListener("focusin",e=>{
    keyFocus=!spinButton.contains(e.target) && e.target.matches(":focus-visible");
    lastSpin=0;
  });
  root.addEventListener("focusout",()=>{keyFocus=false;waitForIdle(1000);});
  root.addEventListener("keydown",e=>{
    if (!spinButton.contains(e.target)) {keyFocus=true;waitForIdle(8000);}
  });
  window.addEventListener("blur",()=>{pointers.clear();waitForIdle(900);});

  // Rounded inset paths leave a continuous dark rim between the tiles.
  function triangle(points, inset, corner) {
    const center = [0,1].map(d => points.reduce((sum,p) => sum + p[d]/3, 0));
    const pts = points.map(p => p.map((n,d) => n+(center[d]-n)*inset));
    const path = new Path2D();
    path.moveTo((pts[0][0]+pts[2][0])/2, (pts[0][1]+pts[2][1])/2);
    pts.forEach((p,i) => path.arcTo(...p,...pts[(i+1)%3],corner));
    path.closePath();
    return {path,center};
  }
  const shell = triangle([top,left,right],0,8).path;
  const geometry = tiles.map(points => {
    const {path,center} = triangle(points,0.068,10);
    const x = Math.min(...points.map(p=>p[0])), y = Math.min(...points.map(p=>p[1]));
    return {path,center,x,y,rim:triangle(points,0.024,12).path, area:triangle(points,0,0).path};
  });
  const metallic = ctx.createLinearGradient(0,0,side*0.65,h);
  ["#acbbcf","#4c5b72","#182136","#495975","#172031"].forEach((c,i)=>metallic.addColorStop(i/4,c));
  const sheen = ctx.createLinearGradient(0,0,side*0.32,h);
  sheen.addColorStop(0,"#ffffff40"); sheen.addColorStop(0.45,"#ffffff00"); sheen.addColorStop(1,"#060f231c");

  function queue() {
    if (visible && !document.hidden && !frameId) frameId = requestAnimationFrame(paint);
  }
  for (const face of sides) {
    face.photos = face.items.map((item,slot) => {
      const image = new Image();
      image.decoding = "async";
      // Bound texture size for the small previews, especially on high-DPI phones.
      image.onload = () => {
        if (image.naturalWidth > 448) {
          const texture = document.createElement("canvas");
          texture.width = 384; texture.height = 333;
          const pen = texture.getContext("2d");
          const scale = Math.max(texture.width/image.naturalWidth,texture.height/image.naturalHeight);
          const w = scale * image.naturalWidth, h = scale * image.naturalHeight;
          pen.drawImage(image,(texture.width-w)/2,(texture.height-h)/2,w,h);
          face.photos[slot] = texture;
        }
        queue();
      };
      image.src = item.thumb;
      return image;
    });
  }
  function drawPhoto(media,x,y) {
    const w = media.videoWidth || media.naturalWidth || media.width, v = media.videoHeight || media.naturalHeight || media.height;
    if (!w || !v) return;
    const scale = Math.max(tw/w, th/v);
    ctx.drawImage(media, x + (tw-w*scale)/2, y + (th-v*scale)/2, w*scale, v*scale);
  }
  function drawFace(face, points, normal) {
    const [t,u,v] = face.ids.map(i=>points[i]);
    const xx=(v.x-u.x)/side, xy=(v.y-u.y)/side;
    const yx=((u.x+v.x)/2-t.x)/h, yy=((u.y+v.y)/2-t.y)/h;
    ctx.save();
    ctx.transform(xx,xy,yx,yy,t.x-xx*side/2,t.y-xy*side/2);
    ctx.lineJoin="round";
    ctx.fillStyle="#132035"; ctx.strokeStyle="#192437"; ctx.lineWidth=11;
    ctx.fill(shell); ctx.stroke(shell);
    ctx.lineWidth=4; ctx.strokeStyle=metallic; ctx.stroke(shell);
    const lighting = Math.max(0,normal.dot(light));
    for (const [i, g] of geometry.entries()) {
      const selected=face.key===focus && i===index;
      const over=hover && hover.key===face.key && hover.index===i;
      const video=selected && face.key==="sim" ? getVideo() : null;
      ctx.fillStyle=metallic; ctx.fill(g.rim);
      ctx.save();
      ctx.clip(g.path);
      ctx.fillStyle=faces[face.key].color; ctx.fillRect(g.x,g.y,tw,th);
      drawPhoto(video && video.readyState>=2 ? video : face.photos[i],g.x,g.y);
      ctx.fillStyle="rgba(8,16,38," + (over || selected ? 0 : 0.27*(1-lighting)) + ")";
      ctx.fill(g.path);
      ctx.fillStyle=sheen; ctx.fill(g.path);
      ctx.restore();
      ctx.lineWidth=3; ctx.strokeStyle="rgba(238,245,255,0.65)"; ctx.stroke(g.path);
      if (selected || over) {
        ctx.strokeStyle=selected ? faces[face.key].edge : "#fff";
        ctx.lineWidth=selected ? 12 : 7; ctx.stroke(g.path);
        ctx.strokeStyle="#fff"; ctx.lineWidth=4; ctx.stroke(g.path);
      }
      const [cx,cy]=g.center;
      // Save the same transform used for drawing to test the actual projected tile.
      regions.push({key:face.key, index:i, matrix:ctx.getTransform(), area:g.area,
        x:t.x+xx*(cx-side/2)+yx*cy, y:t.y+xy*(cx-side/2)+yy*cy, facing:normal.z, selected});
    }
    ctx.restore();
  }
  function marker(p, now) {
    const size = Math.max(9,Math.min(width,height)*0.031)*Math.min(1,p.facing*2.2);
    ctx.save();ctx.translate(p.x,p.y);ctx.scale(size/15,size/15);
    ctx.fillStyle=faces[p.key].color;
    ctx.beginPath();ctx.arc(0,0,15,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=1.8;ctx.strokeStyle="#fff";ctx.stroke();
    ctx.lineCap="round";ctx.lineWidth=2.3;
    const playing = p.key==="sim" && !getVideo()?.paused && !reduce.matches;
    for(let i=-1;i<=1;i++) {
      const m=playing ? 4.5+2.2*Math.sin(now/170+i*1.7) : (i ? 3.2 : 6);
      ctx.beginPath();ctx.moveTo(4.4*i,-m);ctx.lineTo(4.4*i,m);ctx.stroke();
    }
    ctx.restore();
  }
  function paint(now) {
    frameId=0;
    if(!visible || !width || !height) return;
    const video=getVideo();
    const animateVideo=video && !video.paused && !video.ended;
    const spinning=canTurn();
    if (!movement && (spinning || animateVideo) && !drag && now-lastPaint<31) {queue();return;}
    lastPaint=now;
    if (spinning) {
      // Integrate visible time only. No jump on hover exit or after a background tab.
      const elapsed=lastSpin ? Math.min(64,now-lastSpin) : 0;
      orbit?.advance(elapsed);
      pose.premultiply(spinStep.setFromAxisAngle(spinAxis,elapsed*Math.PI*2/orbitMs)).normalize();
      lastSpin=now;
    } else lastSpin=0;
    if(movement) {
      const p=Math.min(1,(now-movement.start)/movement.ms);
      pose.slerpQuaternions(movement.from,movement.to,p*p*(3-2*p));
      if(p>=1) movement=null;
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
    orbit?.draw(width, height, false);
    const pts=vertices.map(v=>v.clone().applyQuaternion(pose));
    const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
    const x0=(Math.min(...xs)+Math.max(...xs))/2, y0=(Math.min(...ys)+Math.max(...ys))/2;
    const scale=Math.min(width*.516, height*.510, height*.815/(Math.max(...ys)-Math.min(...ys)));
    pts.forEach(p=>{p.x=width/2+(p.x-x0)*scale;p.y=height*.476-(p.y-y0)*scale;});
    // Fill bevel seams where adjacent faces meet, including edge-on views.
    ctx.lineWidth = Math.max(2,scale * .013);
    ctx.lineJoin="round";ctx.lineCap="round";ctx.strokeStyle=ctx.fillStyle="#192437";
    for(const {ids} of sides) {
      ctx.beginPath();
      ids.forEach(i=>ctx.lineTo(pts[i].x,pts[i].y));
      ctx.closePath();ctx.fill();ctx.stroke();
    }
    regions.length=0;
    const visibleFaces = sides.map(face=>({face,normal:face.normal.clone().applyQuaternion(pose)}))
      .filter(f=>f.normal.z>0.005).sort((a,b)=>a.normal.z-b.normal.z);
    if (spinning) {
      // In orthographic projection, normal.z is proportional to projected area.
      const front=visibleFaces[visibleFaces.length-1];
      const current=visibleFaces.find(f=>f.face.key===focus);
      if (!current || front.normal.z > current.normal.z + 0.012) {
        const {key,items}=front.face;
        const next=((lastShown.get(key) ?? -1)+1)%items.length;
        select(key,next,true);
      }
    }
    visibleFaces.forEach(f=>drawFace(f.face,pts,f.normal));
    orbit?.draw(width, height, true);
    const active=regions.find(p=>p.selected);
    if(active && active.facing>0.08)marker(active,now);
    if(movement || spinning || (animateVideo && active))queue();
  }
  function hit(e) {
    const rect=canvas.getBoundingClientRect(), x=(e.clientX-rect.left)*dpr, y=(e.clientY-rect.top)*dpr;
    ctx.save();
    const tile=regions.find(r=>{ctx.setTransform(r.matrix);return ctx.isPointInPath(r.area,x,y);});
    ctx.restore();return tile;
  }
  function clearTip() {
    hover=null;tip.hidden=true;canvas.style.cursor="";queue();
  }
  canvas.addEventListener("pointerdown", e=>{
    if(drag || e.button!==0) return;
    clearTip(); movement=null; keyFocus=false;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,pose:pose.clone(),moved:false};
    canvas.setPointerCapture(e.pointerId);canvas.style.cursor="grabbing";
  });
  canvas.addEventListener("pointermove",e=>{
    if(drag) {
      if(drag.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved && Math.hypot(dx,dy)<5)return;
      drag.moved=true;
      const f=4.3/Math.min(width,height);
      pose.copy(axis(1,0,0,dy*f)).multiply(axis(0,1,0,dx*f)).multiply(drag.pose);
      queue();return;
    }
    if(e.pointerType==="touch" || movement)return;
    const tile=hit(e);
    if(!tile){if(hover)clearTip();return;}
    hover=tile;
    canvas.style.cursor="pointer";
    tip.textContent=faces[tile.key].items[tile.index].title;
    tip.hidden=false;
    const rect=canvas.getBoundingClientRect();
    const edge=tip.offsetWidth/2+4;
    tip.style.left=Math.max(edge,Math.min(width-edge,e.clientX-rect.left))+"px";
    tip.style.top=Math.max(38,e.clientY-rect.top)+"px";
    queue();
  });
  canvas.addEventListener("pointerleave",()=>{if(!drag)clearTip();});
  function release(e) {
    if(!drag || drag.id!==e.pointerId)return;
    const moved=drag.moved;
    drag=null;clearTip();
    if(e.type==="pointerup" && !moved) {
      const tile=hit(e);
      if(tile){select(tile.key,tile.index);return;}
    }
    const nearest=sides.reduce((a,b)=>b.normal.clone().applyQuaternion(pose).z>a.normal.clone().applyQuaternion(pose).z?b:a);
    select(nearest.key,nearest.key===focus?index:0);
  }
  for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,release);
  canvas.addEventListener("keydown",e=>{
    const actions={ArrowLeft:()=>step(-1,true),ArrowRight:()=>step(1,true),ArrowUp:()=>step(-1),ArrowDown:()=>step(1)};
    if(actions[e.key]){e.preventDefault();actions[e.key]();}
  });
  new ResizeObserver(()=>{
    width=canvas.clientWidth;height=canvas.clientHeight;dpr=Math.min(2.5,window.devicePixelRatio||1);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);queue();
  }).observe(canvas);
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    waitForIdle(1000);
    queue();
  }).observe(canvas);
  return {
    draw:queue,
    turn(key,i,automatic=false) {
      focus=key;index=i;lastShown.set(key,i);
      if(automatic) {queue();return;}
      clearTip();
      waitForIdle(1000);
      const to=sides.find(f=>f.key===key).pose;
      const angle=pose.angleTo(to);
      if(reduce.matches || angle<0.005) {pose.copy(to);movement=null;}
      else movement={from:pose.clone(),to,start:performance.now(),ms:240+angle*175};
      queue();
    }
  };
};
