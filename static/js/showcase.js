// The four faces use the same media and case indices as the full experiments below.
window.SpatialWorldShowcase = function ({ examples, feedback, questions, videos, openDemo }) {
  const root = document.getElementById("rw-showcase");
  if (!root || !examples || !window.THREE || !window.SpatialWorldTetrahedron || !window.ResizeObserver ||
      !window.Path2D || !document.getElementById("rw-solid")?.getContext("2d")) return;
  const $ = selector => root.querySelector(selector);
  const content = $(".rw-content");
  const frame = $(".rw-frame");
  const expand = $(".rw-expand");
  const more = $(".rw-more");
  const status = $(".rw-status");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const manualPlayback = reduced.matches || navigator.connection?.saveData === true;
  const tabs = [...root.querySelectorAll("[data-face]")];
  const $icon = path => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg>';
  const camAsset = (i,pass) => "static/img/feedback/hd/fb_r" + i + "_" + pass + ".webp";
  const faces = {
    cam: {
      title: "Camera Perception", section: "#pose-feedback", color: "#9f3e52", edge: "#fb6089",
      // Five feedback comparisons, then four distinct input viewpoints.
      items: [
        ...[4,1,2,3,0].map(index => ({
          index, title:feedback[index].title, thumb:camAsset(index,"iter2"), before:"iter1"
        })),
        ...[3,4,0,2].map(index => ({
          index, title:feedback[index].title.split(" · ")[0]+" · View change",
          thumb:camAsset(index,"input"), before:"input"
        }))
      ]
    },
    geo: {
      title: "3D Geometry", section: "#geometry", color: "#16745e", edge: "#23dfb4",
      items: examples
    },
    qa: {
      title: "Spatial Reasoning", section: "#reasoning", color: "#6546a7", edge: "#bb87ff",
      items: [
        ["cvbench",2,"Which is closer to the camera?",["Keyboard","Chair"],0],
        ["blink",3,"Is the cat on the chair?",["Yes","No"],1],
        ["cvbench",3,"Which is closer to the lamp?",["Nightstand","Chair"],0],
        ["blink",1,"Which box fits the cow better?",["A · Green","B · Red"],0],
        ["mmsi",0,"In view 2, where is the bed?",["Left","Behind","Right"],0],
        ["blink",0,"Which point is closer to the camera?",["A","B"],0],
        ["cvbench",0,"Where is the plant relative to the TV?",["Above","Below"],0],
        ["mmsi",3,"Which way does the camera turn?",["Right","Down","Left","Up"],0],
        ["blink",2,"Ignoring shadows, which point is darker?",["A","B","Same"],1]
      ].map(([set,index,title,choices,correct]) => {
        const item = questions[set].items[index];
        return {set,index,title,choices,correct,thumb:item.rgb,bench:questions[set].bench};
      })
    },
    sim: {
      title: "World Simulation", section: "#world", color: "#2055b1", edge: "#4da4ff",
      items: [
        ["50","A walk through the garden"],["112_memory","A snowy village loop"],
        ["15","Across the dunes"],["55","Through the parking garage"],
        ["2","Exploring Mars by rover"],["38","Looking up in the library"],
        ["5_memory","Returning to the gallery"],["29","Orbiting the temple plaza"],
        ["80","Aboard the spaceship"]
      ].map(([id,title])=>{
        const video=videos.find(v=>v.key===id);
        return {title,video,thumb:video.poster};
      })
    }
  };
  const order = Object.keys(faces);
  let face = "sim", tile = 0, video = null, mode = "normals";
  let inView = false, manuallyPaused = manualPlayback;
  const model = window.SpatialWorldTetrahedron($("#rw-solid"), faces, choose, step, () => video);
  const dots = faces.sim.items.map((_,i)=>{
    const dot = document.createElement("button");
    dot.type = "button";
    dot.onclick = () => choose(face,i);
    $(".rw-dots").append(dot);
    return dot;
  });
  function step(delta, changeFace=false) {
    const count = changeFace ? order.length : faces[face].items.length;
    const next = ((changeFace ? order.indexOf(face) : tile) + delta + count) % count;
    if (changeFace) choose(order[next],0);
    else choose(face,next);
  }
  function choose(key,index,automatic=false) {
    model.turn(key,index,automatic);
    if (face===key && tile===index && content.childElementCount) return;
    content.querySelectorAll(".rw-map-window canvas").forEach(c=>window.SpatialWorldGeometryRenderer?.unbind(c));
    if (video) {
      video.onplay=video.onpause=video.ontimeupdate=video.onended=video.onseeked=video.onerror=video.onloadedmetadata=null;
      video.pause();
      video.removeAttribute("src");
      video.load();
      video=null;
    }
    if (manualPlayback) manuallyPaused=true;
    face=key;tile=index;
    const current=faces[face], item=current.items[index];
    if (face==="geo") mode=item.mode;
    root.dataset.active=face;
    root.style.setProperty("--rw-color",current.color);
    tabs.forEach(b=>b.setAttribute("aria-pressed",b.dataset.face===face));
    dots.forEach((b,i)=>{
      b.setAttribute("aria-label",current.items[i].title);
      b.title=current.items[i].title;
      b.setAttribute("aria-pressed",i===index);
    });
    more.href=current.section;
    more.setAttribute("aria-label","Open the full "+current.title+" demo");
    status.setAttribute("aria-live",automatic?"off":"polite");
    status.textContent=current.title+" · "+item.title+" · "+(index+1)+" of "+current.items.length;
    if (face==="sim") simulation(item);
    else if (face==="qa") question(item);
    else if (face==="cam") cameraViews(item);
    else geometry(item);
  }
  function syncPlayback() {
    if (!video) return;
    if (!inView || document.hidden || manuallyPaused) { video.pause(); return; }
    if (!video.hasAttribute("src")) video.src=faces.sim.items[tile].video.video;
    video.play().catch(()=>{ /* The visible play control also works when autoplay is blocked. */ });
  }
  function simulation(item) {
    content.innerHTML =
      '<video muted playsinline preload="none"></video>' +
      '<div class="rw-caption"><small>World Simulation</small><strong></strong></div>' +
      '<button type="button" class="rw-toggle"></button>' +
      '<input type="range" class="rw-time" aria-label="Seek in camera rollout" min="0" max="1000" value="0">';
    const clip = $("video");
    video=clip;
    clip.poster=item.thumb;clip.muted=true;
    // The tetrahedron owns automatic selection. A clip ending cannot override
    // a held preview, a manual pause, or the face currently facing the viewer.
    clip.loop=!manualPlayback;
    clip.setAttribute("aria-label",item.video.title);
    $(".rw-caption strong").textContent=item.title;
    const toggle=$(".rw-toggle"), bar=$(".rw-time");
    bar.setAttribute("aria-valuetext","0 of "+Math.round(item.video.duration)+" seconds");
    function label() {
      toggle.innerHTML=$icon(clip.paused ? "M8 5v14l11-7z" : "M8 5v14M16 5v14");
      toggle.setAttribute("aria-label",clip.paused ? "Play rollout" : "Pause rollout");
      toggle.title=toggle.getAttribute("aria-label");
      model.draw();
    }
    toggle.onclick=clip.onclick=()=>{
      manuallyPaused=!clip.paused;
      if (clip.error) {
        clip.removeAttribute("src");
        $(".rw-caption small").textContent=faces.sim.title;
      }
      syncPlayback();
    };
    clip.onplay=clip.onpause=label;
    clip.ontimeupdate=()=>{
      if(!clip.duration) return;
      bar.value=1000*clip.currentTime/clip.duration;
      bar.style.setProperty("--progress",bar.value/10+"%");
      bar.setAttribute("aria-valuetext",Math.round(clip.currentTime)+" of "+Math.round(clip.duration)+" seconds");
    };
    clip.onseeked=model.draw;
    clip.onended=()=>{if(manualPlayback) manuallyPaused=true;};
    clip.onerror=()=>{
      if (video!==clip || !clip.hasAttribute("src")) return;
      $(".rw-caption small").textContent="Video unavailable · Tap play to retry";
      label();
    };
    bar.oninput=()=>{
      const seek=()=>{ if(clip.duration) clip.currentTime=clip.duration*bar.value/1000; };
      if (clip.readyState) seek();
      else {
        const position=bar.value/1000;
        clip.onloadedmetadata=()=>{clip.currentTime=clip.duration*position;};
        clip.preload="metadata";
        if (!clip.hasAttribute("src")) clip.src=item.video.video;
      }
    };
    label();syncPlayback();
  }
  // Camera views are not pixel-aligned. Keep both complete frames visible.
  function cameraViews(item) {
    const i = item.index, input = item.before==="input";
    content.innerHTML =
      '<div class="rw-camera"><header><strong></strong><p></p></header></div>';
    const panel=$(".rw-camera");
    panel.querySelector("strong").textContent=feedback[i].title;
    panel.querySelector("p").textContent=input ? "Input view and camera-controlled generation" : feedback[i].detail;
    const views=[[item.before, input ? "Input view" : "Open loop"],["iter2","After feedback"]];
    for (const [pass,label] of views) {
      const button=document.createElement("button");
      button.type="button";
      button.className="rw-camera-view";
      button.setAttribute("aria-pressed","false");
      button.innerHTML='<img draggable="false" alt=""><span></span>';
      button.querySelector("img").src=camAsset(i,pass);
      button.querySelector("span").textContent=label;
      button.querySelector("span").insertAdjacentHTML("beforeend",$icon("M5 12h14M12 5v14"));
      button.title="Enlarge "+label;
      button.onclick=()=>{
        const enlarged=panel.classList.toggle("single");
        button.setAttribute("aria-pressed",enlarged);
        button.title=enlarged?"Show both views":"Enlarge "+label;
        button.querySelector("path").setAttribute("d",enlarged?"M5 12h14":"M5 12h14M12 5v14");
      };
      panel.append(button);
    }
  }
  function geometry(item) {
    // The report has two slightly differently framed inputs. Use separate full
    // views for those pairs so the divider never implies false registration.
    const aligned=item.id!=="racer" && item.id!=="dining";
    const renderer=window.SpatialWorldGeometryRenderer;
    content.innerHTML=
      '<div class="rw-map-window">' +
      '<img class="rw-after" draggable="false" alt="">' +
      '<canvas class="rw-derived" hidden></canvas>' +
      '<img class="rw-before" draggable="false" alt="">' +
      (aligned ? '<div class="rw-cut"><span>'+ $icon("m8 8-4 4 4 4m8-8 4 4-4 4")+'</span></div>' +
        '<input class="rw-wipe" type="range" min="0" max="100" value="38" aria-label="Compare RGB and prediction">' : "") +
      '<canvas class="rw-relight" hidden></canvas>' +
      '<span class="rw-map-tip rw-light-tip" hidden><i></i>Drag to relight</span>' +
      '<span class="rw-map-tip geo-depth-key" hidden>Far <i></i> Near</span>' +
      '</div><div class="rw-map-footer"><strong></strong><div class="rw-extra"></div></div>';
    const before=$(".rw-before"),after=$(".rw-after"),wipe=$(".rw-wipe");
    const controls=$(".rw-extra");
    const divider=$(".rw-cut");
    const derived=$(".rw-derived"),canvas=$(".rw-relight"), tip=$(".rw-light-tip"), scale=$(".geo-depth-key");
    const labels={rgb:"RGB",depth:"Depth",normals:"Normals"};
    if (renderer) {
      labels.relight="Relight";
      canvas.title="Illustrative lighting from the normals, with RGB detail where aligned";
    }
    let prediction=item.mode;
    before.src=item.rgb;
    before.alt=item.title+" · Input RGB";
    $(".rw-map-footer strong").textContent=item.title;
    function displayMap(){
      const ready=derived.dataset.state==="ready" && derived.dataset.view===prediction;
      derived.hidden=!ready || mode==="rgb" || mode==="relight";
      after.hidden=ready || mode==="rgb" || mode==="relight";
      if(renderer) scale.style.setProperty("--geo-key",renderer.gradient(item,ready));
    }
    function update(position, relight=false) {
      mode=relight ? "relight" : position===100 ? "rgb" : prediction;
      controls.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.view===mode));
      canvas.hidden=tip.hidden=!relight;
      scale.hidden=!renderer || mode!=="depth" || position>0;
      displayMap();
      before.hidden=relight || position===0;
      $(".rw-map-window").style.setProperty("--cut",position+"%");
      if (!wipe) return;
      wipe.hidden=relight;
      divider.hidden=relight || position===0 || position===100;
      wipe.value=position;
      wipe.setAttribute("aria-valuetext",position+"% input, "+(100-position)+"% "+labels[prediction]);
      wipe.title="Drag to compare "+labels[prediction]+" with the input";
    }
    function show(key,initial=false) {
      if (key==="relight") {
        update(0,true);
        if (!canvas.dataset.state) renderer.bind(canvas,item,key,{
          interactive:true,
          onLight(x,y) {
            tip.style.setProperty("--lamp",(50+31*x)+"% "+(50-31*y)+"%");
          },
          onError() {
            if (!canvas.isConnected) return;
            controls.querySelector("[data-view=relight]").hidden=true;
            if (mode==="relight") show(item.mode,true);
          }
        });
        return;
      }
      if (key!=="rgb") {
        prediction=key;
        if (renderer && derived.dataset.view!==key) {
          derived.dataset.view=key;
          renderer.bind(derived,item,key==="depth"?"depth":"orientation",{
            onLight:displayMap,onError:displayMap
          });
        }
        after.src=item[key];
        after.alt=item.title+(key==="depth"?" · Inverse depth":" · Surface normals");
      }
      update(key==="rgb" ? 100 : initial && aligned ? 38 : 0);
    }
    for (const [key,label] of Object.entries(labels)) {
      const button=document.createElement("button");
      button.type="button";
      button.textContent=label;
      button.dataset.view=key;
      button.title={rgb:"Input image",depth:"Relative depth · brighter is closer",normals:"Surface normals · filtered display",
        relight:"Relit illustration · drag or use arrow keys to move the light"}[key];
      button.onclick=()=>show(key);
      controls.append(button);
    }
    if (wipe) {
      wipe.oninput=()=>update(Number(wipe.value));
      wipe.ondblclick=()=>update(38);
    }
    // Silhouettes and thin structures read most clearly in relative depth.
    if (!renderer) show(item.mode,true);
    else if (["racer","train","courtyard","cats"].includes(item.id)) show("depth");
    else {
      show(item.mode,true);
      show("relight");
    }
  }
  function question(item) {
    content.innerHTML=
      '<div class="rw-question"><img alt=""><div class="rw-quiz">' +
      '<small></small><strong></strong><div class="rw-choices"></div>' +
      '<p role="status">Choose an answer</p></div></div>';
    const photo=$(".rw-question img");
    photo.src=item.thumb;
    photo.alt=questions[item.set].items[item.index].title+" · "+item.bench;
    $(".rw-quiz small").textContent="Spatial Reasoning · "+item.bench;
    $(".rw-quiz strong").textContent=item.title;
    const answer=$(".rw-quiz p");
    const buttons=item.choices.map((name,i)=>{
      const b=document.createElement("button");
      b.type="button";
      b.textContent=name;b.setAttribute("aria-pressed","false");
      b.onclick=()=>{
        const right=i===item.correct;
        buttons.forEach((btn,n)=>{
          btn.setAttribute("aria-pressed",i===n);
          btn.classList.toggle("correct",n===item.correct);
          btn.classList.toggle("wrong",i===n && !right);
        });
        const source=item.set==="blink" ? "Reference answer" : "CoGT answer";
        answer.textContent=(right?"Correct · ":"")+source+" — "+item.choices[item.correct];
      };
      $(".rw-choices").append(b);
      return b;
    });
  }
  // Native fullscreen where supported, with the same live controls on mobile Safari.
  function fullState() {
    const active=document.fullscreenElement===frame || frame.classList.contains("rw-wide");
    expand.setAttribute("aria-label",active?"Exit full screen":"Expand demo");
    expand.title=expand.getAttribute("aria-label");
    expand.innerHTML=$icon(active?"M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5":"M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5");
  }
  function toggleWide() {
    const wide=frame.classList.toggle("rw-wide");
    document.body.classList.toggle("rw-no-scroll",wide);
    fullState();expand.focus({preventScroll:true});
  }
  expand.onclick=()=>{
    if (document.fullscreenElement===frame) document.exitFullscreen();
    else if (frame.classList.contains("rw-wide") || !document.fullscreenEnabled) toggleWide();
    else frame.requestFullscreen().catch(toggleWide);
  };
  document.addEventListener("fullscreenchange",fullState);
  document.addEventListener("keydown",e=>{
    if (e.key==="Escape" && frame.classList.contains("rw-wide")) toggleWide();
  });
  tabs.forEach(b=>b.onclick=()=>choose(b.dataset.face,0));
  $(".rw-prev").onclick=()=>step(-1);
  $(".rw-next").onclick=()=>step(1);
  more.onclick=()=>{
    video?.pause();
    openDemo({...faces[face].items[tile],face,mode,time:video?.currentTime || 0});
  };
  document.addEventListener("visibilitychange",syncPlayback);
  new IntersectionObserver(([e])=>{
    inView=e.isIntersecting && e.intersectionRatio>0.1;
    syncPlayback();
  },{threshold:[0,0.1,0.25]}).observe(frame);
  document.getElementById("showcase").hidden=false;
  choose("sim",0);
};
