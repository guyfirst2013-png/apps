/* NUCLEAR EYE: volumetric explosion, ray-marched in WebGL2 on a transparent canvas over the camera picture.
   Shader space: kilometres, origin on the ground at ground zero, x east, y north, z up. */
(function (root) {
  const VS = `#version 300 es
  in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;
  const FS = `#version 300 es
  //DEFS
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
  uniform float raw; // 1: only the cloud, for a plate
  uniform sampler2D A0,A1; uniform vec3 aX0,aY0,aZ0,aX1,aY1,aZ1; uniform vec4 aT0,aT1; uniform float aK; // plates: direction, half size and middle as tangents, how far from the first to the second
  vec4 plate(sampler2D S,vec3 d,vec3 x,vec3 y,vec3 z,vec4 t){ float f=dot(d,z); if(f<.05) return vec4(0.); vec2 q=(vec2(dot(d,x),dot(d,y))/f-t.zw)/t.xy; vec2 e=smoothstep(1.,.97,abs(q)); return texture(S,q*.5+.5)*e.x*e.y; }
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
    ds-=smoothstep(.72,1.,r/max(stem.w,1e-4))*1.6*step(stem.x*2.6,r); // the skirt of dust thins out instead of ending at a wall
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
#ifndef MARCH
    { vec4 p0=plate(A0,rd,aX0,aY0,aZ0,aT0), p1=plate(A1,rd,aX1,aY1,aZ1,aT1), pm=mix(p0,p1,aK); col=pm.rgb; T=1.-pm.a; }
#else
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
          c*=1.-.55*clamp(st.y*2.,0.,1.)*cool; c+=fire(ht)*step(.02,st.y); c+=vec3(3.4,2.9,2.1)*(1.-film)*smoothstep(.62,1.05,st.y)*mix(.35,1.,inCap); /* to the bare eye the young fireball is blinding white */ c=1.-exp(-c*1.25);
          col+=T*e*c; T*=1.-e; if(T<.02) break;
        }
        t+=ds;
      }
    }
#endif
    float al=1.-T;
    if(raw>.5){ o=vec4(col,al); return; }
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
      sm*=smoothstep(1.2,3.5,length(C-cam)/max(wid,1e-4))*smoothstep(.015,.12,dn); sm=clamp(sm*mk.y,0.,.93)*(1.-al); col+=smc*sm; al+=sm;
      if(mt.w<=0.){ vec3 hd=mbi+md*mt.x-cam; float hr=length(hd), a2=acos(clamp(dot(rd,hd/hr),-1.,1.)), lit=pow(clamp(1.-(mb.z+md.z*mt.x)/80.,0.,1.),2.);
        float sz=mt.z*.16/hr+.0028; float gl2=(pow(sz/(a2+sz),2.)*5.+pow(sz/(a2+sz),1.05)*.55)*(.25+lit*3.); vec3 gcol=mk.x<.5?vec3(1.,.93,.78):mk.x<1.5?vec3(1.,.40,.18):vec3(1.,.9,.78);
        if(mk.x>.5&&mk.x<1.5){ // torpedo: a pulsing star with slowly turning rays
          vec3 h0=hd/hr; vec2 o2=vec2(dot(rd,X)-dot(h0,X),dot(rd,Y)-dot(h0,Y)); float ph=atan(o2.y,o2.x), ry=pow(abs(cos(ph*3.+mk.w*2.3)),14.)+.6*pow(abs(cos(ph*2.-mk.w*3.1)),20.);
          gl2=gl2*(.55+.18*sin(mk.w*21.))+ry*pow(sz/(a2+sz),1.4)*1.5; tr+=vec3(1.,.9,.8)*pow(sz/(a2+sz),5.)*5.; }
        tr+=gcol*gl2; }
      tr=1.-exp(-tr); col=col+tr*(1.-col); al=clamp(max(al,max(tr.r,max(tr.g,tr.b))),0.,1.);
      }
    }
