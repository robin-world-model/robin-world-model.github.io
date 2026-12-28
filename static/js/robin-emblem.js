// Reference coordinates are in the 256 by 213 Robin-World mark. Z is toward the viewer.
// Each station joins two silhouette landmarks, with a radius in depth.
window.RobinEmblem=function(T) {
 const root=new T.Group(), V=T.Vector3, C=T.Color;
 const pi=Math.PI, vec=(x,y,z=0)=>new V(x-128,106-y,z);
 const mix=(a,b,k)=>a+(b-a)*k;
 const clamp=t=>Math.min(1,Math.max(0,t));
 const smooth=(a,b,v)=>{const f=clamp((v-a)/(b-a));return f*f*(3-2*f)};
 const mats={};
 function material(key,roughness=.30,metalness=.18){
   return mats[key]||(mats[key]=new T.MeshStandardMaterial({name:key,vertexColors:true,roughness,metalness,side:T.DoubleSide}));
 }
 function add(name,geom,m){
   let node=new T.Mesh(geom,m);node.name=name;
   root.add(node);return node;
 }
 function spline(values,t){
   const k=clamp(t)*(values.length-1),i=Math.min(values.length-2,Math.floor(k)),f=k-i;
   const a=values[Math.max(0,i-1)],b=values[i],c=values[i+1],d=values[Math.min(values.length-1,i+2)];
   return b.map((x,j)=>x+.5*f*(c[j]-a[j]+f*(2*a[j]-5*x+4*c[j]-d[j]+f*(3*(x-c[j])+d[j]-a[j]))));
 }
 function surface(name,points,tris,colors,mat){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(points,3));
   g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   g.setIndex(tris);g.computeVertexNormals();
   return add(name,g,mat);
 }
 // The two patches meet at a shared profile line. Duplicate the seam to
 // keep the colors separate and round the edge on both sides of the inlay.
 function loft(name,stations,split,tint,n,m,depthOffset=0) {
    const pos=[],indices=[],colors=[];
    const stride=2*m+2;
    function ring(t) {
      const [ax,ay,bx,by,r]=spline(stations,t);
      const x=p=>mix(ax,bx,p),y=p=>mix(ay,by,p);
      let lo=0,hi=1;
      for(let i=0;i<18;i++){
         const f=(lo+hi)/2;
         if(split(x(f),y(f))<0)lo=f;else hi=f;
      }
      const seam=Math.acos(1-2*(lo+hi)/2);
      const pts=[];
      for(let i=0;i<=2*m+1;i++){
         const lower=i>m;
         const u=lower?(i-m-1)/m:i/m;
         const theta=lower?mix(seam,pi,u):u*seam;
         const p=(1-Math.cos(theta))*.5;
         const edge=Math.min(1,Math.abs(seam-theta)*9);
         const fold=(1-edge)**2*smooth(.01,.25,pi-seam)*smooth(.01,.24,seam);
         const z=Math.max(.001,r)*Math.sin(theta)*(1-.039*fold);
         const color=tint(x(p),y(p),z,t,p,lower).multiplyScalar(1-.14*fold);
         pts.push({x:x(p),y:y(p),z,color});
      }
      return pts;
    }
    for(let j=0;j<=n;j++){
       const row=ring(j/n);
       for(const sign of [1,-1])for(const pt of row){
         pos.push(...vec(pt.x,pt.y,depthOffset+pt.z*sign).toArray());colors.push(...pt.color.toArray());
       }
       if(j===0)continue;
       for(let s=0;s<2;s++)for(let i=0;i<stride-1;i++){
          if(i===m)continue;
          const a=((j-1)*2+s)*stride+i,b=a+2*stride;
          if(!s)indices.push(a,a+1,b, a+1,b+1,b);
          else indices.push(a,b,a+1, a+1,b,b+1);
       }
    }
    const mesh=surface(name,pos,indices,colors,material(name,.385,.093));
    const norms=mesh.geometry.attributes.normal;
    function seamSmooth(a,b){
       const v=new V().fromBufferAttribute(norms,a).add(new V().fromBufferAttribute(norms,b)).normalize();
       norms.setXYZ(a,v.x,v.y,v.z);norms.setXYZ(b,v.x,v.y,v.z);
    }
    for(let j=0;j<=n;j++){
       const a=j*stride*2;seamSmooth(a,a+stride);seamSmooth(a+stride-1,a+2*stride-1);
    }
    return mesh;
 }
 // Rounded navy stem, back, crown and vermilion breast.
 const body=loft('Robin',[
   [45,207,73,207,.01],[39,205.7,79,205.7,7],[35,201,83,201,13],[34,195,84,195,16],
   [34,178,84,178,16.8],[34,156,84,156,17.6],[34,138,81,134,19],[34,116,76,118,21],
   [34,95,88,118.2,27],[34.4,78,106,119,35],[41,59.7,127,118.7,42],[58,42.5,150,113.5,48],
   [81,24.5,169.8,102.2,51],[105,10,182,86,51],[127,3.4,187.9,66,46],
   [149,4.9,188,55.3,36],[169.2,15.5,190.6,49.5,24],[182.8,31.7,190.3,45.6,11],
   [187,36.2,189.4,43.8,5],[189,41,189.1,41.1,.01]],
   (x,y)=>y>=120?-1:Math.min(x-76,y-(118-74.5*(1-Math.pow(1-clamp((x-76)/113),1.64)))),
   (x,y,z,t,p,chest)=>{
      if(chest&&t>7/19&&x>76.01){
        return new C(0xff6825).lerp(new C(0xe11805),smooth(.61,.995,p)*.81).multiplyScalar(1-.12*smooth(94,120,y));
      }
      let c=new C(0x0c1c41).lerp(new C(0x1a3169),smooth(90,0,y)*.59);
      const line=117+40*Math.pow(1-clamp((x-34)/42),1.42);
      c.lerp(new C(0x0f1b47).multiplyScalar(.48+.49*smooth(line,line+28,y)),smooth(line-1.8,line+1.8,y)*(1-smooth(80,94,x)));
      return c;
   },57,17);
 const beak=loft('Bill',[
  [176,33.7,178,49,.1],[182.8,33.1,185,50.8,10.2],[189.1,35.1,190.4,48.6,8.8],
  [196.4,37.8,196.1,45.75,6.2],[203.2,40.8,203.2,44,3],[208.6,43.2,208.6,43.3,.01]],
  (x,y)=>y-43,(x,y,z,t,p,b)=>new C(b?0x0c1935:0x263e71),10,5);
 const wing=loft('Pinion',[
  [76,117.8,76,117.9,.01],[82,116.5,81.4,134.6,8],
  [98,115,90.5,155,15.5],[119,117.5,104.9,178,20.5],
  [137,123.5,123,195.9,22.7],[152.4,134.7,148.7,205.7,22.2],
  [168.8,154.1,174,208.1,18.8],[188.3,179.6,195,208.3,13],
  [203,195.4,208,206.9,6.85],[214.8,204.65,214.8,204.74,.01]],
  (x,y)=>y-(118+88*(1-Math.pow(1-clamp((x-76)/135),1.67))),
  (x,y,z,t,p,teal)=>teal?new C(0x358b87).lerp(new C(0x144969),t*.74):
      new C(0x6352a2).lerp(new C(0x293866),smooth(.24,1,t)*.80),29,13,1.55);
 // Embossed eyes touch the actual curved shell on both sides.
 body.updateMatrixWorld(true);
 const ray=new T.Raycaster(vec(167.5,35.8,120),new V(0,0,-1));
 const zEye=ray.intersectObject(body)[0].point.z;
 function pearl(name,x,y,z,r,col,mat){
    const geo=new T.SphereGeometry(r,16,12),color=new C(col),colors=[];
    for(let i=0;i<geo.attributes.position.count;i++)colors.push(...color.toArray());
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const obj=add(name,geo,mat);obj.position.copy(vec(x,y,z));return obj;
 }
 for(let s of [-1,1]){
   pearl('Eye',167.5,35.8,s*zEye,7.3,0x03091c,material('Onyx',.35,.12));
   pearl('Glint',169.2,34.5,s*(zEye+6.97),2.44,0xffffff,material('Light',.18,.04));
 }
 // A continuous tilted orbit behind the crown and in front of the wing.
 const path=new T.CatmullRomCurve3([
   [9.8,73,-19],[14,58,-24],[30,42,-27],[54.3,28.3,-36],[98,17,-50],
   [132,29,-69],[148,68,-68],[181,90.7,-48],[216,109.5,-31],[239,132.8,-12],
   [244.4,152.5,5],[237,164.5,20],[215.8,175.4,37],[183,180.7,52],[145.2,181,50],
   [118,175.7,33],[101,164.8,14],[85.8,154.4,-10],[64,131,-27],[34,108,-34],[15,89,-27]
 ].map(p=>vec(...p)),true,'catmullrom',.48);
 const pos=[],C0=[],tri=[];
 const steps=112,sides=10;
 const frames=path.computeFrenetFrames(steps,true);
 for(let j=0;j<steps;j++){
   const t=j/steps,p=path.getPointAt(t),x=p.x+128;
   const r=2.6+3.9*Math.pow(clamp(Math.abs(x-125)/118),1.5);
   for(let i=0;i<sides;i++){
     const angle=i*2*pi/sides;
     const point=p.clone().addScaledVector(frames.normals[j],r*Math.cos(angle)).addScaledVector(frames.binormals[j],r*Math.sin(angle));
     pos.push(...point.toArray());C0.push(...new C(0x349d97).toArray());
     const a=j*sides+i,b=j*sides+(i+1)%sides;
     const c=(a+sides)%(steps*sides),d=(b+sides)%(steps*sides);
     tri.push(a,b,c,b,d,c);
   }
 }
 const alloy=material('Celadon',.31,.31);
 {
   surface('Orbit',pos,tri,C0,alloy);
   pearl('Satellite A',30,42,-27,8.75,0x47aaa4,alloy);
   pearl('Satellite B',54.3,28.3,-36,11.3,0x47aaa4,alloy);
 }
 return root;
};
