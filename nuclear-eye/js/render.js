/* NUCLEAR EYE: volumetric explosion, ray-marched in WebGL2 on a transparent canvas over the camera picture.
   Shader space: kilometres, origin on the ground at ground zero, x east, y north, z up. */
(function (root) {
  const VS = `#version 300 es
  in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;
  const FS = `#version 300 es
  precision highp float; precision highp sampler3D;
  in vec2 v; out vec4 o;
  uniform sampler3D N; uniform sampler2D M;
  uniform vec3 cam,X,Y,Z; uniform vec2 tn;
  uniform vec3 cap;      // R, H, centre height
  uniform vec4 stem;     // radius, top, strength, dust radius
  uniform vec4 st;       // morph, heat, roll, fade
  uniform vec4 fx;       // flash, glow, shock radius, shock strength
  uniform vec3 sun; uniform vec2 day; // light level, warmth
  uniform vec3 mX,mY,mZ; uniform vec2 mT; // where the camera pointed when the mask was made
  uniform vec3 mb,md; uniform vec4 mt; // meteor: burst point, where it comes from, (distance still to go, speed km/s, glow, seconds since the burst)
  uniform vec4 mk; // its look: colour (0 meteor, 1 torpedo, 2 rod, 3 slug), smoke, how many side by side, clock
  uniform vec4 mo; uniform vec4 mc; // the Moon: direction and angular radius; cracks, daylight, on, clock
  uniform float rotoOn, seed, film, floorZ; // floorZ: how far the dust continues below the horizon, behind the foreground
  float n3(vec3 p){ return texture(N,p).r; }
  float dens(vec3 p, bool fine){
    float r=length(p.xy), dcap=-1., R=cap.x, H=cap.y, cz=p.z-cap.z;
    vec2 dir = r>1e-5 ? p.xy/r : vec2(1.,0.);
    if(r<R*1.35 && abs(cz)<H*1.5){
      float e=length(vec2(r/R, cz/(cz>0.?H:mix(H,H*.62,st.x))));
      float r0=R*.6; float to=length(vec2((r-r0)/(R*.42), cz/(H*.8)));
      float dome=length(vec2(r/(R*.93),(cz+H*.12)/(H*1.08)));
      if(cz<-.12*H) dome+=(-.12*H-cz)/H*3.2;
      float s=mix(e,min(to,dome),st.x);
      // tail: the updraft still feeding the cloud from below
      float dn=-cz/H; if(dn>.3){ float rt=R*.34*max(0.,1.-(dn-.3)/1.15); s=min(s, mix(9., r/max(rt,.001)*.8+.12, st.x)); }
      float w=st.z, c=cos(w), sn=sin(w);
      vec2 q=vec2(r-r0,cz); q=vec2(c*q.x+sn*q.y,-sn*q.x+c*q.y);
      vec3 u=vec3(dir*(mix(r,r0+q.x,st.x)),mix(cz,q.y,st.x))/R;
      float k=n3(u*.42+seed)*.62;
      if(fine) k+=n3(u*1.25+seed*2.)*.3+n3(u*3.4)*.13; else k+=.215;
      dcap=(1.-s)+(k-.5)*mix(.35,1.5,st.x)-smoothstep(1.02,1.3,s)*.9*st.x;
      dcap*=1.25;
    }
    float ds=-1.;
    if(stem.z>.01 && p.z<stem.y){
      float g=max(p.z,0.)/max(cap.z,.001);
      float rs=stem.x*(1.+1.1*exp(-g*11.)+1.3*smoothstep(.55,1.05,g));
      vec3 u=vec3(p.xy/stem.x,(p.z/stem.x)*.45-st.z*.55);
      float k=n3(u*.13+seed)*.65+(fine? n3(u*.4)*.35:.175);
      ds=(1.-r/rs)*1.1+(k-.5)*1.5;
      ds=min(ds,(stem.y-p.z)/stem.x);
      ds*=smoothstep(0.,.35,stem.z);
    }
    float hd=stem.w*.13;
    if(stem.z>.01 && r<stem.w && p.z<hd*2.){
      vec3 u=vec3(p.xy-dir*st.z*stem.w*.05,p.z*1.6)/stem.w;
      float k=n3(u*.9+seed)*.6+(fine? n3(u*2.6)*.4:.2);
      ds=max(ds,(1.-length(vec2(r/stem.w,max(p.z,0.)/hd)))*.9+(k-.55)*1.2);
    }
    return max(dcap,ds*.9);
  }
  vec3 fire(float h){ // cooling gas, over-exposed when very hot
    return vec3(1.,.30,.06)*smoothstep(0.,.4,h)*1.25+vec3(.5,.62,.16)*smoothstep(.3,.75,h)*1.7+vec3(1.,1.2,1.5)*smoothstep(.7,1.2,h)*2.4;
  }
  void main(){
    vec3 rd=normalize(Z+X*v.x*tn.x+Y*v.y*tn.y);
    vec2 mv=vec2(dot(rd,mX),dot(rd,mY))/max(dot(rd,mZ),.05)/mT;
    float vis=mix(1.,smoothstep(.3,.7,texture(M,mv*.5+.5).r),rotoOn);
    vec3 col=vec3(0.); float T=1.;
    // bounding box of the cloud
    float B=max(cap.x*1.32,stem.w), top=cap.z+cap.y*1.45;
    vec3 lo=vec3(-B,-B,floorZ), hi=vec3(B,B,top), iv=1./(rd+vec3(1e-6));
    vec3 a=(lo-cam)*iv, b=(hi-cam)*iv, mn=min(a,b), mx=max(a,b);
    float t0=max(max(mn.x,mn.y),max(mn.z,0.)), t1=min(mx.x,min(mx.y,mx.z));
    if(t1>t0 && st.w>.01){
      const int S=60; float ds=(t1-t0)/float(S);
      float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
      float t=t0+ds*j, sg=11./cap.x; 
      vec3 amb=mix(vec3(.12,.115,.13),vec3(.50,.56,.66),day.x);
      vec3 key=mix(vec3(1.,.95,.86),vec3(1.,.55,.28),day.y)*day.x*1.15;
      for(int i=0;i<S;i++){
        vec3 p=cam+rd*t; float d=dens(p,true);
        if(d>0.){
          float e=1.-exp(-min(d*2.2,1.)*sg*ds*st.w);
          float l=dens(p+sun*cap.x*.22,false), l2=dens(p+sun*cap.x*.55,false);
          float sh=exp(-max(l,0.)*3.2-max(l2,0.)*1.6);
          float hgt=clamp(p.z/top,0.,1.);
          float inCap=smoothstep(.2,.6,p.z/max(cap.z,.001));
          vec3 alb=mix(vec3(.55,.45,.36),vec3(.97,.94,.91),inCap);
          float loc=mix(hgt,clamp((p.z-cap.z)/cap.y*.5+.5,0.,1.),inCap);
          vec3 c=alb*(amb*(.42+.75*loc)+key*sh*1.45+vec3(.30,.17,.08)*(1.-day.x)*(1.-loc)*.8); // at night the burning city lights it from below
          float core=clamp(1.-length(vec3(p.xy,p.z-cap.z)/vec3(cap.x,cap.x,cap.y)),0.,1.);
          // a cooling crust with hotter gas showing through the cracks
          float crk=n3(p/cap.x*1.05+vec3(0.,0.,-st.z*.4)+seed), cool=clamp(1.5-st.y*1.1,0.,1.);
          float ht=st.y*mix(1.,.35+core*1.1+d*.45,st.x)*mix(.25,1.,inCap)*mix(1.,.15+1.7*crk*crk+core*.8,max(cool,film*.55));
          ht*=mix(1.,.74,film);
          c*=1.-.55*clamp(st.y*2.,0.,1.)*cool; c+=fire(ht)*step(.02,st.y); c=1.-exp(-c*1.25);
          col+=T*e*c; T*=1.-e; if(T<.02) break;
        }
        t+=ds;
      }
    }
    float al=1.-T;
    // expanding shock shell
    if(fx.w>.001){
      vec3 oc=cam-vec3(0.,0.,stem.w*0.+cap.z); float bq=dot(oc,rd), cc=dot(oc,oc);
      float near=sqrt(max(cc-bq*bq,0.));
      float rim=smoothstep(fx.z*.86,fx.z*.995,near)*(1.-smoothstep(fx.z*.995,fx.z*1.006,near))*step(bq,0.);
      float ha=rim*fx.w*step(0.,cam.z+rd.z*-bq);
      col=mix(col,vec3(.95)*max(day.x,.12),ha*(1.-al)*1.); al+=ha*(1.-al);
    }
    if(mt.z>.0){ // the meteor: a burning head, a hot trail and the smoke it leaves
      vec3 tHot=mk.x<.5?vec3(1.,.62,.28):mk.x<1.5?vec3(1.,.26,.10):mk.x<2.5?vec3(1.,.70,.42):vec3(.62,.80,1.), tCore=mk.x<.5?vec3(1.,.95,.85):mk.x<1.5?vec3(1.,.72,.55):mk.x<2.5?vec3(1.,.93,.85):vec3(.95,.98,1.);
      vec3 side=normalize(cross(md,vec3(.3,.9,.1))), side2=cross(md,side); int cnt=int(mk.z+.5);
      for(int m=0;m<6;m++){ if(m>=cnt) break; float fm=float(m), an=fm*2.4; vec3 mbi=mb+(side*cos(an)+side2*sin(an))*sqrt(fm)*(mk.x>1.5&&mk.x<2.5?.02:.045)+md*(fm*.12)*step(.5,mk.x);
      vec3 w0=cam-mbi; float b1=dot(rd,md), d1=dot(rd,w0), e1=dot(md,w0), dn=max(1.-b1*b1,1e-5);
      float s=(e1-b1*d1)/dn, end=70./max(md.z,.12); s=clamp(s,mt.x,end); float q=max(b1*s-d1,0.);
      vec3 P=mbi+md*s, C=cam+rd*q; float far=max(length(P-cam),.05), hgt=max(P.z,0.), age=(s-mt.x)/mt.y+mt.w;
      float wob=(n3(P*.35+vec3(age*.006))-.5)*min(age*.012,1.2)+(n3(P*1.6)-.5)*min(age*.006,.3);
      float ds=length(C-P), px=far*tn.y*.0022, on=step(.0,q);
      float thick=clamp(1.-hgt/75.,0.,1.); thick*=thick; // the air gets denser on the way down
      float core=mt.z*.05+px*1.3, hot=exp(-age*(mk.x>2.5?.55:mk.x>.5?2.6:1.05))*(.25+.75*thick)*smoothstep(1.,.75,hgt/95.);
      float line=core/(ds+core), t2=on*step(mt.x,s);
      vec3 tr=(tHot*hot*pow(line,1.5)*3.4+tCore*hot*pow(line,4.)*7.)*t2;
      float wid=(mt.z*.11*(1.+age*.035)+px*2.)*(.7+.8*n3(P*.55+7.)), sm=(1.-smoothstep(wid*.12,wid,ds*(1.+wob*1.4)))*thick*1.7*(.55+.9*n3(P*.9+C*1.3-vec3(0.,0.,age*.01)))*(1.-exp(-age*1.2))*exp(-age/240.)*t2*step(.001,end-s);
      vec3 smc=mix(vec3(.06,.065,.08),mix(vec3(.93,.93,.95),vec3(1.,.72,.5),day.y),day.x)+vec3(1.,.4,.12)*exp(-age*.7);
      sm=clamp(sm*mk.y,0.,.93)*(1.-al); col+=smc*sm; al+=sm;
      if(mt.w<=0.){ vec3 hd=mbi+md*mt.x-cam; float hr=length(hd), a2=acos(clamp(dot(rd,hd/hr),-1.,1.)), lit=pow(clamp(1.-(mb.z+md.z*mt.x)/80.,0.,1.),2.);
        float sz=mt.z*.16/hr+.0028; float gl2=(pow(sz/(a2+sz),2.)*5.+pow(sz/(a2+sz),1.05)*.55)*(.25+lit*3.); vec3 gcol=mk.x<.5?vec3(1.,.93,.78):mk.x<1.5?vec3(1.,.40,.18):vec3(1.,.9,.78);
        if(mk.x>.5&&mk.x<1.5){ // torpedo: a pulsing star with slowly turning rays
          vec3 h0=hd/hr; vec2 o2=vec2(dot(rd,X)-dot(h0,X),dot(rd,Y)-dot(h0,Y)); float ph=atan(o2.y,o2.x), ry=pow(abs(cos(ph*3.+mk.w*2.3)),14.)+.6*pow(abs(cos(ph*2.-mk.w*3.1)),20.);
          gl2=gl2*(.55+.18*sin(mk.w*21.))+ry*pow(sz/(a2+sz),1.4)*1.5; tr+=vec3(1.,.9,.8)*pow(sz/(a2+sz),5.)*5.; }
        tr+=gcol*gl2; }
      tr=1.-exp(-tr); col=col+tr*(1.-col); al=clamp(max(al,max(tr.r,max(tr.g,tr.b))),0.,1.);
      }
    }
    if(mc.z>.5){ // the Moon at its true size
      float ca=dot(rd,mo.xyz), R=mo.w, far=atan(length(cross(rd,mo.xyz)),ca), pix=fwidth(far)*.9;
      if(far<R+pix*2.){
        // hit point on a ball of radius 1, seen from distance 1/sin(R)
        float dd=1./max(sin(min(R,1.5707)),1e-4), bb=ca*dd, disc=bb*bb-dd*dd+1.; float edge=R>1.5?1.:smoothstep(R+pix,R-pix,far); disc=max(disc,0.); vec3 hp=rd*(bb-sqrt(disc))-mo.xyz*dd, nn=normalize(hp);
        vec3 ux=normalize(cross(mo.xyz,vec3(0.,0.,1.)+vec3(1e-3))), uy=cross(ux,mo.xyz); vec3 q=vec3(dot(nn,ux),dot(nn,uy),dot(nn,-mo.xyz));
        float maria=smoothstep(.46,.62,n3(q*.42+vec3(.31,.12,.55))*.75+n3(q*1.1+.2)*.25), rough=n3(q*2.7), fine=n3(q*9.), tiny=n3(q*31.); if(R>.5) tiny=mix(tiny,n3(q*97.)*.6+n3(q*230.)*.4,smoothstep(.5,1.3,R)*.75);
        float cr=0.; for(int c=0;c<3;c++){ float f=c==0?3.1:c==1?7.3:17.; vec3 g=q*f+float(c)*5.3, id=floor(g), fr=fract(g)-.5; float hh=fract(sin(dot(id,vec3(12.99,78.2,37.7)))*43758.5); vec3 off=(vec3(fract(hh*7.),fract(hh*13.),fract(hh*29.))-.5)*.4; float rr=.12+.22*fract(hh*57.), l=length(fr-off)/rr; cr+=step(.35,hh)*(smoothstep(1.25,1.,l)*smoothstep(.72,1.,l)*.30-smoothstep(1.,.2,l)*.16)*(c==0?1.:c==1?.8:.6)*smoothstep(0.,.2,R*float(c*c)+.25); }
        float lit=smoothstep(-.10,.55,dot(nn,normalize(sun*.8-mo.xyz*.9)))*(.55+.45*q.z);
        float alb=(.80-.36*maria+(rough-.5)*.22+(fine-.5)*.16+(tiny-.5)*(.12+.30*smoothstep(.7,1.5,R))*smoothstep(.1,.6,R)+cr);
        vec3 moonc=vec3(1.,.97,.92)*alb*(lit*.98+.03);
        float w1=abs(n3(q*1.15+.7)*.86+n3(q*6.)*.10+n3(q*23.)*.04-.5), w2=abs(n3(q*3.3+.1)-.5); float ck=(smoothstep(.050*mc.x,.0,w1)+.7*smoothstep(.040*mc.x,.0,w2)*mc.x)*smoothstep(0.,.25,mc.x);
        moonc=mix(moonc,vec3(.05,.03,.03),clamp(ck*1.4,0.,.8)); moonc+=vec3(1.,.32,.06)*clamp(ck,0.,1.)*mc.x*(1.1+.5*sin(mc.w*3.+rough*20.));
        moonc=mix(moonc,vec3(1.,.38,.10),.55*smoothstep(1.25,1.5707,R)*(.6+.8*rough)); // the air between them starts to glow
        float day2=mc.y*(1.-smoothstep(.05,.6,R)), ma=edge*mix(1.,.45+.5*max(moonc.r,0.),day2); // by day the sky shines through the dark parts
        moonc=mix(moonc,moonc*.75+vec3(.30,.40,.55)*.45,day2);
        col=mix(col,moonc,ma*(1.-al*0.)); al=max(al,ma);
      }
      float halo=exp(-max(far-R,0.)*mix(26.,5.,smoothstep(0.,1.,R)))*.22*(1.-mc.y*.7)*step(R,far); col+=vec3(.8,.85,1.)*halo*(1.-al); al=max(al,halo*.6);
    }
    col*=vis; al*=vis;
    // glow around the burst and whole-frame flash
    vec3 c0=normalize(vec3(0.,0.,cap.z)-cam); float ang=acos(clamp(dot(c0,rd),-1.,1.));
    float sz=cap.x/length(vec3(0.,0.,cap.z)-cam);
    float g=fx.y*mix(1.,.45,film)*(exp(-pow(ang/(sz*1.5+.02),1.)*.9)*.9+.05/(ang*ang*12.+.12));
    vec3 gc=mix(vec3(1.,.42,.14),vec3(1.,.96,.9),clamp(st.y,0.,1.));
    vec3 gl=1.-exp(-gc*g*mix(.6,1.,vis)*1.25); col=col+gl*(1.-col);
    al=clamp(al+g*.25,0.,1.);
    // filmed through a dark filter: the surroundings go dark instead of the picture going white
    float dk=film*fx.x*.8; al=al+(1.-al)*dk;
    float f=fx.x*(1.-film)*(.35+.65*smoothstep(1.9,.2,ang)); 
    col=mix(col,vec3(1.,.985,.95),f); al=mix(al,1.,f);
    o=vec4(min(col,vec3(1.)),al);
  }`;

  function noiseTexture(gl) {
    const S = 64, out = new Uint8Array(S * S * S);
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const oct = [[8, 0.55], [16, 0.3], [32, 0.15]].map(([f, a]) => ({ f, a, g: Float32Array.from({ length: f * f * f }, rnd) }));
    const sm = (x) => x * x * (3 - 2 * x);
    let i = 0;
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = 0;
      for (const { f, a, g } of oct) {
        const k = f / S, X = x * k, Y = y * k, Z = z * k, xi = X | 0, yi = Y | 0, zi = Z | 0;
        const fx = sm(X - xi), fy = sm(Y - yi), fz = sm(Z - zi);
        const q = (a1, b1, c1) => g[((c1 % f) * f + (b1 % f)) * f + (a1 % f)];
        const l = (p, r, t) => p + (r - p) * t;
        v += a * l(l(l(q(xi, yi, zi), q(xi + 1, yi, zi), fx), l(q(xi, yi + 1, zi), q(xi + 1, yi + 1, zi), fx), fy),
          l(l(q(xi, yi, zi + 1), q(xi + 1, yi, zi + 1), fx), l(q(xi, yi + 1, zi + 1), q(xi + 1, yi + 1, zi + 1), fx), fy), fz);
      }
      out[i++] = Math.max(0, Math.min(255, ((v - 0.5) * 1.9 + 0.5) * 255));
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, S, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, out);
    for (const [k, val] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'REPEAT'], ['WRAP_T', 'REPEAT'], ['WRAP_R', 'REPEAT']]) gl.texParameteri(gl.TEXTURE_3D, gl['TEXTURE_' + k], gl[val]);
    return t;
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const U = {}; const u = (n) => (U[n] ??= gl.getUniformLocation(pr, n));
    gl.activeTexture(gl.TEXTURE0); noiseTexture(gl);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, val] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[val]);
    gl.uniform1i(u('N'), 0); gl.uniform1i(u('M'), 1);
    gl.viewport(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); // make the phone prepare the shader now, not at detonation
    let scale = 0.5, slow = 0, fast = 0;
    return {
      draw(p, dt) { // p: numbers prepared by app.js
        // keep it smooth on weaker phones by changing the render size
        if (dt > 0.045) { if (++slow > 12 && scale > 0.2) { scale *= 0.85; slow = 0; } fast = 0; }
        else if (dt < 0.022) { if (++fast > 90 && scale < 0.75) { scale *= 1.12; fast = 0; } slow = 0; }
        const w = Math.max(2, Math.round(canvas.clientWidth * (p?.sharp ? 1.1 : scale) * Math.min(devicePixelRatio, 2) * 0.8)), h = Math.max(2, Math.round(canvas.clientHeight * (p?.sharp ? 1.1 : scale) * Math.min(devicePixelRatio, 2) * 0.8));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (!p) return;
        if (p.mask) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.mask); }
        for (const k of ['cam', 'X', 'Y', 'Z', 'cap', 'sun', 'mX', 'mY', 'mZ']) gl.uniform3fv(u(k), p[k]);
        for (const k of ['stem', 'st', 'fx']) gl.uniform4fv(u(k), p[k]);
        gl.uniform4fv(u('mt'), p.mt || [0, 1, 0, 0]); gl.uniform4fv(u('mk'), p.mk || [0, 1, 1, 0]); gl.uniform4fv(u('mo'), p.mo || [0, 0, 1, 0.01]); gl.uniform4fv(u('mc'), p.mc || [0, 0, 0, 0]); gl.uniform3fv(u('mb'), p.mb || [0, 0, 0]); gl.uniform3fv(u('md'), p.md || [0, 0, 1]);
        gl.uniform2fv(u('tn'), p.tn); gl.uniform2fv(u('mT'), p.mT); gl.uniform2fv(u('day'), p.day);
        gl.uniform1f(u('rotoOn'), p.mask ? p.roto : 0); gl.uniform1f(u('seed'), 0.37); gl.uniform1f(u('film'), p.film); gl.uniform1f(u('floorZ'), p.floorZ);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }
  root.Render = { create };
})(window);
