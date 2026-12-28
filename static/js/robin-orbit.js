// All motion belongs to the tetrahedron clock. No second animation loop or hit surface.
window.RobinOrbit = function (ctx, invalidate) {
  const tau = Math.PI * 2;
  const tracks = [
    {tilt:.36, a:228, b:176, color:"#13999d", glow:"#52c8c5",
      size:46, speed:.76, yaw:-.43},
    {tilt:-.66, a:229, b:181, color:"#6183d6", glow:"#9bafef",
      size:46, speed:-.85, yaw:.27},
    {tilt:-.215, a:225, b:74, color:"#0a9caa", glow:"#43f6ed",
      size:50, speed:.92, yaw:-.87}
  ];
  let live;
  // The original mark is a static fallback in browsers without WebGL.
  const logo = new Image();
  logo.onload = invalidate;
  logo.src = "static/img/logo.png";
  let clock = 0;
  // Space the marks by their visible bearings, then solve for each ellipse's
  // parameter. Equal parameters bunch up on the shallow foreground orbit.
  function positionMarks(travel) {
    const phase = Math.PI + .055 - travel;
    const bearing = tracks[2].tilt + phase - .245*Math.sin(2*phase);
    tracks.forEach((track,i) => {
      const local = bearing + (2-i)*tau/3 - track.tilt;
      track.angle = Math.atan2(track.a*Math.sin(local), track.b*Math.cos(local));
    });
  }
  // Fixed sample positions along each stream avoid sparkle noise when paused.
  let state = 391;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  for (const track of tracks) {
    track.dust = Array.from({length: 128}, () => ({
      angle: tau * random(), offset: (random() - .5) * (random() * 34 + 7),
      radius: .44 + 1.56 * random() ** 3, glint: random(), phase: tau * random()
    }));
  }

  function spark(x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + .13*r, y - .12*r, x + .86*r, y);
    ctx.quadraticCurveTo(x + .13*r, y + .12*r, x, y + r);
    ctx.quadraticCurveTo(x - .13*r, y + .12*r, x - .86*r, y);
    ctx.quadraticCurveTo(x - .13*r, y - .12*r, x, y - r);
    ctx.fill();
  }
  function arc(track, from, to, offset, lineWidth, color, opacity) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.ellipse(0, 0, track.a + offset, track.b + offset, 0, from, to);
    ctx.stroke();
  }
  // Render the actual three-dimensional objects once per visible frame. A depth-only
  // proxy of the four projected faces hides the far orbit wherever the tiles cover it.
  function buildLayer() {
    const T = window.THREE;
    if (!T || !window.RobinEmblem) return null;
    const surface = document.createElement("canvas");
    const options = {alpha:true, antialias:true, powerPreference:"low-power"};
    const gl = surface.getContext("webgl2", options) || surface.getContext("webgl", options);
    if (!gl) return null;
    const renderer = new T.WebGLRenderer({...options, canvas:surface, context:gl});
    renderer.outputEncoding = T.sRGBEncoding;
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-260,260,250,-250,.1,1600);
    camera.position.z = 600;
    const mask = new T.BufferGeometry();
    const corners = new T.BufferAttribute(new Float32Array(12), 3);
    mask.setAttribute("position", corners);
    mask.setIndex([0,1,2, 0,2,3, 0,3,1, 1,2,3]);
    const occluder = new T.Mesh(mask, new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide}));
    occluder.renderOrder = -10;
    occluder.frustumCulled = false;
    scene.add(occluder);

    // Identical geometry, separate transforms and moving highlights for each bird.
    const original = window.RobinEmblem(T);
    // Keep the enamel bib luminous, even as it turns away from the key light.
    const surfaces = new Set(original.children.map(mesh => mesh.material));
    for (const material of surfaces) {
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <output_fragment>", `
          float bib = smoothstep(0.08,0.45,vColor.r-vColor.b);
          float navy = smoothstep(0.01,0.115,vColor.b-vColor.r);
          outgoingLight *= 1.0 - .26*navy;
          outgoingLight += vColor.rgb * (.51*bib);
          outgoingLight = pow(max(outgoingLight,vec3(0.)), vec3(1.15-.06*bib))*1.10;
          #include <output_fragment>
        `);
      };
    }
    const birds = tracks.map((track,i) => {
      const bird = i ? original.clone() : original;
      scene.add(bird);
      return bird;
    });
    function light(x,y,z,color,power) {
      const lamp = new T.DirectionalLight(color,power);
      lamp.position.set(x,y,z);
      scene.add(lamp);
      return lamp;
    }
    const key = light(-3,5,4,0xfff6ee,.73);
    light(4,1.8,3,0xd3ecff,.37);
    light(-2,3,-3,0x97faff,1.15);
    light(1,-2,-2,0xffdeca,.34);
    scene.add(new T.HemisphereLight(0xecf5ff,0xf8d2ca,.25));

    // A polished torus seen at a shallow angle. Its near arc crosses the tiles.
    const belt = tracks[2];
    const band = new T.Mesh(new T.TorusGeometry(belt.a, 2.45, 16, 192),
      new T.ShaderMaterial({
        uniforms:{phase:{value:0}},
        vertexShader:`
          varying vec3 n;
          varying float theta;
          varying float front;
          void main(){
            n = normalMatrix * normal;
            theta = uv.x * 6.2831853;
            vec4 p = modelViewMatrix * vec4(position, 1.);
            front = clamp((p.z + 600.) / 210., 0., 1.);
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader:`
          varying vec3 n;
          varying float theta;
          varying float front;
          uniform float phase;
          void main(){
            vec3 v = normalize(n);
            float shine = pow(max(0., dot(v,normalize(vec3(-.15,.35,.93)))), 9.);
            float flare = pow(max(0.,cos(2.*theta + phase)),28.);
            vec3 tint = mix(vec3(.048,.45,.61),vec3(.10,.80,.74),.5+.5*sin(theta+.2));
            vec3 c = tint*(.56+.52*max(v.z,0.)) + vec3(.57,.44,.35)*shine;
            c += flare*vec3(.45,.44,.36);
            gl_FragColor = vec4(c, .55+.40*front);
          }`,
        transparent:true
      }));
    band.rotation.set(Math.PI-Math.acos(belt.b/belt.a),0,-belt.tilt,"ZXY");
    scene.add(band);

    const beadGeometry = new T.SphereGeometry(1,14,10);
    const beadMats = [0x39d2c4,0xff8640].map(color=>
      new T.MeshStandardMaterial({color,metalness:.25,roughness:.23}));
    const beads = Array.from({length:6},(_,i)=>{
      const bead = new T.Mesh(beadGeometry,beadMats[i===1 ? 1 : 0]);
      bead.scale.setScalar(1+3.9*(1-i/6)**2);
      scene.add(bead);return bead;
    });
    function place(object, track, theta) {
      const x = track.a*Math.cos(theta), y = track.b*Math.sin(theta);
      const c = Math.cos(track.tilt), s = Math.sin(track.tilt);
      object.position.set(c*x-s*y,-s*x-c*y,Math.sqrt(track.a**2-track.b**2)*Math.sin(theta));
    }

    const render = (width,height,scale,points,travel) => {
      const dpi = Math.min(2.25, ctx.canvas.width/width);
      const w = Math.round(width*dpi), h = Math.round(height*dpi);
      if (surface.width!==w || surface.height!==h) renderer.setSize(w,h,false);
      Object.assign(camera,{left:-width*.5/scale, right:width*.5/scale,
        top:height*.482/scale, bottom:-height*.518/scale});
      camera.updateProjectionMatrix();
      points.forEach((p,i)=>corners.setXYZ(i,(p.x-width/2)/scale,(height*.482-p.y)/scale,0));
      corners.needsUpdate = true;
      const t = clock*.001;
      key.position.x = -3.4+2.7*Math.sin(t*.85);
      for (const [i,bird] of birds.entries()) {
        const track = tracks[i], angle = track.angle;
        place(bird,track,angle);
        if (i===2) bird.position.z += 31;
        const turn = t*track.speed + track.yaw;
        const yaw = turn - .31*Math.sin(2*turn);
        bird.rotation.set(-.11+.17*Math.sin(t*1.5+i),yaw,.17*Math.cos(angle+.7),"YXZ");
        const size = track.size*(.92+.09*Math.sin(angle))/256;
        bird.scale.set(size,size,size*1.19);
      }
      beads.forEach((item,j)=>place(item,belt,belt.angle+.154+.05*j));
      band.material.uniforms.phase.value = travel*2;
      renderer.render(scene,camera);
      ctx.drawImage(surface,0,0,width,height);
    };
    surface.addEventListener("webglcontextlost", () => { live = null; invalidate(); });
    surface.addEventListener("webglcontextrestored", () => { live = render; invalidate(); });
    return render;
  }

  function draw(width, height, front, points) {
    if (live === undefined) {
      try { live = buildLayer(); }
      catch (e) { live = null; console.warn("3D orbit unavailable",e); }
    }
    const travel = tau * (clock % 19100) / 19100;
    if (!front) positionMarks(travel);
    ctx.save();
    ctx.translate(width/2, height*.482);
    const scale = Math.min(width / 521, height / 500);
    ctx.scale(scale, scale);
    if (!front) {
      const halo = ctx.createRadialGradient(0, 0, 69, 0, 0, 238);
      halo.addColorStop(0, "#e0effc");
      halo.addColorStop(.55, "#e5f6f999");
      halo.addColorStop(1, "#eff6ff00");
      ctx.fillStyle = halo;
      ctx.fillRect(-240, -240, 480, 480);
    }
    for (const [i, track] of tracks.entries()) {
      ctx.save();
      ctx.rotate(track.tilt);
      const from = front ? 0 : Math.PI;
      const strength = (front ? 1 : .64) * [.7,.53,1][i];
      if (i === 2 && front) {
        arc(track,0,Math.PI,0,18,track.glow,.09);
        arc(track,0,Math.PI,-7,.96,"#d4ffff",.70);
      }
      arc(track, from, from + Math.PI, 0, 12, track.glow, .076 * strength);
      arc(track, from, from + Math.PI, 0, 4, track.glow, .17 * strength);
      arc(track, from, from + Math.PI, 0, 1.4, track.color, .65 * strength);
      arc(track, from, from + Math.PI, 5.5, .74, track.color, .35 * strength);
      arc(track, from, from + Math.PI, -5, .61, track.glow, .55 * strength);
      for (const p of track.dust) {
        const a = p.angle - travel, z = Math.sin(a);
        if ((z >= 0) !== front) continue;
        const x = (track.a+p.offset)*Math.cos(a), y = (track.b+p.offset)*z;
        const pulse = .5 + .5*Math.sin(clock*.0021 + p.phase);
        ctx.globalAlpha = (.61 + .39*pulse)*strength;
        ctx.fillStyle = p.glint < .16 ? "#ff8447" : p.glint > .66 ? track.glow : track.color;
        if (p.glint > .962) spark(x, y, 3.2 + 3.9*pulse);
        else {
          ctx.beginPath();
          ctx.arc(x, y, p.radius*(.85 + .25*pulse), 0, tau);
          ctx.fill();
        }
      }
      const {angle, size} = track;
      if (i !== 2 || !live) {
        // A short string of pearls echoes the two satellites on the logo.
        for (let j=1;j<=6;j++) {
          const t = angle + size / 414 + .05*j;
          if ((Math.sin(t) >= 0) !== front) continue;
          const r = (7-j)*.51;
          const x = track.a*Math.cos(t), y = track.b*Math.sin(t);
          ctx.globalAlpha = (1-j*.08)*strength;
          ctx.fillStyle = j === 2 ? "#ff995b" : track.color;
          ctx.beginPath();ctx.arc(x, y, r, 0, tau);ctx.fill();
          ctx.fillStyle = "#fffc";
          ctx.beginPath();ctx.arc(x-r*.27, y-r*.32, r*.38, 0, tau);ctx.fill();
        }
        if (!live && logo.naturalWidth && (Math.sin(angle)>=0)===front) {
          ctx.translate(track.a*Math.cos(angle), track.b*Math.sin(angle));
          ctx.rotate(-track.tilt);
          ctx.globalAlpha = 1;
          ctx.drawImage(logo, -size/2, -size*.415, size, size*.83);
        }
      }
      ctx.restore();
    }
    ctx.restore();
    if (front && live) live(width,height,scale,points,travel);
  }
  return {
    advance(ms) { clock += ms; },
    draw
  };
};
