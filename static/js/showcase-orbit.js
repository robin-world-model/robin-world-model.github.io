// All motion belongs to the tetrahedron clock. No second animation loop or hit surface.
window.SpatialWorldOrbit = function (ctx) {
  const tau = Math.PI * 2;
  const tracks = [
    {tilt:.36, a:228, b:176, color:"#13999d", glow:"#52c8c5"},
    {tilt:-.66, a:229, b:181, color:"#6183d6", glow:"#9bafef"},
    {tilt:-.215, a:225, b:74, color:"#0a9caa", glow:"#43f6ed"}
  ];
  let clock = 0;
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
  function draw(width, height, front) {
    const travel = tau * (clock % 19100) / 19100;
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
      ctx.restore();
    }
    ctx.restore();
  }
  return {
    advance(ms) { clock += ms; },
    draw
  };
};
