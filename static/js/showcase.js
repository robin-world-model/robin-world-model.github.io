// The four faces use the same media and case indices as the full experiments below.
window.RobinShowcase = function ({ scenes, feedback, questions, videos, openDemo }) {
  const root = document.getElementById("rw-showcase");
  if (!root || !window.THREE || !window.RobinTetrahedron || !window.ResizeObserver ||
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
      items: [
        [1,"Street signs","normals","rgb"],
        [4,"Glass office","normals"],
        [0,"Stone memorial","field","rgb"],
        [2,"Bedroom","normals"],
        [5,"Rainy highway","normals"],
        [3,"Living room","depth","rgb"],
        [0,"Stone memorial · Reference","normals","ref"],
        [4,"Glass office · Sensor","depth","ref"],
        [1,"Street signs · Reference","depth","ref"]
      ].map(([index,title,mode,preview]) => ({
        index, title, mode, leftMode:preview==="ref" ? "ref" : "rgb",
        thumb:preview === "rgb" ? scenes[index].rgb : scenes[index].maps[mode].pred
      }))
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
        ["111","Through the neon streets"],["112_memory","A snowy village loop"],
        ["15","Across the dunes"],["50","A walk through the garden"],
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
  const model = window.RobinTetrahedron($("#rw-solid"), faces, choose, step, () => video);
  const dots = faces.sim.items.map((_,i)=>{
    const dot = document.createElement("button");
    dot.type = "button";
    dot.onclick = () => choose(face,i);
    $(".rw-dots").append(dot);
    return dot;
  });
  function step(delta, changeFace=false, automatic=false) {
    const count = changeFace ? order.length : faces[face].items.length;
    const next = ((changeFace ? order.indexOf(face) : tile) + delta + count) % count;
    if (changeFace) choose(order[next],0);
    else choose(face,next,automatic);
  }
  function choose(key,index,automatic=false) {
    model.turn(key,index,automatic);
    if (face===key && tile===index && content.childElementCount) return;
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
    clip.onended=()=>{
      if (manualPlayback) manuallyPaused=true;
      if (video===clip && inView && !manuallyPaused) step(1,false,true);
    };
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
    const i=item.index;
    content.innerHTML=
      '<img class="rw-after" draggable="false" alt="">' +
      '<img class="rw-before" draggable="false" alt="">' +
      '<div class="rw-cut"><span>'+ $icon("m8 8-4 4 4 4m8-8 4 4-4 4")+'</span></div>' +
      '<div class="rw-caption"><small></small><strong></strong><div class="rw-extra"></div></div>' +
      '<div class="rw-labels"><span></span><span></span></div>' +
      '<input class="rw-wipe" type="range" min="0" max="100" value="50" aria-label="Drag to compare images">';
    const before=$(".rw-before"),after=$(".rw-after"),wipe=$(".rw-wipe");
    const [left,right]=content.querySelectorAll(".rw-labels span");
    $(".rw-caption small").textContent=faces[face].title;
    $(".rw-caption strong").textContent=item.title;
    function slide() {
      content.style.setProperty("--cut",wipe.value+"%");
      wipe.setAttribute("aria-valuetext",left.textContent+" "+wipe.value+" percent");
    }
    const scene=scenes[i];
    const reference=item.leftMode==="ref";
    left.textContent=reference?"Reference":"Input";
    const group=$(".rw-extra");
    const controls = Object.keys(scene.maps).map(key=>{
      const button=document.createElement("button");
      button.type="button";
      button.textContent={depth:"Depth",normals:"Normals",field:"Field"}[key];
      button.onclick=()=>setMode(key);
      group.append(button);
      return [button,key];
    });
    function setMode(key) {
      mode=key;
      before.src=reference?scene.maps[key].ref:scene.rgb;
      before.alt=reference?"Reference "+scene.maps[key].name:scene.label;
      after.src=scene.maps[key].pred;
      after.alt=scene.maps[key].name;
      right.textContent=reference?"Robin-World":after.alt;
      controls.forEach(([b,t])=>b.setAttribute("aria-pressed",key===t));
    }
    setMode(scene.maps[mode] ? mode : "normals");
    wipe.oninput=slide;slide();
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
