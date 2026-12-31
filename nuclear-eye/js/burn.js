/* NUCLEAR EYE: what the heat and the blast do to the place in the picture.
   Redraws the camera picture with scorching, burning plants, smoke and dust. Sky stays untouched, plants are found by colour.
   Shadows printed by the flash come from sky/shadow.js. It works on scenery. People near the camera are cut out and left alone. */
(function (root) {
  const VS = `#version 300 es
  in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;
  const FS = `#version 300 es
  precision highp float; in vec2 v; layout(location=0) out vec4 o;
  uniform sampler2D C,M,N,D; uniform vec2 uvk,tn,mT,dT; uniform vec3 X,Y,Z,mX,mY,mZ,dX,dY,dZ; uniform float useMask,useSh,print,time,useMap; uniform float dark; uniform sampler2D P; uniform vec3 pX,pY,pZ; uniform vec2 pT; // night: the stacked picture and its direction
  uniform int pass; uniform sampler2D Q0,Q1; // Q0, Q1: remembered surroundings
  uniform vec4 k1; // scorch of plants, char of everything, fire, light of the fireball
  uniform vec4 k2; // dust, smoke, steam during the flash, ash
  float n(vec2 p){ return texture(N,p).r; }
  vec3 cam(vec2 q){ return texture(C,q*uvk*.5+.5).rgb; }
  vec3 dir(vec2 q){ return normalize(Z+X*q.x*tn.x+Y*q.y*tn.y); }
  vec2 around(vec2 q){ // x: sky, y: the person of a selfie, painted pure green in the mask
    vec3 d=dir(q); vec2 m=vec2(dot(d,mX),dot(d,mY))/max(dot(d,mZ),.05)/mT; vec3 t=texture(M,m*.5+.5).rgb; return useMask*smoothstep(.3,.7,vec2(t.b,t.g-t.r));
  }
  vec3 shadowAt(vec2 q){ // x: shadow of something towards the bomb, y: surface faces the bomb, z: near enough to be sure
    vec3 d=dir(q); float f=dot(d,dZ); vec2 m=vec2(dot(d,dX),dot(d,dY))/max(f,.05)/dT; vec2 e=smoothstep(1.,.93,abs(m));
    return useSh*step(.1,f)*e.x*e.y*texture(D,m*.5+.5).rgb;
  }
  float plant(vec2 q){ // green against red and blue, averaged so single leaves do not flicker
    vec3 c=(cam(q)*2.+cam(q+vec2(.012,.006))+cam(q-vec2(.012,.006))+cam(q+vec2(-.007,.013)))/5.;
    float s=c.r+c.g+c.b; return smoothstep(.025,.11,(2.*c.g-c.r-c.b)/(s+.12))*smoothstep(-.012,.03,(c.g-c.b)/(s+.12))*smoothstep(.09,.24,s)*(1.-smoothstep(2.,2.5,s));
  }
  const float PI=3.14159265, TALL=2.2689; // the memory covers all round and 65 degrees up and down
  vec2 place(vec3 d){ return vec2(atan(d.x,d.y)/(2.*PI)+.5,asin(clamp(d.z,-1.,1.))/TALL+.5); }
  float plantFast(vec2 q){ vec3 c=(cam(q)+cam(q+vec2(.010,.011)))*.5; float s=c.r+c.g+c.b; return smoothstep(.025,.11,(2.*c.g-c.r-c.b)/(s+.12))*smoothstep(-.012,.03,(c.g-c.b)/(s+.12))*(1.-smoothstep(2.,2.5,s)); }
  float green(vec3 c){ float s=c.r+c.g+c.b; return smoothstep(.16,.34,s)*smoothstep(.05,.15,(2.*c.g-c.r-c.b)/(s+.12))*smoothstep(-.012,.03,(c.g-c.b)/(s+.12))*(1.-smoothstep(1.9,2.4,s)); }
  float plantNight(vec3 d){ float f=dot(d,pZ); if(f<.1) return 0.; vec2 m=vec2(dot(d,pX),dot(d,pY))/f/pT; if(max(abs(m.x),abs(m.y))>.95) return 0.; m=m*.5+.5; vec2 e=vec2(1./150.,0.); return green((texture(P,m).rgb*2.+texture(P,m+e).rgb+texture(P,m-e).rgb+texture(P,m+e.yx).rgb+texture(P,m-e.yx).rgb)/6.); }
  // a = sky, b = plant. What was seen a few times is kept for good, so nothing that turned black turns back
  vec2 known(vec2 q,bool fine){
    vec4 k=useMap>.5?textureLod(Q0,place(dir(q)),0.):vec4(0.); float s=min(k.a*4.,1.); vec2 l=k.rg;
    if(s<1.){ vec2 n=vec2(around(q).x,dark>.5?0.:fine?plant(q):plantFast(q)); l=mix(n,l,s); } return l;
  }
  vec3 knownShadow(vec2 q){ // shadow, faces the bomb, sure
    vec4 k=useMap>.5?textureLod(Q1,place(dir(q)),0.):vec4(0.); float s=min(k.a*4.,1.); return s<1.?mix(shadowAt(q),k.rgb,s):k.rgb;
  }
  void remember(){
    vec3 d; float el=(v.y*.5+.5-.5)*TALL, az=v.x*PI; d=vec3(sin(az)*cos(el),cos(az)*cos(el),sin(el));
    float f=dot(d,Z); if(f<.1) discard; vec2 q=vec2(dot(d,X),dot(d,Y))/f/tn; if(max(abs(q.x),abs(q.y))>.95) discard;
    vec2 who=around(q); if(who.y>.2) discard; // people walk away, so they are not remembered
    if(pass==1){ o=vec4(around(q).x,dark>.5?plantNight(d):plant(q),0.,.2); return; }
    float g=dot(d,dZ); if(g<.1) discard; vec2 m=vec2(dot(d,dX),dot(d,dY))/g/dT; if(max(abs(m.x),abs(m.y))>.92) discard;
    o=vec4(texture(D,m*.5+.5).rgb,.2);
  }
  void main(){
    if(pass>0){ remember(); return; }
    vec3 rd=dir(v), c=cam(v); vec2 w=vec2(atan(rd.x,rd.y),asin(rd.z)); // fixed to the world, not to the screen
    float me=around(v).y; vec2 kn=known(v,true); float sky=kn.x*(1.-me), fg=(1.-sky)*(1.-me), pl=kn.y*fg, L=dot(c,vec3(.3,.59,.11));
    float big=n(w*vec2(.47746,.55)), mid=n(w*vec2(2.06901,2.1)+.3), fine=n(w*vec2(7.32113,7.3)+.7);
    vec3 col=c;
    // plants dry out, turn brown, then black with ash
    vec3 dry=vec3(L*1.15,L*.80,L*.42), dead=vec3(.055,.048,.043)*(.5+L*1.6)+L*vec3(.12,.11,.10);
    dead=mix(dead,vec3(.40,.385,.37)*(.35+L*1.1),k2.w*smoothstep(.45,.75,mid)*.8);
    float s1=clamp(k1.x*(.7+.6*mid),0.,1.);
    col=mix(col,mix(dry,dead,smoothstep(.45,1.,s1)),pl*smoothstep(0.,.45,s1));
    // walls, ground and cars: soot in patches
    float ch=clamp(k1.y*1.5-(1.-(big*.6+mid*.4))*.55,0.,1.)*(1.-pl);
    vec3 soot=L*vec3(.30,.265,.24)*(.55+.75*fine)+vec3(.012);
    col=mix(col,soot,fg*ch*.9);
    col=mix(col,col*vec3(.82,.74,.66),fg*k1.y*.5);
    // the flash bleaches what it can see. Behind a pole, a railing or a car the surface keeps its old dark colour: the shadow stays
    vec3 sh=knownShadow(v); float shade=smoothstep(.36,.6,sh.x)*sh.z, hard=fg*(1.-pl);
    float seen=hard*sh.y*sh.z*print;
    vec3 grey=mix(vec3(L),c,.35), pale=pow(clamp(grey,0.,1.),vec3(.62))*vec3(1.06,1.0,.92)*(.9+.2*fine)+.05;
    col=mix(col,pale,seen*(1.-shade)*(.9-.3*ch));
    col=mix(col,grey*vec3(.27,.255,.25)+vec3(.01),seen*shade*.93);
    // glowing edges
    float crack=smoothstep(.055,.0,abs(fine-.5))*smoothstep(.45,.7,mid);
    col+=vec3(1.,.28,.05)*crack*fg*(pl*k1.z*1.1+(1.-pl)*k1.y*k1.z*.22);
    // the fireball lights the place
    float open=mix(1.,.12+1.25*sh.y*(1.-shade),useSh);
    col=mix(col,col*(1.+k1.w*open*vec3(1.9,1.25,.7))*mix(1.,.55,k1.w*shade*sh.y),fg);
    // flames: every plant below this point sends fire up here
    if(k1.z>.01){
      float f=0.; vec2 sway=(vec2(n(w*vec2(3.02394,3.)+vec2(0.,-time*.35)),n(w*vec2(3.02394,3.)+vec2(.5,-time*.3)))-.5);
      for(int i=0;i<5;i++){ float u=float(i)/4.; vec2 q=v-vec2(sway.x*.10*u,u*.17+.01); if(q.y<-1.) break; vec2 aq=known(q,false); float am=around(q).y;
        f=max(f,aq.y*(1.-aq.x)*(1.-am)*(1.-u*.92)); }
      float a1=n(vec2(w.x*7.00282+sway.y*.2,w.y*2.8-time*.6)), a2=n(vec2(w.x*17.02958+sway.x*.5,w.y*6.5-time*1.25)+.4), a3=n(vec2(w.x*32.94507,w.y*14.-time*2.)+.8);
      float patchy=smoothstep(.38,.62,n(w*vec2(1.27324,1.35)+vec2(.2,time*.012))+k1.z*.12);
      float h=f*patchy*(a1*.7+a2*.5+a3*.18)*1.42-.46+(k1.z-1.)*.35; h=clamp(h*1.5,0.,1.)*(.62+.38*smoothstep(.25,.7,a2));
      vec3 fire=vec3(.95,.23,.02)*smoothstep(0.,.35,h)+vec3(.25,.38,.05)*smoothstep(.25,.65,h)+vec3(.05,.34,.38)*smoothstep(.62,.95,h);
      col=col*(1.-.75*smoothstep(0.,.5,h))+fire*1.12*smoothstep(0.,.22,h);
      col+=vec3(1.,.36,.08)*fg*k1.z*.06*(.7+.3*sin(time*9.+big*20.));
    }
    // steam while the flash cooks the surface, smoke from fires, dust after the blast
    float drift=n(w*vec2(.95493,.6)+vec2(time*.012,-time*.05))*.6+n(w*vec2(2.22817,1.5)+vec2(-time*.02,-time*.09))*.4;
    float low=1.-smoothstep(-.05,.42,w.y), src=max(fg,low*.6);
    float amb=mix(1.,.30+.25*k1.z+.6*k1.w,dark);
    col=mix(col,vec3(.78,.76,.73)*amb,clamp(k2.z*src*smoothstep(.42,.75,drift)*.8,0.,1.));
    col=mix(col,vec3(.17,.155,.145)*amb,clamp(k2.y*(.25+.75*low)*smoothstep(.34,.74,drift),0.,.85));
    col=mix(col,vec3(.50,.415,.32)*amb*(.75+.4*drift),clamp(k2.x*(.55+.6*drift)*(.45+.55*max(low,fg)),0.,.95));
    col=mix(col,c*(1.+k1.w*.35),me*(1.-.35*k2.x)); // whoever takes a selfie stays as they are
    o=vec4(clamp(col,0.,1.),1.);
  }`;
  function create(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false }); if (!gl) return null;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('burn: ' + gl.getShaderInfoLog(x)); return x; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const U = {}, u = (n) => (U[n] ??= gl.getUniformLocation(pr, n));
    const tex = (i, wrap) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, x] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', wrap], ['WRAP_T', wrap]]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[x]); return t; };
    tex(0, 'CLAMP_TO_EDGE'); tex(1, 'CLAMP_TO_EDGE'); tex(2, 'REPEAT'); tex(3, 'CLAMP_TO_EDGE'); tex(6, 'CLAMP_TO_EDGE');
    // the memory of the surroundings: two pictures of everything round the person, see known() in the shader
    const MW = 3072, MH = 1088, maps = [4, 5].map((i) => { const t = tex(i, 'REPEAT'); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, MW, MH); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; });
    const wipe = () => { for (const m of maps) { gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); }; wipe();
    { // tiling cloud noise, evened out so that its values spread over 0..1
      const S = 256, d = new Float32Array(S * S), sm = (x) => x * x * (3 - 2 * x); let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (const [f, amp] of [[8, 0.5], [16, 0.27], [32, 0.14], [64, 0.09]]) { const g = Float32Array.from({ length: f * f }, rnd), q = (x, y) => g[(y % f) * f + (x % f)];
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = (x * f) / S, Y = (y * f) / S, xi = X | 0, yi = Y | 0, fx = sm(X - xi), fy = sm(Y - yi), p = q(xi, yi) + (q(xi + 1, yi) - q(xi, yi)) * fx, r = q(xi, yi + 1) + (q(xi + 1, yi + 1) - q(xi, yi + 1)) * fx; d[y * S + x] += amp * (p + (r - p) * fy); } }
      const b = new Uint8Array(S * S); for (let i = 0; i < b.length; i++) b[i] = Math.max(0, Math.min(255, ((d[i] - 0.5) * 2 + 0.5) * 255));
      gl.activeTexture(gl.TEXTURE2); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, b);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.uniform1i(u('C'), 0); gl.uniform1i(u('M'), 1); gl.uniform1i(u('N'), 2); gl.uniform1i(u('D'), 3); gl.uniform1i(u('Q0'), 4); gl.uniform1i(u('Q1'), 5); gl.uniform1i(u('P'), 6); let shadowOf = null;
    gl.viewport(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
    let sky0 = 0, sha0 = 0;
    const learn = (i) => { // blending: the more often a spot was seen, the less it changes, and after a few times not at all
      const m = maps[i - 1]; gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.viewport(0, 0, MW, MH); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.DST_ALPHA, gl.ONE, gl.ONE);
      gl.uniform1i(u('pass'), i); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, m.t); gl.uniform1i(u('pass'), 0); };
    return { lost: () => gl.isContextLost(), forget: wipe, draw(p) {
      const w = Math.min(p.maxW, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2.5))), h = Math.max(2, Math.round((w * canvas.clientHeight) / canvas.clientWidth));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, p.src);
      if (p.mask) { gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.mask); }
      const q = p.shadow; gl.uniform1f(u('useSh'), q ? 1 : 0); gl.uniform1f(u('print'), p.print);
      if (q) { if (shadowOf !== q.stamp) { gl.activeTexture(gl.TEXTURE3); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, q.cv); shadowOf = q.stamp; } gl.uniform3fv(u('dX'), q.x); gl.uniform3fv(u('dY'), q.y); gl.uniform3fv(u('dZ'), q.z); gl.uniform2fv(u('dT'), q.t); }
      for (const k of ['X', 'Y', 'Z', 'mX', 'mY', 'mZ']) gl.uniform3fv(u(k), p[k]);
      for (const k of ['uvk', 'tn', 'mT']) gl.uniform2fv(u(k), p[k]);
      gl.uniform4fv(u('k1'), p.k1); gl.uniform4fv(u('k2'), p.k2); gl.uniform1f(u('useMask'), p.mask ? 1 : 0); gl.uniform1f(u('time'), p.time);
      gl.uniform1f(u('useMap'), p.map ? 1 : 0); gl.uniform1f(u('dark'), p.night ? 1 : 0);
      if (p.map && p.steady) { if (p.mask && p.skyStamp !== sky0) { sky0 = p.skyStamp; if (p.night) { gl.activeTexture(gl.TEXTURE6); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.night.cv); for (const k of ['X', 'Y', 'Z']) gl.uniform3fv(u('p' + k), p.night.view[k.toLowerCase()]); gl.uniform2fv(u('pT'), p.night.view.t); } learn(1); } if (q && q.stamp !== sha0) { sha0 = q.stamp; learn(2); } }
      gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } };
  }
  /* How strong each effect is at this moment, from the heat and blast that reach this place.
     Rough limits in cal/cm2: leaves brown from about 4, dry plants catch fire from about 8, wood and paint char from about 12. */
  function strength(P, R, t, full) {
    const st = (a, b, x) => { x = P.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    if (t <= 0) return null;
    const total = full ? Math.max(R.total, 70) : R.total, psi = full ? Math.max(R.psi, 7) : R.psi, frac = P.heatFraction(R.W, t), H = total * frac;
    const suns = P.heatRate(R.W, t, total) / 0.0239, since = t - R.arrive, hit = since > 0;
    const blow = hit ? 1 - 0.8 * Math.exp(-((since / 2.5) ** 2)) : 1; // the blast wind tears the flames off for a moment
    const fire = st(7, 18, H) * (0.45 + 0.55 * st(0, 15, t)) * blow * Math.exp(-t / 9000);
    const dust = hit ? st(0.7, 6, psi) * st(0, 0.5, since) * (0.25 + 0.75 * Math.exp(-since / 90)) * Math.exp(-since / 2400) : 0;
    const k1 = [st(3, 13, H), st(9, 32, H) * 0.95, fire, P.clamp(Math.log2(1 + suns / 6) / 5, 0, 1) * 0.9];
    const k2 = [dust, st(0.05, 0.6, fire) * st(4, 90, t) * 0.75, st(5, 20, H) * Math.exp(-t / 6) * st(0, 0.4, t) * 0.6, st(60, 1800, t) * st(8, 20, H)];
    const print = st(3, 16, H); // stone and asphalt change colour in the flash
    return Math.max(...k1, ...k2) > 0.015 ? { k1, k2, print } : null;
  }
  root.Burn = { create, strength };
})(window);
