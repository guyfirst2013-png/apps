/* NUCLEAR EYE: the test space. A 3D scene of the real place picked on the map, for computers and for trying things out without a camera.
   Land heights: Terrain Tiles on AWS Open Data. Water, roads, parks and buildings: OpenStreetMap through OpenFreeMap (free, no key).
   Metres from the person: x east, y north, z up from the ground they stand on. */
(function (root) {
  const D = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const LEVELS = [{ z: 14, half: 1700, n: 2048 }, { z: 12, half: 9000, n: 1536 }, { z: 9, half: 52000, n: 1536 }], NEAR = { half: 330, n: 2048 }; // three ground pictures, each finer and smaller than the next, and one more for the street right here
  const SKY = `
  uniform vec3 sun; uniform float day,low,clock,fogd; uniform sampler2D Nz; uniform vec3 glowDir; uniform vec4 glow; // glow: colour and strength of the fireball's light
  float ns(vec2 p){ return texture(Nz,p).r; }
  vec3 horizon(){ return mix(vec3(.030,.036,.058),mix(vec3(.66,.75,.82),vec3(.93,.70,.50),low),day); }
  vec3 sky(vec3 d){ float h=max(d.z,0.); vec3 top=mix(vec3(.010,.016,.040),mix(vec3(.20,.40,.68),vec3(.30,.38,.58),low),day);
    vec3 c=mix(horizon(),top,1.-exp(-h*3.6)); float s=max(dot(d,sun),0.); c+=(vec3(1.,.80,.55)*pow(s,24.)*.22+vec3(1.,.96,.88)*smoothstep(.99990,.99996,s)*4.)*day;
    if(d.z>.015){ vec2 q=d.xy/(d.z+.10); float f=ns(q*.055+clock*.00012)*.55+ns(q*.17+3.1)*.28+ns(q*.52+1.7)*.17, a=smoothstep(.56,.80,f)*smoothstep(.015,.16,d.z); c=mix(c,mix(vec3(.045,.05,.07),mix(vec3(.97),vec3(1.,.80,.66),low),day)*(.80+.32*f),a*.72);
      if(day<.4){ vec2 g=floor(d.xy/(d.z+.4)*190.); float r=fract(sin(dot(g,vec2(12.99,78.23)))*43758.5); c+=step(.9975,r)*(1.-a)*(1.-day*2.5)*.7; } }
    return c; }
  vec3 fog(vec3 c,float d,vec3 v){ float f=1.-exp(-d/fogd); return mix(c,mix(horizon(),sky(vec3(v.xy,.02)),.3),f*.94); }
  vec3 lit(vec3 alb,vec3 n,float ao){ float s=max(dot(n,sun),0.); vec3 key=mix(vec3(1.10,1.03,.92),vec3(1.15,.74,.46),low)*day, amb=mix(vec3(.045,.05,.075),vec3(.40,.47,.56),day)*(.72+.28*n.z); vec3 c=alb*(key*s+amb*ao); c+=alb*glow.rgb*glow.w*(.12+max(dot(n,glowDir),0.)); return pow(c,vec3(.66)); }
  uniform vec4 fate; // scorched plants, soot, fire, dust
  uniform int mode; uniform vec3 far; // mode 1: the stencil for the explosion. far: distance where the cloud begins, where it stands, half width of a wave's hiding place
  vec4 stencil(float d){ return vec4(smoothstep(far.x,far.y,d),sqrt(clamp(far.z/max(d,.1),0.,1.)),0.,1.); }
  vec3 finish(vec3 c,float d,vec3 v,vec2 w){ c=fog(c,d,v); float u=fate.w*(1.-exp(-d/260.))*(.75+.5*ns(w*.0011+clock*.004)); return mix(c,vec3(.50,.41,.32)*(.12+.88*day),clamp(u,0.,.93)); }`;
  const HEAD = '#version 300 es\nprecision highp float; precision highp int;\n';
  const QUAD_V = HEAD + 'in vec3 p; out vec2 v; void main(){ v=p.xy; gl_Position=vec4(p.xy,.99999,1.); }';
  const SKY_F = HEAD + 'in vec2 v; out vec4 o; uniform vec3 X,Y,Z; uniform vec2 tn;' + SKY + 'void main(){ if(mode==1){ o=vec4(1.,0.,0.,1.); return; } vec3 d=normalize(Z+X*v.x*tn.x+Y*v.y*tn.y); vec3 c=sky(d); float u=fate.w*exp(-max(d.z,0.)*3.)*.9; o=vec4(mix(c,vec3(.50,.41,.32)*(.12+.88*day),clamp(u,0.,.93)),1.); }';
  const PROJ = 'uniform vec3 X,Y,Z; uniform vec2 tn; uniform float eye; vec4 proj(vec3 w){ vec3 q=w-vec3(0.,0.,eye); float z=dot(q,Z); const float n=.6,f=120000.; return vec4(dot(q,X)/tn.x,dot(q,Y)/tn.y,(z*(f+n)-2.*f*n)/(f-n),z); }\n';
  const LAND_V = HEAD + PROJ + 'in vec3 p; in vec3 n; out vec3 w,nn; void main(){ w=p; nn=n; gl_Position=proj(p); }';
  const LAND_F = HEAD + 'in vec3 w,nn; out vec4 o; uniform float eye; uniform sampler2D G0,G1,G2,W0,W1,W2,G3,W3; uniform vec3 size; uniform float near; uniform float have;' + SKY + `
  vec4 at(sampler2D G,sampler2D W,vec2 p,float h){ vec2 q=p/h*.5+.5; return vec4(texture(G,q).rgb,texture(W,q).r); }
  float inside(vec2 p,float h){ vec2 a=abs(p)/h; return 1.-smoothstep(.90,.985,max(a.x,a.y)); }
  vec2 wave(vec2 p,float d){ float t=clock; vec2 g=vec2(0.); float a1=smoothstep(2600.,200.,d), a2=smoothstep(420.,40.,d), a3=smoothstep(90.,8.,d); const float e=.004;
    vec2 q=p*.0042+vec2(t*.0042,t*.0026); g+=vec2(ns(q+vec2(e,0.))-ns(q-vec2(e,0.)),ns(q+vec2(0.,e))-ns(q-vec2(0.,e)))*1.1*(.35+.65*a1);
    q=p*.017+vec2(-t*.010,t*.013); g+=vec2(ns(q+vec2(e,0.))-ns(q-vec2(e,0.)),ns(q+vec2(0.,e))-ns(q-vec2(0.,e)))*1.3*a2; q=p*.075+vec2(t*.05,-t*.035); g+=vec2(ns(q+vec2(e,0.))-ns(q-vec2(e,0.)),ns(q+vec2(0.,e))-ns(q-vec2(0.,e)))*1.1*a3; return g; }
  void main(){
    vec3 r=w-vec3(0.,0.,eye); float d=length(r); vec3 v=r/d; if(mode==1){ o=stencil(d); return; }
    vec4 a=at(G2,W2,w.xy,size.z), b=at(G1,W1,w.xy,size.y), c=at(G0,W0,w.xy,size.x); vec4 g=mix(a,b,inside(w.xy,size.y)); g=mix(g,c,inside(w.xy,size.x)); if(near>1.) g=mix(g,at(G3,W3,w.xy,near),inside(w.xy,near)); if(have<.5) g=vec4(.52,.50,.40,0.);
    float water=smoothstep(.42,.58,g.a), nearW=inside(w.xy,size.x); vec3 n=normalize(nn), col;
    { vec3 alb=g.rgb*g.rgb; float f1=ns(w.xy*.0031)*.5+ns(w.xy*.013+.4)*.5, f2=ns(w.xy*.071), f3=ns(w.xy*.43+.2), f4=ns(w.xy*1.9+.6); // large patches, gravel and grain, each only where it can be seen
      alb*=.80+.40*f1; alb*=1.+(f2-.5)*.38*smoothstep(700.,60.,d)+(f3-.5)*.42*smoothstep(130.,12.,d)+(f4-.5)*.40*smoothstep(34.,3.,d);
      float green=smoothstep(.02,.10,g.g-max(g.r,g.b)); vec3 bump=vec3(f3-.5,ns(w.yx*.43+.7)-.5,0.)*.5*smoothstep(90.,6.,d); n=normalize(n+bump*(.35+green*.5));
      float L=dot(alb,vec3(.3,.59,.11)); alb=mix(alb,vec3(L*1.1,L*.78,L*.42),green*fate.x*.8); alb=mix(alb,vec3(.030,.026,.024)+L*.10,clamp(fate.y*(.45+.75*f1)*(.55+.45*green),0.,.94)); col=lit(alb,n,1.);
      float ember=smoothstep(.70,.86,f2*.6+f3*.4)*green*fate.z; col+=vec3(1.,.30,.05)*ember*(.7+.3*sin(clock*6.+f3*40.))*1.4; }
    if(water>.001){ vec2 gw=wave(w.xy,d); vec3 wn=normalize(vec3(-gw*1.5,1.)); wn=normalize(mix(vec3(0.,0.,1.),wn,clamp(.25+6./(1.+d*.004),0.,1.))); float fr=.02+.98*pow(1.-max(dot(wn,-v),0.),5.); fr=min(fr,.82); vec3 rf=reflect(v,wn); rf.z=abs(rf.z)+.01;
      float shore=mix(0.,1.-smoothstep(.5,1.,textureLod(W0,w.xy/size.x*.5+.5,4.5).r),nearW); vec3 body=mix(mix(vec3(.010,.052,.085),vec3(.03,.16,.19),shore),vec3(.004,.009,.016),1.-day); body*=.35+.75*day;
      vec3 wc=mix(body,sky(rf),fr); wc+=vec3(1.,.92,.78)*pow(max(dot(rf,sun),0.),mix(900.,160.,smoothstep(50.,4000.,d)))*3.*day; wc+=glow.rgb*glow.w*(.05+pow(max(dot(rf,glowDir),0.),40.)*1.6);
      float cap_=smoothstep(.66,.80,ns(w.xy*.011+vec2(clock*.006,0.))*.55+ns(w.xy*.06-vec2(clock*.02,0.))*.45)*smoothstep(2200.,150.,d)*.55;
      float sh1=textureLod(W0,w.xy/size.x*.5+.5,2.6).r, surf=smoothstep(.95,.60,sh1)*smoothstep(.36,.5,sh1)*(.55+.45*sin(sh1*46.+clock*1.1+ns(w.xy*.02)*7.))*smoothstep(.30,.62,ns(w.xy*.14+clock*.01))*nearW; wc=mix(wc,vec3(.86,.89,.90)*(.10+.90*day),clamp(cap_+surf*1.2,0.,.92)); wc=mix(wc,wc*vec3(.45,.40,.36),fate.y*.4); col=mix(col,wc,water); }
    o=vec4(finish(col,d,v,w.xy),1.); }`;
  const HOUSE_V = HEAD + PROJ + `in vec4 p; in vec4 q; out vec3 w; out vec4 k; flat out vec3 nn; flat out vec4 st,sd; uniform sampler2D St; // p: x, y, ground, height above it. q: metres along the wall, normal, number
  void main(){ int id=int(q.w+.5); ivec2 c=ivec2(id&63,id>>6); st=texelFetch(St,c*ivec2(2,1),0); sd=texelFetch(St,c*ivec2(2,1)+ivec2(1,0),0); float H=sd.x*255.*(sd.w>.5?2.:.5), up=p.w; vec3 W=vec3(p.xy,p.z+up);
    float f=st.r; if(up>.5){ float s=fract(sin(float(id)*12.9+p.x*.7+p.y*1.3)*437.5); W.z=p.z+up*(1.-f*(.90+.08*s)); W.xy+=(vec2(s,fract(s*57.))-.5)*f*up*.35; } w=W; k=vec4(q.x,up,H,f); nn=abs(q.y)+abs(q.z)<.01?vec3(0.,0.,1.):vec3(q.y,q.z,0.); gl_Position=proj(W); }`;
  const HOUSE_F = HEAD + 'in vec3 w; in vec4 k; flat in vec3 nn; flat in vec4 st,sd; out vec4 o; uniform float eye;' + SKY + `
  void main(){ vec3 r=w-vec3(0.,0.,eye); float d=length(r); vec3 v=r/d; if(mode==1){ o=stencil(d); return; }
    float seed=sd.y, kind=sd.z*255., roof=step(.5,nn.z), h=w.z; vec3 alb=seed<.40?vec3(.86,.84,.79):seed<.60?vec3(.79,.74,.65):seed<.76?vec3(.71,.70,.68):seed<.92?vec3(.82,.75,.64):vec3(.68,.55,.46); float tower=step(12.5,k.z/3.1); if(tower>.5) alb=mix(alb,vec3(.50,.55,.60),step(.45,fract(seed*7.)));
    alb*=alb; float dirt=ns(vec2(k.x*.05+seed*9.,k.y*.03))*.5+ns(vec2(k.x*.21,k.y*.017+seed))*.5; alb*=.80+.36*dirt; vec3 em=vec3(0.); float gloss=0., fire=st.b, broken=st.a, soot=st.g;
    if(roof>.5){ alb=mix(alb,vec3(.42,.41,.39),.65)*(.82+.36*ns(w.xy*.09)); float e=ns(w.xy*.9); alb*=.9+.2*e; }
    else { float glass=tower*step(.45,fract(seed*7.)), cw=mix(2.6+1.3*fract(seed*13.),1.5,glass), fh=3.1; vec2 c=vec2(k.x/cw,k.y/fh), id=floor(c), f=fract(c); vec2 aa=max(fwidth(c),1e-4); float keep=1.-smoothstep(.35,.9,max(aa.x,aa.y)); // windows blur into a tone in the distance instead of flickering
      vec2 style=vec2(.5-.5*fract(seed*19.),0.)*.32, lo=mix(vec2(.10,.34)+style,vec2(.05,.14),glass), hi=mix(vec2(.90,.80)-style,vec2(.95,.94),glass); vec2 e=smoothstep(lo-aa,lo+aa,f)*(1.-smoothstep(hi-aa,hi+aa,f)); float win=e.x*e.y*step(k.y,k.z-.8)*step(.9,k.y+fh*.3), rnd=fract(sin(dot(id+seed*91.,vec2(12.99,78.23)))*43758.5);
      win=mix((hi.x-lo.x)*(hi.y-lo.y)*.8,win,keep); float balc=step(.62,fract(seed*3.7))*(1.-glass)*step(.45,fract(id.x*.37+seed)); float slab=smoothstep(.10,.06,f.y)*keep; alb*=1.-slab*.25; alb=mix(alb,alb*.62,balc*smoothstep(.30,.34,f.y)*smoothstep(.95,.9,f.y)*.5*keep);
      vec3 pane=mix(vec3(.030,.040,.050),vec3(.05,.09,.12),glass); vec3 rf=reflect(v,nn); rf.z=abs(rf.z); vec3 refl=sky(rf)*(.07+.38*glass+.5*pow(1.-abs(dot(v,nn)),3.)); pane=mix(pane+refl,vec3(.012),broken*step(rnd,.94)); float lamp=step(.62,rnd)*(1.-day)*(1.-broken)*(1.-soot); em+=win*lamp*vec3(1.,.74,.40)*.55;
      float flick=.6+.4*sin(clock*(7.+rnd*6.)+rnd*40.); em+=win*fire*step(.25,rnd)*vec3(1.,.36,.06)*1.7*flick; float up=smoothstep(.0,.9,f.y); alb=mix(alb,alb*.10,clamp(soot*(.55+.6*up*step(.3,rnd))+fire*.5*up,0.,.95)); col_:; vec3 wall=lit(alb,nn,.72+.28*smoothstep(0.,5.,k.y)); vec3 c2=mix(wall,pane+lit(vec3(.02),nn,1.),win); o=vec4(finish(c2+em,d,v,w.xy),1.); return; }
    alb=mix(alb,vec3(.03,.028,.026),soot*.85); vec3 c3=lit(alb,nn,1.); float fa=ns(w.xy*.16+vec2(clock*.03,seed*5.))*.6+ns(w.xy*.55-vec2(0.,clock*.12))*.4, fb=clamp((fa-.60)*5.,0.,1.)*fire; c3*=1.-.55*fire; c3+=vec3(1.,.26,.03)*smoothstep(0.,.5,fb)*.9+vec3(.3,.45,.10)*smoothstep(.4,1.,fb); o=vec4(finish(c3,d,v,w.xy),1.); }`.replace('col_:; ', '');
  const TREE_V = HEAD + PROJ + 'in vec3 p; in vec4 t; out vec2 v2; out vec3 w; flat out float s; void main(){ vec3 f=normalize(vec3(t.x,t.y,0.)+1e-4), a=vec3(-f.y,f.x,0.); v2=p.xy; s=fract(t.x*.37+t.y*.73); w=vec3(t.xy,t.z)+a*p.x*t.w*.46+vec3(0.,0.,1.)*(p.y*.5+.5)*t.w; gl_Position=proj(w); }';
  const TREE_F = HEAD + 'in vec2 v2; in vec3 w; flat in float s; out vec4 o; uniform float eye;' + SKY + `
  void main(){ vec3 r=w-vec3(0.,0.,eye); float d=length(r); vec3 v=r/d; vec2 q=v2; float n1=ns(q*.16+s*7.)-.5, n2=ns(q*.55+s*3.)-.5, bare=clamp(fate.y*1.15-.15,0.,1.); float y=(q.y-.22)/.74; float R=length(vec2(q.x*(1.02+.25*s),y))+n1*.55+n2*.34; float leaf=1.-smoothstep(.70,.76,R+bare*(.15+.9*max(n2+.25,0.))); float trunk=step(abs(q.x+(ns(vec2(s,q.y*.2))-.5)*.14),.045+.02*(1.-q.y))*step(q.y,.1); float a=max(leaf,trunk); if(a<.5) discard; if(mode==1){ o=stencil(d); return; }
    vec3 alb=mix(vec3(.060,.105,.034),vec3(.12,.155,.055),s)*(.65+1.1*(n2+.5)*(.6+.8*(n1+.5))); alb=mix(vec3(.10,.075,.05),alb,leaf); alb=mix(alb,vec3(.16,.095,.035),fate.x*.85*leaf); alb=mix(alb,vec3(.018,.016,.015),bare); vec3 nn=normalize(vec3(-v.xy*.6+vec2(-v.y,v.x)*q.x*.9,.35+y*.8)); vec3 c=lit(alb,nn,.85+.45*clamp(y*.5+.6,0.,1.)); float u1=ns(vec2(q.x*.9+s*5.,q.y*.5-clock*.35)), u2=ns(vec2(q.x*2.3+s*9.,q.y*1.2-clock*.8)), fl=fate.z*leaf*clamp((u1*.6+u2*.5+.16*(1.-y)-.66)*3.6,0.,1.); c=c*(1.-.5*fl)+vec3(1.,.27,.03)*smoothstep(0.,.35,fl)*.8+vec3(.5,.42,.06)*smoothstep(.3,.7,fl)+vec3(.2,.4,.3)*smoothstep(.65,1.,fl); o=vec4(finish(c,d,v,w.xy),1.); }`;

  /* ---------- the map ---------- */
  const COLORS = { // ground colours by what the map says is there
    grass: '#8b9a5c', wood: '#5f7040', forest: '#5f7040', farmland: '#a8a07c', sand: '#dccba2', beach: '#dccba2', rock: '#a59c8c', bare_rock: '#a59c8c', wetland: '#76825a', ice: '#e8eef2', scrub: '#8a8a58', park: '#86985a', residential: '#b3aa9a', suburb: '#b3aa9a', neighbourhood: '#b3aa9a', commercial: '#aea69a', retail: '#b0a598', industrial: '#a39c92', school: '#b8ab92', university: '#b0a78f', hospital: '#b6aca0', cemetery: '#8f9a6c', pitch: '#7f9a55', stadium: '#9aa06c', military: '#a39a7a', railway: '#8d867c', quarry: '#c4b79a', garden: '#84985a', playground: '#b79f76' };
  const ROADS = { motorway: [24, '#77767a'], trunk: [19, '#77767a'], primary: [16, '#7b7a7c'], secondary: [14, '#7f7e7f'], tertiary: [11, '#838281'], minor: [7.5, '#878583'], service: [4, '#918e88'], track: [3, '#b3a47e'], path: [2, '#aaa396'], rail: [4, '#6e675f'], transit: [4, '#6e675f'], pier: [5, '#a39a8c'], runway: [45, '#7b7a7c'], taxiway: [18, '#86857f'] };
  let info = null; const source = () => (info ??= fetch('https://tiles.openfreemap.org/planet').then((r) => r.json()).then((j) => j.tiles[0]).catch((e) => { info = null; throw e; }));
  async function vector(me, { z, half }, each) { // calls each(layers, toMetres) for every map tile that touches the square
    const url = await source(), n = 2 ** z, cs = Math.cos(me.lat * D), kx = 111320 * cs, ky = 110574, tx = (lo) => ((lo + 180) / 360) * n, ty = (la) => ((1 - Math.asinh(Math.tan(la * D)) / Math.PI) / 2) * n, jobs = []; let good = 0;
    for (let x = Math.floor(tx(me.lon - half / kx)); x <= tx(me.lon + half / kx); x++) for (let y = Math.floor(ty(me.lat + half / ky)); y <= ty(me.lat - half / ky); y++) { if (y < 0 || y >= n) continue; const X = ((x % n) + n) % n;
      jobs.push(fetch(url.replace('{z}', z).replace('{x}', X).replace('{y}', y)).then(async (r) => { if (!r.ok || r.status === 204) return; const b = await r.arrayBuffer(); if (!b.byteLength) return; const L = root.readTile(b).layers; good++;
        const lat = (py) => Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py)) / n))) / D; each(L, (g, ext) => g.map((ring) => ring.map((p) => [((((x + p.x / ext) / n) * 360 - 180) - me.lon) * kx, (lat(p.y / ext) - me.lat) * ky]))); }).catch(() => {})); }
    await Promise.all(jobs); return good;
  }
  const features = function* (layer) { for (let i = 0; layer && i < layer.length; i++) { const f = layer.feature(i); yield [f.properties, f, layer.extent || f.extent || 4096]; } };
  const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return a / 2; };
  const within = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  function triangles(r) { // flat roofs: cuts a simple outline into triangles
    const id = r.map((_, i) => i), o = []; if (area(r) < 0) id.reverse(); const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); let guard = 0;
    // the area above is positive for clockwise outlines, so "inside" turns are negative
    while (id.length > 3 && guard++ < 4000) { let cut = false; for (let i = 0; i < id.length; i++) { const a = id[(i + id.length - 1) % id.length], b = id[i], c = id[(i + 1) % id.length], A = r[a], B = r[b], C = r[c]; if (cr(A, B, C) >= 0) continue; let ok = true; for (const k of id) { if (k === a || k === b || k === c) continue; const p = r[k]; if (cr(A, B, p) <= 0 && cr(B, C, p) <= 0 && cr(C, A, p) <= 0) { ok = false; break; } } if (!ok) continue; o.push(a, b, c); id.splice(i, 1); cut = true; break; } if (!cut) id.splice(0, 1); }
    if (id.length === 3) o.push(...id); return o;
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' }); if (!gl) return null;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('city: ' + gl.getShaderInfoLog(x)); return x; };
    const prog = (v, f, names) => { const q = gl.createProgram(); gl.attachShader(q, sh(gl.VERTEX_SHADER, v)); gl.attachShader(q, sh(gl.FRAGMENT_SHADER, f)); names.forEach((n, i) => gl.bindAttribLocation(q, i, n)); gl.linkProgram(q); if (!gl.getProgramParameter(q, gl.LINK_STATUS)) throw new Error('city: ' + gl.getProgramInfoLog(q)); const L = {}; return { q, u: (n) => (L[n] === undefined ? (L[n] = gl.getUniformLocation(q, n)) : L[n]) }; };
    const P = { sky: prog(QUAD_V, SKY_F, ['p']), land: prog(LAND_V, LAND_F, ['p', 'n']), house: prog(HOUSE_V, HOUSE_F, ['p', 'q']), tree: prog(TREE_V, TREE_F, ['p', 't']) };
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), texture = (unit, src, { mip = true, wrap = gl.CLAMP_TO_EDGE } = {}) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); if (aniso && mip) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t; };
    const mesh = (buffers) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const all = []; for (const { data, at, div = 0 } of buffers) { const b = gl.createBuffer(); all.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const stride = at.reduce((a, [, n]) => a + n * 4, 0); let o = 0; for (const [i, n] of at) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, o); gl.vertexAttribDivisor(i, div); o += n * 4; } } gl.bindVertexArray(null); return { vao, free() { all.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(vao); } }; };
    { // soft repeating noise, values spread over 0..1
      const S = 256, d = new Float32Array(S * S), sm = (x) => x * x * (3 - 2 * x); let seed = 9; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); for (const [f, amp] of [[8, 0.5], [16, 0.27], [32, 0.14], [64, 0.09]]) { const g = Float32Array.from({ length: f * f }, rnd), q = (x, y) => g[(y % f) * f + (x % f)]; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = (x * f) / S, Y = (y * f) / S, xi = X | 0, yi = Y | 0, fx = sm(X - xi), fy = sm(Y - yi), a = q(xi, yi) + (q(xi + 1, yi) - q(xi, yi)) * fx, r = q(xi, yi + 1) + (q(xi + 1, yi + 1) - q(xi, yi + 1)) * fx; d[y * S + x] += amp * (a + (r - a) * fy); } }
      const im = new ImageData(S, S); for (let i = 0; i < S * S; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = clamp(((d[i] - 0.5) * 2 + 0.5) * 255, 0, 255); im.data[i * 4 + 3] = 255; } texture(0, im, { wrap: gl.REPEAT });
    }
    const quad = mesh([{ data: new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), at: [[0, 3]] }]), C = { state: 'off', list: [], from: '', err: '', job: 0, trees: 0 }; let land = null, landN = 0, landI = null, houses = null, houseN = 0, trees = null, treeN = 0, tex = [], stT = null, stD = null, stW = 128, stH = 1, lastSt = -1;
    gl.activeTexture(gl.TEXTURE8); stT = gl.createTexture();
    /* H(x, y): height of the ground, metres above the person's own ground */
    function terrain(H) {
      land?.free(); if (landI) gl.deleteBuffer(landI); const A = 240, r = [0]; for (let d = 3; d < 90000; d *= 1.072) r.push(d); const n = r.length, v = new Float32Array(n * (A + 1) * 6), drop = (d) => (d * d) / (2 * 7.43e6); let o = 0;
      for (const d of r) { const e = Math.max(4, d * 0.02); for (let a = 0; a <= A; a++) { const x = Math.sin((a / A) * 2 * Math.PI) * d, y = Math.cos((a / A) * 2 * Math.PI) * d, gx = (H(x + e, y) - H(x - e, y)) / (2 * e), gy = (H(x, y + e) - H(x, y - e)) / (2 * e), l = Math.hypot(gx, gy, 1); v[o++] = x; v[o++] = y; v[o++] = H(x, y) - drop(d); v[o++] = -gx / l; v[o++] = -gy / l; v[o++] = 1 / l; } }
      const I = new Uint32Array((n - 1) * A * 6); o = 0; for (let i = 0; i < n - 1; i++) for (let a = 0; a < A; a++) { const p = i * (A + 1) + a, q = p + A + 1; I[o++] = p; I[o++] = q; I[o++] = p + 1; I[o++] = p + 1; I[o++] = q; I[o++] = q + 1; }
      land = mesh([{ data: v, at: [[0, 3], [1, 3]] }]); landI = gl.createBuffer(); gl.bindVertexArray(land.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, landI); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); landN = I.length;
    }
    function build(list, H) { // walls and roofs
      houses?.free(); houses = null; list = list.slice(0, 4000); C.list = list; const v = []; list.forEach((b, id) => {
        const r = b.poly, cw = area(r) > 0, base = Math.min(...r.map((p) => H(p[0], p[1]))) - 0.6, h = b.h + 0.6; let u = 0;
        for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.05) continue; let nx = -(c[1] - a[1]) / L, ny = (c[0] - a[0]) / L; if (!cw) { nx = -nx; ny = -ny; } const V = (p, z, s) => v.push(p[0], p[1], base, z, s, nx, ny, id); V(a, 0, u); V(c, 0, u + L); V(c, h, u + L); V(a, 0, u); V(c, h, u + L); V(a, h, u); u += L; }
        for (const i of triangles(r)) v.push(r[i][0], r[i][1], base, h, 0, 0, 0, id);
      });
      houseN = v.length / 8; if (houseN) houses = mesh([{ data: new Float32Array(v), at: [[0, 4], [1, 4]] }]); stH = Math.max(1, Math.ceil(list.length / 64)); stD = new Uint8Array(stW * stH * 4); list.forEach((b, i) => { const o = ((i >> 6) * stW + (i & 63) * 2 + 1) * 4, tall = b.h > 120; stD[o] = clamp(Math.round(b.h * (tall ? 0.5 : 2)), 1, 255); stD[o + 1] = b.seed * 255; stD[o + 2] = 0; stD[o + 3] = tall ? 255 : 0; }); lastSt = -1;
    }
    function wood(list) { trees?.free(); trees = null; treeN = C.trees = list.length; if (treeN) trees = mesh([{ data: new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), at: [[0, 3]] }, { data: new Float32Array(list.flat()), at: [[1, 4]], div: 1 }]); }
    function ground(k, color, water) { tex[k]?.forEach((t) => gl.deleteTexture(t)); tex[k] = [texture(k < 3 ? 1 + k : 9, color), texture(k < 3 ? 4 + k : 10, water)]; }

    /* Loads a place. Shows the flat stand-in first, then each part as it arrives. */
    C.load = async (me, { sunDir, fallback, onList }) => {
      const key = me.lat.toFixed(4) + ',' + me.lon.toFixed(4); if (C.from === key) return; C.from = key; const job = ++C.job, old = () => job !== C.job; C.state = 'loading'; C.err = ''; C.water = null; let H = () => 0;
      if (!land) terrain(H);
      try {
        const G = await Promise.all([[3200, 129, 13], [20000, 129, 10], [95000, 161, 8]].map(([h, n, z]) => World.grid(me, h, n, z))), e0 = G[0](0, 0), mix = (a, b, k) => a + (b - a) * k, st = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
        if (old()) return; H = (x, y) => { const r = Math.max(Math.abs(x), Math.abs(y)); return (r < 2600 ? G[0](x, y) : r < 3150 ? mix(G[0](x, y), G[1](x, y), st(2600, 3150, r)) : r < 17000 ? G[1](x, y) : r < 19800 ? mix(G[1](x, y), G[2](x, y), st(17000, 19800, r)) : G[2](x, y)) - e0; }; C.height = H; terrain(H); C.state = 'heights';
      } catch (e) { C.err = String(e.message || e); }
      if (old()) return; const found = []; let any = 0;
      const shape = (c, rs) => { c.beginPath(); for (const r of rs) r.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); };
      /* One picture of the ground: what grows there, sand, water, roads, and the shadows that tie the houses to it. k: 0 near, 1 middle, 2 far */
      const draw = (parts, k, half, n, B) => {
        const S = n / (2 * half), px = 1 / S, mk = (bg) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, n, n); g.setTransform(S, 0, 0, -S, n / 2, n / 2); g.lineCap = g.lineJoin = 'round'; return [c, g]; }, [cc, g] = mk('#a8a080'), [wc, w] = mk('#000');
        for (const [col, r] of [...parts.use, ...parts.land]) if (col) { g.fillStyle = col; shape(g, r); g.fill('evenodd'); }
        if (!k) { g.strokeStyle = '#d2c49c'; g.lineWidth = 26; for (const r of parts.water) { shape(g, r); g.stroke(); } } // a strip of sand along the shore
        g.fillStyle = '#3f7f92'; w.fillStyle = '#fff'; for (const r of parts.water) { shape(g, r); g.fill('evenodd'); shape(w, r); w.fill('evenodd'); }
        g.strokeStyle = '#3f7f92'; w.strokeStyle = '#fff'; for (const [d, r] of parts.stream) { g.lineWidth = w.lineWidth = Math.max(d, px * 1.1); shape(g, r); g.stroke(); shape(w, r); w.stroke(); }
        if (k < 2) {
          if (!k) { g.strokeStyle = '#c6bfb2'; for (const [[d], r] of parts.road) if (d >= 7) { g.lineWidth = d + 5; shape(g, r); g.stroke(); } g.strokeStyle = '#98928a'; for (const [[d], r] of parts.road) if (d >= 7) { g.lineWidth = d + 0.5; shape(g, r); g.stroke(); } } // pavement and kerb
          for (const [[d, col], r, p] of parts.road) { if (k && d < 7) continue; g.strokeStyle = col; g.lineWidth = Math.max(d, px * 0.9); shape(g, r); g.stroke(); if (p.brunnel === 'bridge') { w.strokeStyle = '#000'; w.lineWidth = Math.max(d + 3, px); shape(w, r); w.stroke(); } }
          if (!k) { g.strokeStyle = '#dcd9cf'; g.lineWidth = Math.max(0.22, px * 0.5); g.lineCap = 'butt'; g.setLineDash([3, 5]); for (const [[d], r] of parts.road) if (d >= 7 && d < 45) { shape(g, r); g.stroke(); } g.setLineDash([]); }
        }
        if (B) {
          if (sunDir[2] > 0.03) { const q = Math.min(1 / Math.tan(Math.asin(sunDir[2])), 3.2), l = Math.hypot(sunDir[0], sunDir[1]) || 1; g.fillStyle = 'rgba(22,24,38,.42)'; g.beginPath(); for (const b of B) { const dx = (-sunDir[0] / l) * q * Math.min(b.h, 60), dy = (-sunDir[1] / l) * q * Math.min(b.h, 60), r = b.poly; for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], f = [a, c, [c[0] + dx, c[1] + dy], [a[0] + dx, a[1] + dy]]; if (area(f) < 0) f.reverse(); f.forEach((p, j) => (j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); } } g.fill('nonzero'); }
          g.strokeStyle = 'rgba(20,20,26,.14)'; for (const d of [3.6, 1.8]) { g.lineWidth = d; for (const b of B) { shape(g, [b.poly]); g.closePath(); g.stroke(); } } g.fillStyle = '#6f6a62'; for (const b of B) { shape(g, [b.poly]); g.fill(); }
        }
        const small = document.createElement('canvas'); small.width = small.height = n / 2; small.getContext('2d').drawImage(wc, 0, 0, n / 2, n / 2); return { cc, w, small, S, n };
      };
      const houseList = (parts) => {
        const list = [], seen = new Set(), B = []; for (const [p, r0] of parts.build) { const r = r0.slice(0, -1); if (r.length < 3 || Math.abs(area(r)) < 12) continue; const x = r.reduce((a, q) => a + q[0], 0) / r.length, y = r.reduce((a, q) => a + q[1], 0) / r.length; if (Math.max(Math.abs(x), Math.abs(y)) > 1650 || within([0, 0], r)) continue; list.push([p, r, x, y]); }
        for (const [p, r, x, y] of list.sort((a, b) => Math.hypot(a[2], a[3]) - Math.hypot(b[2], b[3]))) { const id = `${Math.round(x / 2)},${Math.round(y / 2)}`; if (seen.has(id)) continue; seen.add(id); const big = Math.abs(area(r)), s = Math.abs(Math.sin(x * 12.99 + y * 78.2) * 43758.5) % 1, known = p.render_height && p.render_height !== 5, h = known ? p.render_height : big < 60 ? 3.5 : 7 + Math.floor(s * 4) * 3.1; B.push(Buildings.make({ building: big < 60 ? 'shed' : 'yes', height: String(h) }, r, me.lat, me.lon, Math.round(Math.abs(x * 31 + y * 17)) + 1)); }
        return B.slice(0, 4000);
      };
      const plant = (parts, B, { w, S, n }) => {
        let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, T = [], im = w.getImageData(0, 0, n, n).data; C.water = (x, y) => { const X = Math.round(x * S + n / 2), Y = Math.round(n / 2 - y * S); return X >= 0 && Y >= 0 && X < n && Y < n && im[(Y * n + X) * 4] > 127; }; const free = (x, y) => { const X = Math.round(x * S + n / 2), Y = Math.round(n / 2 - y * S); return X >= 0 && Y >= 0 && X < n && Y < n && im[(Y * n + X) * 4] < 90; };
        const add = (x, y, h) => { const d = Math.hypot(x, y); if (d > 7 && d < 1000 && free(x, y)) T.push([x, y, 0, h]); };
        for (const [per, rs] of parts.green) { const r = rs[0]; if (!r || r.length < 4) continue; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, y] of r) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } a = Math.max(a, -900); b = Math.min(b, 900); c = Math.max(c, -900); d = Math.min(d, 900); if (b <= a || d <= c) continue; const N = Math.min(900, ((b - a) * (d - c)) / per); for (let i = 0; i < N; i++) { const p = [a + rnd() * (b - a), c + rnd() * (d - c)]; if (within(p, r)) add(p[0], p[1], 5 + rnd() * 7); } }
        for (const [[d], rs] of parts.road) if (d >= 7 && d < 17) for (const r of rs) for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = rnd() * 16; s < L; s += 13 + rnd() * 12) { if (rnd() < 0.45) continue; const q = s / L, o = (d / 2 + 1.8) * (rnd() < 0.5 ? -1 : 1); add(a[0] + (b[0] - a[0]) * q - ((b[1] - a[1]) / L) * o, a[1] + (b[1] - a[1]) * q + ((b[0] - a[0]) / L) * o, 4 + rnd() * 4.5); } }
        const near = new Map(); for (const b of B) { const q = `${Math.round(b.x / 60)},${Math.round(b.y / 60)}`; (near.get(q) || near.set(q, []).get(q)).push(b); } const clear = (t) => { const X = Math.round(t[0] / 60), Y = Math.round(t[1] / 60); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const b of near.get(`${X + i},${Y + j}`) || []) if (within(t, b.poly)) return false; return true; };
        wood(T.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])).filter(clear).slice(0, 2600).map(([x, y, , h]) => [x, y, H(x, y) - 0.2, h]));
      };
      const paint = async (k) => {
        const L = LEVELS[k], parts = { land: [], use: [], water: [], stream: [], road: [], build: [], green: [] };
        const ok = await vector(me, L, (T, m) => {
          for (const [p, f, e] of features(T.landcover)) { const r = m(f.loadGeometry(), e); parts.land.push([COLORS[p.subclass] || COLORS[p.class], r]); if (!k && (p.class === 'wood' || p.class === 'grass')) parts.green.push([p.class === 'wood' ? 110 : 700, r]); }
          for (const [p, f, e] of features(T.landuse)) { const r = m(f.loadGeometry(), e); parts.use.push([COLORS[p.class], r]); if (!k && p.class === 'cemetery') parts.green.push([400, r]); }
          if (!k) for (const [, f, e] of features(T.park)) if (f.type === 3) parts.green.push([450, m(f.loadGeometry(), e)]);
          for (const [p, f, e] of features(T.water)) if (p.intermittent !== 1) parts.water.push(m(f.loadGeometry(), e));
          for (const [p, f, e] of features(T.waterway)) if (p.class === 'river' || p.class === 'canal') parts.stream.push([p.class === 'river' ? 12 : 6, m(f.loadGeometry(), e)]);
          for (const [p, f, e] of features(T.transportation)) { const R = ROADS[p.class]; if (R && f.type === 2 && p.brunnel !== 'tunnel') parts.road.push([R, m(f.loadGeometry(), e), p]); }
          for (const [p, f, e] of features(T.aeroway)) { const R = ROADS[p.class]; if (R && f.type === 2) parts.road.push([R, m(f.loadGeometry(), e), p]); }
          if (!k) for (const [p, f, e] of features(T.building)) if (!p.hide_3d) for (const r of m(f.loadGeometry(), e)) parts.build.push([p, r]);
        });
        if (!ok) throw new Error('no map'); if (old()) return; any++; parts.road.sort((a, b) => a[0][0] - b[0][0]);
        if (k) { const q = draw(parts, k, L.half, L.n, null); ground(k, q.cc, q.small); return; }
        const B = houseList(parts), q = draw(parts, 0, L.half, L.n, B); ground(0, q.cc, q.small); const c = draw(parts, 0, NEAR.half, NEAR.n, B); ground(3, c.cc, c.small); found.push(...B); build(B, H); onList(B); plant(parts, B, q);
      };
      const r = await Promise.allSettled([0, 1, 2].map(paint)); if (old()) return; const bad = r.find((x) => x.status === 'rejected'); if (bad) C.err = String(bad.reason?.message || bad.reason);
      if (!found.length && !any) { const f = fallback(); build(f, H); onList(f, true); } C.state = any === 3 ? 'ready' : any ? 'partly' : 'no map'; if (any < 3) C.from = '';
    };
    C.fates = (fate, t) => { // what happened to every building so far
      if (!stD || t === lastSt) return; lastSt = t; C.list.forEach((b, i) => { const s = fate(b), o = ((i >> 6) * stW + (i & 63) * 2) * 4; stD[o] = s.fall * 255; stD[o + 1] = s.soot * 255; stD[o + 2] = s.burning ? 255 : 0; stD[o + 3] = s.level ? 255 : 0; });
      gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, stT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, stW, stH, 0, gl.RGBA, gl.UNSIGNED_BYTE, stD); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    };
    let scale = 1, slow = 0, quick = 0;
    function pass(p, mode) {
      const set = (q) => { const u = q.u; gl.useProgram(q.q); for (const k of ['X', 'Y', 'Z', 'sun', 'glowDir', 'far']) gl.uniform3fv(u(k), p[k]); gl.uniform2fv(u('tn'), p.tn); gl.uniform4fv(u('glow'), p.glow); gl.uniform4fv(u('fate'), p.fate); for (const k of ['day', 'low', 'clock', 'eye', 'fogd']) gl.uniform1f(u(k), p[k]); gl.uniform1i(u('mode'), mode); gl.uniform1i(u('Nz'), 0); };
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
      if (land) { set(P.land); ['G0', 'G1', 'G2', 'W0', 'W1', 'W2'].forEach((n, i) => gl.uniform1i(P.land.u(n), i + 1)); gl.uniform3f(P.land.u('size'), LEVELS[0].half, LEVELS[1].half, LEVELS[2].half); gl.uniform1i(P.land.u('G3'), 9); gl.uniform1i(P.land.u('W3'), 10); gl.uniform1f(P.land.u('near'), tex[3] ? NEAR.half : 0); gl.uniform1f(P.land.u('have'), tex[0] && tex[1] && tex[2] ? 1 : 0); gl.bindVertexArray(land.vao); gl.drawElements(gl.TRIANGLES, landN, gl.UNSIGNED_INT, 0); }
      if (houses) { set(P.house); gl.uniform1i(P.house.u('St'), 8); gl.bindVertexArray(houses.vao); gl.drawArrays(gl.TRIANGLES, 0, houseN); }
      if (trees) { set(P.tree); gl.bindVertexArray(trees.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, treeN); }
      set(P.sky); gl.bindVertexArray(quad.vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    }
    /* Draws the stencil for the explosion into mask (a 2D canvas) and then the picture itself. */
    C.draw = (p, mask, dt) => {
      if (dt > 0.045) { if (++slow > 8 && scale > 0.45) { scale *= 0.88; slow = 0; } quick = 0; } else if (dt < 0.03) { if (++quick > 90 && scale < 1) { scale = Math.min(1, scale * 1.1); quick = 0; } slow = 0; }
      const k = Math.min(devicePixelRatio, 2) * scale, w = Math.max(2, Math.round(canvas.clientWidth * k)), h = Math.max(2, Math.round(canvas.clientHeight * k)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const mw = w >> 1, mh = h >> 1; gl.viewport(0, 0, mw, mh); pass(p, 1); if (mask.width !== mw || mask.height !== mh) { mask.width = mw; mask.height = mh; } mask.getContext('2d').drawImage(canvas, 0, h - mh, mw, mh, 0, 0, mw, mh); gl.viewport(0, 0, w, h); pass(p, 0);
    };
    C.lost = () => gl.isContextLost(); return C;
  }
  root.City = { create };
})(window);
