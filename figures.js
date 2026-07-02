/* Data figures for the write-up, rendered as SVG. */
const C = { harness:"#2f6f7d", retrieval:"#8a6d3b", imaging:"#8a3f57",
           accent:"#c0561a", ink:"#1a1a1a", muted:"#5c5c5c", rule:"#d8d8d2",
           good:"#2e6e4e", bad:"#9c2f2a", faint:"#8a8a8a", band:"#efe9df" };
const svgNS = "http://www.w3.org/2000/svg";
function el(tag, attrs, txt){ const e=document.createElementNS(svgNS,tag);
  for(const k in attrs) e.setAttribute(k,attrs[k]); if(txt!=null) e.textContent=txt; return e; }
function pct(v){ return Math.round(v*100)+"%"; }

/* ---------- Figure 1: harness capability stepper ---------- */
function harnessStepper(mount){
  const steps=[
    {label:"Bare model", sub:"no tools", v:0.640, hi:false},
    {label:"+ web search", sub:"vanilla + web", v:0.598, hi:false},
    {label:"+ domain tools", sub:"the faithful agent", v:0.794, hi:true},
    {label:"Model-driven loop", sub:"hand the loop to the model", v:0.723, hi:false},
  ];
  const W=760,H=300, L=190, R=70, T=24, rowH=(H-T-40)/steps.length, xmax=0.9;
  const s=el("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":"Harness capability stepper"});
  const x=v=> L + (v/xmax)*(W-L-R);
  // gridlines
  for(let g=0; g<=0.9; g+=0.2){ s.appendChild(el("line",{x1:x(g),y1:T,x2:x(g),y2:H-40,stroke:C.rule,"stroke-width":1}));
    s.appendChild(el("text",{x:x(g),y:H-22,"text-anchor":"middle","font-size":12,fill:C.faint},pct(g))); }
  s.appendChild(el("text",{x:(L+W-R)/2,y:H-6,"text-anchor":"middle","font-size":12.5,fill:C.muted},"completeness (share of clinical criteria met)"));
  steps.forEach((d,i)=>{
    const y=T+i*rowH+8, h=rowH-16;
    s.appendChild(el("rect",{x:L,y,width:x(d.v)-L,height:h,rx:3,
      fill:d.hi?C.harness:"#a9c0c6", opacity:d.hi?1:0.85}));
    s.appendChild(el("text",{x:L-12,y:y+h*0.5-2,"text-anchor":"end","font-size":14.5,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},d.label));
    s.appendChild(el("text",{x:L-12,y:y+h*0.5+15,"text-anchor":"end","font-size":11.5,fill:C.faint,"dominant-baseline":"middle"},d.sub));
    s.appendChild(el("text",{x:x(d.v)+8,y:y+h*0.5,"font-size":13.5,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},pct(d.v)));
  });
  mount.appendChild(s);
}

/* ---------- Figure 2: retrieval "it all ties" — grouped dot plot ----------
   One row per variant (no label collisions); the shaded band is the min..max tie range. */
function retrievalBand(mount){
  const groups=[
    {study:"Retrieval engine", pts:[
      {l:"Vector (cosine)",v:0.800},
      {l:"Vector + Cohere rerank",v:0.778},
      {l:"Hosted file-search (Responses API)",v:0.782},
      {l:"Hosted file-search (chat API)",v:0.798}]},
    {study:"Retrieval paradigm", pts:[
      {l:"Vector RAG",v:0.788},
      {l:"Filesystem grep / BM25",v:0.779}]},
    {study:"Grounding window", pts:[
      {l:"Truncated snippet",v:0.816},
      {l:"Full chunk",v:0.806},
      {l:"Parent section",v:0.818}]},
  ];
  const W=760,L=252,R=58,T=14,headH=27,rowH=24,axisH=44, xmin=0.70,xmax=0.86;
  let nPts=0; groups.forEach(g=>nPts+=g.pts.length);
  const H=T+groups.length*headH+nPts*rowH+axisH;
  const s=el("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":"Completeness by retrieval choice"});
  const x=v=> L + ((v-xmin)/(xmax-xmin))*(W-L-R);
  const plotBot=H-axisH;
  // tie band (min..max of all variants) behind the dots
  const all=groups.flatMap(g=>g.pts.map(p=>p.v)); const lo=Math.min(...all),hi=Math.max(...all);
  s.appendChild(el("rect",{x:x(lo),y:T,width:x(hi)-x(lo),height:plotBot-T,fill:C.band}));
  // vertical gridlines + axis
  for(let g=0.70; g<=0.8601; g+=0.04){ s.appendChild(el("line",{x1:x(g),y1:T,x2:x(g),y2:plotBot,stroke:C.rule,"stroke-width":1}));
    s.appendChild(el("text",{x:x(g),y:plotBot+16,"text-anchor":"middle","font-size":12,fill:C.faint},pct(g))); }
  s.appendChild(el("text",{x:(L+W-R)/2,y:plotBot+35,"text-anchor":"middle","font-size":12.5,fill:C.muted},"completeness (share of clinical criteria met)"));
  // grouped rows: one variant per line
  let y=T;
  groups.forEach(g=>{
    y+=4;
    s.appendChild(el("text",{x:8,y:y+13,"font-size":12,"font-weight":700,fill:C.retrieval,"font-family":"Georgia,serif"},g.study));
    y+=headH-4;
    g.pts.forEach(p=>{
      const cy=y+rowH*0.5;
      s.appendChild(el("text",{x:24,y:cy,"font-size":12,fill:C.ink,"dominant-baseline":"middle"},p.l));
      const c=el("circle",{cx:x(p.v),cy,r:5.5,fill:C.retrieval,stroke:"#fff","stroke-width":1.5});
      c.appendChild(el("title",{},`${p.l}: ${pct(p.v)}`));
      s.appendChild(c);
      s.appendChild(el("text",{x:x(p.v)+9,y:cy,"font-size":11.5,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},pct(p.v)));
      y+=rowH;
    });
  });
  mount.appendChild(s);
}

