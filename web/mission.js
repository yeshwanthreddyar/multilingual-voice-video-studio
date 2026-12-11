(() => {
  'use strict';
  const canvas=document.querySelector('#chamber'), ctx=canvas.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const links=[...document.querySelectorAll('.level-nav a')];
  const floors=links.map(a=>document.getElementById(a.hash.slice(1)));
  const labels=['Arrival','Compose','Screening'];
  const next=document.querySelector('.tower-next'), level=document.querySelector('#floorNo');
  const alt=document.querySelector('#heightReadout'), meter=document.querySelector('#scrollReadout');
  const inline=document.querySelector('#composeStatus'), status=document.querySelector('#status');
  let w=0,h=0,viewY=0,viewX=0,yaw=0,px=0,py=0,raf=0,navIndex=-1,flight=null,where=[0,1,2],duration=910;
  const faces=[], R=12, N=36;
  const point=(angle,r,y)=>[Math.sin(angle)*r,y,Math.cos(angle)*r];
  function quad(a,b,r,y,v,fill,stroke){
    faces.push({p:[point(a,r,y),point(b,r,y),point(b,r,v),point(a,r,v)],fill,stroke});
  }
  function ledge(a,b,r,q,y,fill,stroke){
    faces.push({p:[point(a,r,y),point(b,r,y),point(b,q,y),point(a,q,y)],fill,stroke});
  }
  for(let floor=-1;floor<5;floor++){
    const top=floor*8-3.4,bottom=top+8;
    for(let j=0;j<N;j++){
      const a=(j/N)*Math.PI*2,b=(j+1)/N*Math.PI*2;
      quad(a,b,R,top,bottom,['#1e1e1b','#272723','#252522','#161615'][j%4],'#3d3d35');
      quad(a+.025,b-.025,R-.08,top+.49,bottom-.67,j%4===0?'#272722':'#171715','#47473c');
      quad(a+.04,b-.04,R-.11,top+.78,top+3.2,'#0e0e0d','#57574a');
      for(let stripe=0;stripe<4;stripe++){
        const y=top+.91+stripe*.49;
        quad(a+.049,b-.049,R-.125,y,y+.028,j%6===0&&stripe<2?'#919333':'#323229');
      }
      quad(a+.035,a+.061,R-.14,top+.55,bottom-.71,j%4===1?'#dfe33c':'#58594b');
      quad(a+.02,b-.02,R-.12,bottom-.47,bottom-.33,j%3===1?'#939528':'#444436');
      ledge(a,b,R,9.8,bottom-.27,j%2===0?'#45453a':'#35352e','#79786c');
      ledge(a,b,9.8,9.4,bottom-.24,j%4===0?'#c4c545':'#666654','#888871');
      quad(a,b,9.45,bottom-.24,bottom+.15,'#171715','#4d4d44');
      ledge(a,b,9.45,8.85,bottom+.16,'#2c2c27');
    }
  }
  function setSize(){
    const rect=canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,1.5);
    w=rect.width;h=rect.height;where=floors.map(el=>el.getBoundingClientRect().top+scrollY);
    if(ctx){canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);}
    wake();
  }
  function depth(y){
    for(let i=1;i<where.length;i++){
      if(y<=where[i])return i-1+Math.max(0,(y-where[i-1])/Math.max(1,where[i]-where[i-1]));
    }
    return 2+Math.min(.25,(y-where[2])/Math.max(1,h)*.25);
  }
  function draw(cameraY,cameraX,cameraAngle,fl){
    if(!ctx||!w||!h)return;
    const c=Math.cos(cameraAngle),s=Math.sin(cameraAngle),pitch=.11+Math.sin(fl*Math.PI)*.21+py*.045;
    const cp=Math.cos(pitch),sp=Math.sin(pitch), f=Math.min(Math.max(w*.8,h*.69),w*1.16);
    const near=.35;
    function camera(p){
      const x=p[0]-cameraX, y=p[1]-cameraY, z=p[2]+2.2;
      const z1=z*c+x*s;
      return [x*c-z*s,y*cp-z1*sp,z1*cp+y*sp];
    }
    function clip(points){
      const out=[];
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length];
        if(a[2]>=near)out.push(a);
        if((a[2]>=near)!==(b[2]>=near)){
          const t=(near-a[2])/(b[2]-a[2]);
          out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near]);
        }
      }
      return out;
    }
    ctx.fillStyle='#080808';ctx.fillRect(0,0,w,h);
    const polys=[];
    for(const face of faces){
      if(Math.abs(face.p[0][1]-cameraY)>14)continue;
      const verts=clip(face.p.map(camera));
      if(verts.length>=3)polys.push({face,verts,z:verts.reduce((sum,p)=>sum+p[2],0)/verts.length});
    }
    polys.sort((a,b)=>b.z-a.z);
    for(const poly of polys){
      ctx.beginPath();
      poly.verts.forEach(([x,y,z],i)=>{
        const u=w*.5+x*f/z,v=h*.48+y*f/z;
        if(i===0)ctx.moveTo(u,v);else ctx.lineTo(u,v);
      });
      ctx.closePath();ctx.fillStyle=poly.face.fill;ctx.fill();
      if(poly.face.stroke){ctx.strokeStyle=poly.face.stroke;ctx.lineWidth=.7;ctx.stroke();}
    }
    // Soft vignetting is lighting, not an interface gradient.
    const shade=ctx.createRadialGradient(w*.53,h*.48,h*.1,w*.5,h*.51,Math.hypot(w,h)*.6);
    shade.addColorStop(0,'#08080808');shade.addColorStop(.52,'#08080851');shade.addColorStop(1,'#080808ee');
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    canvas.dataset.floor=String(fl.toFixed(2));
  }
  function nav(y){
    let i=0;
    where.forEach((v,k)=>{if(y+h*.28>=v)i=k;});
    const max=document.documentElement.scrollHeight-innerHeight;
    if(max>0&&y>=max-4)i=2;
    if(i!==navIndex){
      navIndex=i;
      links.forEach((l,k)=>{if(k===i)l.setAttribute('aria-current','location');else l.removeAttribute('aria-current');});
      level.textContent='0'+(i+1)+' / 03 · '+labels[i];
      const n=i===2?0:i+1;
      next.href='#'+floors[n].id;
      next.firstElementChild.textContent=(i===2?'Return':'Next')+' // '+labels[n];
      next.lastElementChild.textContent=i===2?'↑':'↓';
    }
    const percent=max>0?Math.round(100*y/max):0;
    meter.textContent=String(Math.max(0,Math.min(percent,100))).padStart(3,'0')+'%';
    alt.textContent='DEPTH / '+(depth(y)*8).toFixed(1)+' M';
  }
  function tick(ms){
    raf=0;
    if(document.hidden)return;
    if(flight){
      const t=Math.min(1,(ms-flight.time)/duration), ease=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
      window.scrollTo(0,flight.from+(flight.to-flight.from)*ease);
      if(t>=1){const target=flight.target;flight=null;target.focus({preventScroll:true});}
    }
    const pos=depth(scrollY), d=pos*8, wantX=px*.9, wantYaw=pos*.47+px*.11;
    const k=reduced.matches?1:.14;
    viewY+=(d-viewY)*k;viewX+=(wantX-viewX)*k;yaw+=(wantYaw-yaw)*k;
    draw(viewY,viewX,yaw,pos);
    nav(scrollY);
    if(flight||Math.abs(d-viewY)>.008||Math.abs(wantX-viewX)>.005||Math.abs(wantYaw-yaw)>.004)wake();
  }
  function wake(){if(!raf&&!document.hidden)raf=requestAnimationFrame(tick);}
  addEventListener('scroll',wake,{passive:true});
  addEventListener('resize',setSize);
  new ResizeObserver(setSize).observe(document.querySelector('main'));
  document.addEventListener('visibilitychange',wake);
  reduced.addEventListener('change',()=>{px=0;py=0;wake();});
  addEventListener('pointermove',e=>{
    if(reduced.matches||e.pointerType!=='mouse')return;
    px=e.clientX/Math.max(1,w)*2-1;py=e.clientY/Math.max(1,h)*2-1;wake();
  },{passive:true});
  addEventListener('wheel',()=>{flight=null;},{passive:true});
  addEventListener('touchstart',()=>{flight=null;},{passive:true});
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]');
    if(!a||a.classList.contains('skip')||e.defaultPrevented||e.altKey||e.ctrlKey||e.shiftKey||e.metaKey)return;
    const i=links.findIndex(l=>l.hash===a.hash);
    if(i<0)return;
    const target=floors[i];
    e.preventDefault();
    if(location.hash!==a.hash)history.pushState(null,'',a.hash);
    if(reduced.matches){target.scrollIntoView();target.focus({preventScroll:true});return;}
    flight={time:performance.now(),from:scrollY,to:target.getBoundingClientRect().top+scrollY,target};
    wake();
  });
  if(inline&&status)new MutationObserver(()=>{
    inline.textContent=status.textContent;inline.dataset.error=status.dataset.error;
    inline.hidden=status.textContent==='Ready to render.';
  }).observe(status,{attributes:true,childList:true,subtree:true});
  setSize();
})();