#ifdef MARCH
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
#endif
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

  /* Water that comes ashore. Around the person, in metres: x right of north... east, y north, z up from the street. */
  const SEA = `#version 300 es
  precision highp float; precision highp sampler3D; in vec2 v; out vec4 o;
  uniform sampler3D N; uniform sampler2D M; uniform vec3 X,Y,Z,mX,mY,mZ; uniform vec2 tn,mT,g; uniform vec4 w; // front distance, depth behind it, eye height, clock
  uniform float useNear,scale,light; uniform vec3 glow;
  float n3(vec3 p){ return texture(N,p).r; }
  float fb(vec3 p,float far){ float a=n3(p)*.55, k=.55; float f1=smoothstep(900.,120.,far), f2=smoothstep(220.,25.,far), f3=smoothstep(60.,6.,far);
    a+=f1*.25*n3(p*3.1+.37); k+=f1*.25; a+=f2*.14*n3(p*9.7+.71); k+=f2*.14; a+=f3*.10*n3(p*29.+.13); k+=f3*.10; return a/k; }
  float top(vec2 p){ vec2 c=vec2(-g.y,g.x); float al=dot(p,c), bend=(n3(vec3(al*.0009,.3,w.w*.004))-.5)*min(w.y*7.,260.)+(n3(vec3(al*.006,.6,w.w*.012))-.5)*min(w.y*1.2,40.);
    float s=dot(p,g)-w.x+bend; if(s<0.) return -1e5; float H=w.y, far=length(p);
    float h=H*smoothstep(-.12*H,H*.7+1.,s)*(1.+.30*exp(-s/(H*3.+6.)));
    return h+(n3(vec3(p*.0035,w.w*.03))-.5)*(.6+H*.18)+(n3(vec3(p*.016,w.w*.07))-.5)*(.4+H*.05)*smoothstep(1500.,200.,far)+(n3(vec3(p*.07,w.w*.16))-.5)*.35*smoothstep(200.,20.,far); }
  float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  void main(){
    vec3 rd=normalize(Z+X*v.x*tn.x+Y*v.y*tn.y); vec3 e=vec3(0.,0.,w.z);
    if(w.x<0. && top(vec2(0.))>w.z){ // under water: murk, light from above, a few bubbles
      float up=clamp(rd.z*.5+.5,0.,1.), c=n3(vec3(rd.xy*.16/max(abs(rd.z)+.35,.35),w.w*.03)), c2=n3(vec3(rd.xy*.5/max(abs(rd.z)+.35,.35),w.w*.05+.4)), b=0.;
      for(int i=0;i<3;i++){ float q=float(i), S=5.+q*4.; vec2 u=v*vec2(1.,tn.y/tn.x)*S+vec2(q*7.3,-w.w*(.7+q*.35)); u.x+=sin(u.y*.9+q)*.18; vec2 id=floor(u), f=fract(u)-.5; float k=h1(id+q*31.); if(k>.80){ vec2 o2=vec2(h1(id+3.),h1(id+9.))-.5; float R=.05+.11*h1(id+17.), d=length(f-o2*.6); b+=(smoothstep(R,R*.75,d)*.18+smoothstep(R*.28,0.,abs(d-R*.85))*.35)*(1.-q*.22); } }
      float silt=n3(vec3(rd*.5+vec3(0.,0.,w.w*.015)));
      vec3 col=mix(vec3(.012,.030,.030),vec3(.13,.24,.20),up*up)*light*(.6+.8*silt)+vec3(.20,.32,.27)*smoothstep(.52,.75,c*.6+c2*.4)*up*up*light+b*.5*light*vec3(.7,.9,.85); o=vec4(col*.95,.95); return; }
    float t=.5, hit=-1., pt=0.; for(int i=0;i<90;i++){ vec3 p=e+rd*t; float tp=top(p.xy); if(p.z<tp){ hit=t; break; } if(p.z<-12.) break; pt=t; t*=1.085; t+=.12; if(t>9000.||(rd.z>.0&&p.z>w.y*1.8+3.)) break; }
    if(hit<0.){ o=vec4(0.); return; }
    float a=pt,b=hit; for(int i=0;i<8;i++){ float m=.5*(a+b); vec3 p=e+rd*m; if(p.z<top(p.xy)) b=m; else a=m; }
    vec3 p=e+rd*b; float q=max(b*.01,.25); vec3 nn=normalize(vec3(top(p.xy-vec2(q,0.))-top(p.xy+vec2(q,0.)),top(p.xy-vec2(0.,q))-top(p.xy+vec2(0.,q)),2.*q)); if(nn.z<.05) nn=normalize(vec3(-g,.4));
    vec2 c=vec2(-g.y,g.x); float al=dot(p.xy,c), s=dot(p.xy,g)-w.x, H=w.y, hi=clamp(p.z/H,0.,1.3), K=.028/pow(max(H,3.)/10.,.6), fr=pow(clamp(1.+dot(rd,nn),0.,1.),4.);
    float face=1.-smoothstep(H*.9+4.,H*2.5+18.,s); // the steep front
    float streak=fb(vec3(al*K,p.z*K*.35+w.w*.05,s*K*.3),b), boil=fb(vec3(p.xy*K*.9,p.z*K-w.w*.07),b);
    float foam=face*(smoothstep(.50,.68,streak)*.55+smoothstep(.78,1.08,hi+(boil-.5)*.9)*.95+smoothstep(.34,.0,hi+(boil-.5)*.7)*.75)+(1.-face)*smoothstep(.56,.74,boil)*.55; foam=clamp(foam,0.,1.); float fine=fb(vec3(al*.22,p.z*.06+w.w*.12,s*.08),b)*.6+fb(vec3(al*.9,p.z*.3+w.w*.5,s*.3),b)*.4, close=smoothstep(260.,30.,b); foam=clamp(foam+close*face*smoothstep(.50,.66,fine)*.7,0.,1.); boil=mix(boil,fine,close*.6);
    vec3 deep=mix(vec3(.13,.115,.085),vec3(.075,.13,.125),smoothstep(6.,60.,H)), sky=mix(vec3(.06,.07,.10),vec3(.62,.70,.78),light)+glow*.5;
    float sh=.45+.55*clamp(nn.z*.6+hi*.5,0.,1.); vec3 col=deep*(light*1.1+.08)*(.6+.8*boil)*sh+sky*(.06+.5*fr)*(1.-foam)*(1.-.6*face)+vec3(.80,.81,.77)*foam*(light*.80+.10)*(.55+.45*boil/.55)*sh+glow*foam*.25; col=mix(col,sky*.9,1.-exp(-b/3500.));
    float A=.98; if(useNear>.5){ vec2 m=vec2(dot(rd,mX),dot(rd,mY))/max(dot(rd,mZ),.05)/mT; float nr=dot(texture(M,clamp(m*.5+.5,0.,1.)).rg,useNear>1.5?vec2(0.,1.):vec2(1.,0.)); nr*=nr; A*=1.-smoothstep(.75,1.35,nr*b/scale); }
    o=vec4(col*A,A); }`;
  /* Rocks on ballistic paths, drawn as points: xyz in km like the cloud, w the size in metres. */
  const RVS = `#version 300 es
  in vec4 p; in vec2 q; uniform vec3 cam,X,Y,Z; uniform vec2 tn; uniform float H; out vec2 k; out vec3 rd; out float dist; flat out float id; void main(){ id=fract(p.w*917.31); vec3 d=p.xyz-cam; float z=dot(d,Z); dist=length(d); rd=d/dist; k=q; if(z<.0005){ gl_Position=vec4(2.,2.,2.,1.); return; } gl_Position=vec4(dot(d,X)/z/tn.x,dot(d,Y)/z/tn.y,0.,1.); gl_PointSize=clamp(p.w/1000./z/tn.y*.5*H,q.x>.5?1.5:2.2,400.); }`;
  const RFS = `#version 300 es
  precision highp float; in vec2 k; in vec3 rd; in float dist; flat in float id; uniform vec3 mX,mY,mZ; uniform vec2 mT; uniform sampler2D M; uniform float rotoOn,light; out vec4 o;
  void main(){ vec2 c=gl_PointCoord*2.-1.; float r=length(c); vec2 mv=vec2(dot(rd,mX),dot(rd,mY))/max(dot(rd,mZ),.05)/mT; float vis=mix(1.,smoothstep(.3,.7,texture(M,mv*.5+.5).r),rotoOn*smoothstep(.04,.12,dist));
    if(k.x>.5){ float a=smoothstep(1.,.0,r)*.42*k.y*vis; o=vec4(mix(vec3(.16,.15,.14),vec3(.72,.70,.67),light)*a,a); return; }
    float e=-1.; vec2 fn=vec2(0.); for(int i=0;i<8;i++){ float q=float(i), an=(q+.7*fract(sin(q*12.7+id*311.)*437.5))*.7854+id*6.28; vec2 m=vec2(cos(an),sin(an)); float dd=dot(c,m)/(.66+.26*fract(sin(q*78.2+id*97.)*913.7)); if(dd>e){ e=dd; fn=m; } } // a chipped stone: eight flat sides
    float a=smoothstep(1.,.93,e)*vis, flat_=step(e,.52+.2*id); vec2 nn=fn*(1.-flat_*.75); float sh=clamp(.5-nn.y*.42+nn.x*.12+flat_*.06,0.,1.), gr=fract(sin(dot(floor(c*9.),vec2(12.9,78.2))+id*50.)*4375.8); vec3 col=mix(vec3(.30,.26,.22),vec3(.42,.37,.32),id)*(.85+.3*gr)*(.14+sh*(.2+.95*light))+vec3(1.,.36,.08)*k.y*.55*smoothstep(.2,.9,r); o=vec4(col*a,a); }`;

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
    const build = (defs) => { const q = gl.createProgram(); gl.attachShader(q, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(q, sh(gl.FRAGMENT_SHADER, FS.replace('//DEFS', defs))); gl.bindAttribLocation(q, 0, 'a'); gl.linkProgram(q); if (!gl.getProgramParameter(q, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(q)); const L = {}; return { q, u: (n) => (L[n] ??= gl.getUniformLocation(q, n)) }; };
    const full = build('#define MARCH'), light = build(''), pr = full.q; gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = 0; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const u = full.u;
    gl.activeTexture(gl.TEXTURE0); noiseTexture(gl);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, val] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[val]);
    for (const k of [light, full]) { gl.useProgram(k.q); for (const [n, i] of [['N', 0], ['M', 1], ['A0', 3], ['A1', 4]]) gl.uniform1i(k.u(n), i); gl.viewport(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); // make the phone prepare the shader now, not at detonation
    const more = (vs, fs) => { const q = gl.createProgram(); gl.attachShader(q, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(q, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(q, 0, vs === VS ? 'a' : 'p'); if (vs !== VS) gl.bindAttribLocation(q, 1, 'q'); gl.linkProgram(q); if (!gl.getProgramParameter(q, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(q)); const L = {}; return { q, u: (n) => (L[n] ??= gl.getUniformLocation(q, n)) }; };
    const quad = gl.getParameter(gl.ARRAY_BUFFER_BINDING), cloudVao = gl.createVertexArray(); gl.bindVertexArray(cloudVao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    let sea = null, rocks = null, nearTex = null;
    function drawSea(p) {
      sea ??= more(VS, SEA); const u = sea.u; gl.useProgram(sea.q); gl.activeTexture(gl.TEXTURE2); if (!nearTex) { nearTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, nearTex); for (const [k, val] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[val]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
      const s = p.sea; if (s.near) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.near.cv); gl.uniform3fv(u('mX'), s.near.x); gl.uniform3fv(u('mY'), s.near.y); gl.uniform3fv(u('mZ'), s.near.z); gl.uniform2fv(u('mT'), s.near.t); }
      gl.uniform1i(u('N'), 0); gl.uniform1i(u('M'), 2); for (const k of ['X', 'Y', 'Z']) gl.uniform3fv(u(k), p[k]); gl.uniform2fv(u('tn'), p.tn); gl.uniform2fv(u('g'), s.g); gl.uniform4fv(u('w'), s.w); gl.uniform1f(u('useNear'), s.near ? s.near.ch || 1 : 0); gl.uniform1f(u('scale'), s.scale); gl.uniform1f(u('light'), s.light); gl.uniform3fv(u('glow'), s.glow);
      gl.bindVertexArray(cloudVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function drawRocks(p, h) {
      if (!rocks) { rocks = more(RVS, RFS); rocks.vao = gl.createVertexArray(); rocks.buf = gl.createBuffer(); gl.bindVertexArray(rocks.vao); gl.bindBuffer(gl.ARRAY_BUFFER, rocks.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16); }
      const u = rocks.u; gl.useProgram(rocks.q); gl.bindVertexArray(rocks.vao); gl.bindBuffer(gl.ARRAY_BUFFER, rocks.buf); gl.bufferData(gl.ARRAY_BUFFER, p.rocks, gl.STREAM_DRAW);
      for (const k of ['cam', 'X', 'Y', 'Z', 'mX', 'mY', 'mZ']) gl.uniform3fv(u(k), p[k]); gl.uniform2fv(u('tn'), p.tn); gl.uniform2fv(u('mT'), p.mT); gl.uniform1i(u('M'), 1); gl.uniform1f(u('H'), h); gl.uniform1f(u('rotoOn'), p.mask ? 1 : 0); gl.uniform1f(u('light'), p.day[0]); gl.drawArrays(gl.POINTS, 0, p.rocks.length / 6);
    }
    const setup = (k, p) => {
      const u = k.u; gl.useProgram(k.q);
      for (const n of ['cam', 'X', 'Y', 'Z', 'cap', 'sun', 'mX', 'mY', 'mZ']) gl.uniform3fv(u(n), p[n]);
      for (const n of ['stem', 'st', 'fx']) gl.uniform4fv(u(n), p[n]);
      gl.uniform4fv(u('mt'), p.mt || [0, 1, 0, 0]); gl.uniform4fv(u('mk'), p.mk || [0, 1, 1, 0]); gl.uniform4fv(u('mo'), p.mo || [0, 0, 1, 0.01]); gl.uniform4fv(u('mc'), p.mc || [0, 0, 0, 0]); gl.uniform3fv(u('mb'), p.mb || [0, 0, 0]); gl.uniform3fv(u('md'), p.md || [0, 0, 1]);
      gl.uniform2fv(u('tn'), p.tn); gl.uniform2fv(u('mT'), p.mT); gl.uniform2fv(u('day'), p.day);
      gl.uniform1f(u('rotoOn'), p.mask ? p.roto : 0); gl.uniform1f(u('seed'), 0.37); gl.uniform1f(u('film'), p.film); gl.uniform1f(u('floorZ'), p.floorZ); gl.uniform1f(u('raw'), 0);
    };
    /* Plates: the cloud is the expensive part, so it is not calculated anew for every picture. It is painted onto a still that hangs in space at the right place and size,
       a few lines at a time. Every camera picture only looks at the last two stills, one fading into the next, and weaves them in behind houses and people. */
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const Pl = { s: [0, 1, 2].map(() => ({ t: null, f: null, w: 0, h: 0, ok: false })), job: null, row: 0, parts: 5, px: 240000, from: null, to: null, since: 0, took: 160, made: 0 };
    function room(s, w, h) {
      if (!s.t) { s.t = gl.createTexture(); s.f = gl.createFramebuffer(); } if (s.w === w && s.h === h) return; s.w = w; s.h = h; gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, s.t);
      for (const [k, val] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[val]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.t, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
    }
    function frameFor(p) { // the smallest window in space that holds the whole cloud. null: it is all around us
      const B = Math.max(p.cap[0] * 1.32, p.stem[3]), top = p.cap[2] + p.cap[1] * 1.45, mid = [-p.cam[0], -p.cam[1], Math.max(0, (top * 0.5 - p.cam[2]))], z = unit(mid), x = unit(cross(z, [0, 0, 1])), y = cross(x, z); let a = 9, b = -9, c = 9, d = -9;
      for (const e of [-B, B]) for (const n of [-B, B]) for (const h of [p.floorZ, 0, top]) { const q = [e - p.cam[0], n - p.cam[1], h - p.cam[2]], f = dot(q, z); if (f < Math.hypot(...q) * 0.3) return null; const u = dot(q, x) / f, v = dot(q, y) / f; a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
      if (b - a > 4 || d - c > 4) return null; return { X: x, Y: y, Z: z, T: [(b - a) / 2, (d - c) / 2, (a + b) / 2, (c + d) / 2] };
    }
    function paint(p, now, dt) { // returns false when plates do not fit this moment
      const jump = p.still && Pl.key !== p.key, W = frameFor(p); if (!W) { Pl.to = Pl.from = Pl.job = null; return false; }
      if (dt > 0.05) { if (++Pl.slow > 8) { Pl.slow = 0; if (Pl.parts < 10) Pl.parts++; else Pl.px = Math.max(70000, Pl.px * 0.85); } Pl.quick = 0; } else if (dt < 0.038) { if (++Pl.quick > 60) { Pl.quick = 0; if (Pl.px < 240000) Pl.px = Math.min(240000, Pl.px * 1.15); else if (Pl.parts > 3) Pl.parts--; } Pl.slow = 0; }
      if (p.still && Pl.key === p.key && Pl.to && !Pl.job && Pl.to.key === p.key && Pl.to.fine) return true; // nothing moves, nothing to do
      const fresh = jump || !Pl.to; if (fresh) Pl.job = null; Pl.key = p.key;
      if (!Pl.job) {
        const s = Pl.s.find((q) => q !== Pl.from && q !== Pl.to), dens = Math.min(Math.sqrt((fresh ? Pl.px * 0.35 : Pl.px) / (4 * W.T[0] * W.T[1])), 1.15 * canvas.clientWidth / 2 / p.tn[0]), w = Math.max(16, Math.ceil(W.T[0] * 2 * dens / 32) * 32), h = Math.max(16, Math.ceil(W.T[1] * 2 * dens / 32) * 32); room(s, w, h);
        Pl.job = { s, p: { ...p, fx: [0, 0, 0, 0], X: W.X, Y: W.Y, Z: W.Z, mask: null }, W, at: now, key: p.key, fine: !fresh }; Pl.row = 0;
      }
      const j = Pl.job, n = fresh ? 1 : Pl.parts, y0 = Math.floor(j.s.h * Pl.row / n), y1 = Math.min(j.s.h, Math.floor(j.s.h * (Pl.row + 1) / n)); gl.bindVertexArray(cloudVao); setup(full, j.p);
      // a window that is not centred: shift the middle into the viewing direction
      gl.uniform3fv(full.u('Z'), [0, 1, 2].map((i) => j.W.Z[i] + j.W.X[i] * j.W.T[2] + j.W.Y[i] * j.W.T[3])); gl.uniform2fv(full.u('tn'), [j.W.T[0], j.W.T[1]]); gl.uniform1f(full.u('raw'), 1);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, j.s.f); gl.viewport(0, 0, j.s.w, j.s.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, j.s.w, y1 - y0); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (++Pl.row >= n) { Object.assign(j.s, { X: j.W.X, Y: j.W.Y, Z: j.W.Z, T: j.W.T, key: j.key, fine: j.fine }); Pl.from = fresh ? j.s : Pl.to; Pl.to = j.s; Pl.took = Math.min(700, Math.max(30, now - (Pl.since || now - 160))); Pl.since = now; Pl.job = null; Pl.made++; }
      return !!Pl.to;
    }
    function hang(now) {
      const u = light.u, k = Pl.from === Pl.to ? 1 : Math.min(1, (now - Pl.since) / Pl.took);
      [Pl.from, Pl.to].forEach((s, i) => { gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D, s.t); gl.uniform3fv(u('aX' + i), s.X); gl.uniform3fv(u('aY' + i), s.Y); gl.uniform3fv(u('aZ' + i), s.Z); gl.uniform4fv(u('aT' + i), s.T); }); gl.uniform1f(u('aK'), k);
    }
    let scale = 0.5, slow = 0, fast = 0, empty = false; Pl.slow = Pl.quick = 0;
    return {
      get empty() { return empty; }, plates: Pl,
      draw(p, dt) { // p: numbers prepared by app.js
        if (!p) { if (!empty) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); empty = true; } Pl.from = Pl.to = Pl.job = null; return; }
        empty = false; const now = performance.now(), plates = p.plates && paint(p, now, dt); if (!p.plates) Pl.from = Pl.to = Pl.job = null;
        // what has to be calculated for every picture (the flash, water, the Moon) gets a smaller picture on weaker phones
        if (!plates || p.sea) { if (dt > 0.05) { if (++slow > 8 && scale > (p.sea || p.rocks ? 0.34 : 0.2)) { scale *= 0.85; slow = 0; } fast = 0; } else if (dt < 0.038) { if (++fast > 60 && scale < 0.75) { scale *= 1.12; fast = 0; } slow = 0; } }
        const k = (p.sharp ? 1.1 : plates && !p.sea ? 0.8 : scale) * Math.min(devicePixelRatio, 2) * 0.8, w = Math.max(2, Math.round(canvas.clientWidth * k)), h = Math.max(2, Math.round(canvas.clientHeight * k));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND); gl.bindVertexArray(cloudVao);
        gl.activeTexture(gl.TEXTURE1); if (p.mask) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.mask); }
        setup(plates ? light : full, p); if (plates) hang(now);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (p.rocks || p.sea) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (p.rocks) drawRocks(p, h); if (p.sea) drawSea(p); gl.disable(gl.BLEND); }
      },
    };
  }
  root.Render = { create };
})(window);