/* ---------- Figure 3: imaging effect + safety ---------- */
function imagingEffect(mount){
  const arms=[
    {l:"No imaging", v:0.717, hi:false},
    {l:"Measurement only", v:0.760, hi:false},
    {l:"Radiology read", v:0.780, hi:false},
    {l:"Read + measurement", v:0.801, hi:false},
    {l:"Reads pixels directly", v:0.814, hi:true},
  ];
  const W=760,H=300,L=170,R=60,T=20,xmax=0.9;
  const rowH=(H-T-40)/arms.length;
  const s=el("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":"Completeness by imaging access"});
  const x=v=>L+(v/xmax)*(W-L-R);
  for(let g=0;g<=0.9;g+=0.2){ s.appendChild(el("line",{x1:x(g),y1:T,x2:x(g),y2:H-40,stroke:C.rule}));
    s.appendChild(el("text",{x:x(g),y:H-22,"text-anchor":"middle","font-size":12,fill:C.faint},pct(g))); }
  s.appendChild(el("text",{x:(L+W-R)/2,y:H-6,"text-anchor":"middle","font-size":12.5,fill:C.muted},"completeness"));
  arms.forEach((d,i)=>{ const y=T+i*rowH+7,h=rowH-14;
    s.appendChild(el("rect",{x:L,y,width:x(d.v)-L,height:h,rx:3,fill:d.hi?C.imaging:"#c39aa8",opacity:d.hi?1:0.9}));
    s.appendChild(el("text",{x:L-12,y:y+h*0.5,"text-anchor":"end","font-size":13.5,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},d.l));
    s.appendChild(el("text",{x:x(d.v)+7,y:y+h*0.5,"font-size":13,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},pct(d.v)));
  });
  mount.appendChild(s);
}

/* concentration: where the imaging lift lands */
function imagingConcentration(mount){
  const bars=[{l:"Imaging-descriptive criteria",v:0.335,c:C.imaging},{l:"All other criteria",v:0.006,c:"#c39aa8"}];
  const W=760,H=150,L=250,R=70,T=16,xmax=0.4; const rowH=(H-T-36)/bars.length;
  const s=el("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":"Where the imaging lift lands"});
  const x=v=>L+(v/xmax)*(W-L-R);
  for(let g=0;g<=0.4;g+=0.1){ s.appendChild(el("line",{x1:x(g),y1:T,x2:x(g),y2:H-36,stroke:C.rule}));
    s.appendChild(el("text",{x:x(g),y:H-18,"text-anchor":"middle","font-size":12,fill:C.faint},"+"+Math.round(g*100)+"pp")); }
  bars.forEach((d,i)=>{ const y=T+i*rowH+7,h=rowH-14;
    s.appendChild(el("rect",{x:L,y,width:Math.max(x(d.v)-L,1),height:h,rx:3,fill:d.c}));
    s.appendChild(el("text",{x:L-12,y:y+h*0.5,"text-anchor":"end","font-size":13,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},d.l));
    s.appendChild(el("text",{x:x(d.v)+7,y:y+h*0.5,"font-size":12.5,"font-weight":700,fill:C.ink,"dominant-baseline":"middle"},"+"+Math.round(d.v*100)+"pp"));
  });
  mount.appendChild(s);
}

window.addEventListener("DOMContentLoaded",()=>{
  const mk=(id,fn)=>{ const m=document.getElementById(id); if(m) fn(m); };
  mk("fig-stepper",harnessStepper);
  mk("fig-retrieval",retrievalBand);
  mk("fig-imaging",imagingEffect);
  mk("fig-concentration",imagingConcentration);
});
