/**
 * One small fragment program per rarity (board 129, owner 2026-12-23): a rarity is a material, not a border.
 * Each is `vec3 mat_(vec2 p, X x)`: p the pixel, x.u the same in hundreds, x.e the distance to the outline, x.s how far
 * along it, x.q how strong the material may be here (quiet behind text), x.l the light, x.lit how lit this pixel is,
 * x.a / x.r from the picture's centre, x.op how far the opening has poured. The rest lives in material-core.mjs.
 */
/* eslint-disable max-len */
const M = {};
/* Rust eats the plate and the frame has gaps. Nothing moves. */
M.rusted = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.7);
  float n=fbm(x.u*1.5+3.), f=fbm(x.u*7.); float k=smoothstep(.46,.60,n);
  vec3 r=mix(vec3(.17,.085,.045),vec3(.46,.25,.12),f); r*=.7+.6*x.lit;
  c=mix(c,r,k*(.12+.55*x.q)*x.op);
  c-=.10*smoothstep(.03,.0,abs(n-.46))*x.q;
  vec2 d=mat2(.9,.43,-.43,.9)*x.u; c+=.16*smoothstep(.965,1.,vn(vec2(d.x*.7,d.y*46.)))*x.q;
  float gap=smoothstep(.36,.42,vn(vec2(x.s*.022,2.)));
  c=mix(c,mix(uC,vec3(.5,.29,.16),n),ln(x.e-1.,2.)*gap*.85); return c; }`;
/* Brushed steel: the light runs along the grain, following the pointer. */
M.polished = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.62);
  float b=vn(vec2(x.u.x*1.1,p.y*.75))*.55+vn(vec2(x.u.x*2.7,p.y*1.6))*.45;
  c+=uC*(b-.5)*.20*x.q; c+=uC*gs(p.x-x.l.x,95.)*(.05+.20*b)*x.q*x.op;
  c=mix(c,uC,ln(x.e-.5,1.)*(.5+.4*x.lit)); return c; }`;
/* Leaf veins grow from the bottom corner; daylight through leaves on the header. */
M.verdant = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.85);
  vec2 w=x.u+.35*vec2(fbm(x.u*1.3),fbm(x.u*1.3+9.)); vec4 v=vor(w*2.1,.9),v2=vor(w*6.3,.9);
  float a=length(vec2(p.x,uR.y-p.y)),b=length(vec2(uR.x-p.x,p.y));
  float rg=max(smoothstep(230.,20.,a),smoothstep(250.,30.,b)); rg*=smoothstep(0.,1.,uOpen*2.2-min(a,b)/200.);
  float vein=smoothstep(.055,.0,v.x), fine=smoothstep(.06,.0,v2.x)*.35;
  float flow=.55+.45*sin(min(a,b)*.045-uT*1.1);
  c+=uC*(vein*flow+fine)*rg*.36;
  float d=smoothstep(.50,.72,fbm(x.u*1.5+vec2(uT*.035,-uT*.02))); c+=mix(uC,vec3(.86,1.,.55),.45)*d*.24*x.q*x.op;
  c+=uC*x.lit*.10; c=mix(c,uC,ln(x.e-.5,1.)*.8);
  c+=uC*gs(x.e,7.)*rg*.4; return c; }`;
/* Engraved like a banknote: fine woven lines that catch the light. */
M.superior = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.85); float l=0.;
  for(int i=0;i<15;i++){ float k=float(i)/14.; float y=mix(-20.,uHead+30.,.5)+(k-.5)*60.+sin(p.x*.017+k*5.2+uT*.05)*(26.+34.*k)+sin(p.x*.041-k*7.)*13.*(1.-k);
    l+=ln((p.y-y)*.8,1.)*.55; }
  float sh=gs(p.x+p.y*.6-x.l.x-x.l.y*.6,85.);
  c+=mix(uC,vec3(.85,1.,.97),.3)*l*(.17+.62*sh)*x.q*x.op;
  float foot=uR.y-p.y; float m=0.; for(int i=0;i<5;i++){ float k=float(i); m+=ln(foot-16.-k*3.-sin(p.x*.06+k*1.2566)*7.,1.); } c+=uC*m*.13*smoothstep(0.,60.,p.x)*smoothstep(uR.x,uR.x-60.,p.x);
  c=mix(c,uC,ln(x.e-.5,1.)*.85); c+=uC*ln(x.e-4.5,1.)*.40; c+=uC*sh*gs(x.e,2.)*.6; return c; }`;
/* A cut gem: flat facets, each lit by its own angle to the light. */
M.crystalline = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.9);
  vec4 v=vor(x.u*vec2(2.0,2.3)+1.7,.95); vec2 h=h22(v.zw+3.)*2.-1.; vec3 n=normalize(vec3(h*.85,1.));
  vec3 L=normalize(vec3(x.l-p+vec2(cos(uT*.35),sin(uT*.35))*26.,95.)); float s=pow(max(dot(n,L),0.),7.);
  float in1=smoothstep(0.,1.,uOpen*2.4-h2(v.zw)*1.2);
  float f=(.10+.95*s)*in1; vec3 k=mix(uC*.55,mix(uC,vec3(.86,.96,1.),.6),s);
  c=mix(c,k*f+c*.35,x.q*.62);
  c+=mix(uC,vec3(1.),.4)*smoothstep(.035,.0,v.x)*(.10+.65*s)*x.q*in1;
  c=mix(c,uC,ln(x.e-.5,1.)*.85);
  float uI=uMode==0?6.:4.; vec2 q=cq(p); float br=step(max(q.x,q.y),uMode==0?24.:13.)*(ln(q.x-uI,2.)*step(uI-1.,q.y)+ln(q.y-uI,2.)*step(uI-1.,q.x));
  c=mix(c,mix(uC,vec3(1.),.35),clamp(br,0.,1.)); return c; }`;
/* Raw magic: threads of energy folding through each other. */
M.arcane = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,1.); float t=uT*.07;
  vec2 q=vec2(fbm(x.u*.9+t),fbm(x.u*.9+vec2(5.2,1.3)-t)); vec2 w=vec2(fbm(x.u*1.1+2.6*q+t),fbm(x.u*1.1+2.6*q+8.3));
  float f=fbm(x.u*1.2+2.2*w), r=1.-abs(2.*fbm(x.u*1.3+2.4*w-t)-1.);
  float th=pow(r,9.); float in1=x.op;
  c+=mix(vec3(.30,.10,.62),uC,f)*pow(f,1.6)*1.15*x.q*in1;
  c+=mix(uC,vec3(1.,.80,1.),.55)*th*(.42+.5*x.lit)*x.q*in1;
  c=mix(c,uC,ln(x.e-.5,1.)*.9); c+=uC*ln(x.e-4.5,1.)*.55; c+=uC*gs(x.e-2.,5.)*(.10+.5*pow(vn(vec2(x.s*.02,uT*.5)),4.)); return c; }`;
/* Poured gold: folds of molten metal, gold dust, a light running round the frame. */
M.gilded = `float hg(vec2 u,float t){ vec2 q=vec2(vn(u*1.1+t),vn(u*1.1+vec2(4.7,1.9)-t)); vec2 w=u*vec2(.95,1.25)+1.5*q; return vn(w)*.62+vn(w*2.1+q+t)*.28+vn(w*4.3+2.)*.07; }
  vec3 gr(float k){ k=fract(k); vec3 a=vec3(.12,.05,.01),b=vec3(.55,.30,.05),d=vec3(1.,.72,.20),e=vec3(1.,.96,.80); return k<.30?mix(a,b,smoothstep(0.,.30,k)):k<.55?mix(b,d,smoothstep(.30,.55,k)):k<.66?mix(d,e,smoothstep(.55,.64,k)):k<.76?mix(e,d,smoothstep(.66,.76,k)):mix(d,a,smoothstep(.76,1.,k)); }
  vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.85); float t=uT*.06; float H=hg(x.u,t); vec2 g=vec2(hg(x.u+vec2(.02,0.),t)-H,hg(x.u+vec2(0.,.02),t)-H)/.02;
  vec2 L=(x.l-p)/uR.x; float k=g.y*.62+g.x*.30+H*1.1+dot(L,vec2(.22,.30)); vec3 m=gr(k); m*=.62+.62*x.lit;
  float cov=smoothstep(.30,.56,H+.34*smoothstep(300.,40.,x.r)); c=mix(c,m,cov*x.q*.92*x.op);
  c+=vec3(1.,.70,.25)*smoothstep(.10,.0,abs(H+.34*smoothstep(300.,40.,x.r)-.36))*.22*x.q*x.op;
  vec2 d=x.u*9.; vec2 i=floor(d); vec2 h=h22(i); float tw=pow(.5+.5*sin(uT*1.3+h.x*40.),6.); float sz=length(fract(d)-.2-.6*h);
  c+=vec3(1.,.84,.45)*smoothstep(.11,.0,sz)*step(.80,h.y)*tw*(.35+.65*x.q)*.95;
  c=mix(c,uC,ln(x.e-1.,2.)*.72); c+=uC*ln(x.e-5.5,1.)*.40;
  float P=2.*(uR.x+uR.y); float run=runr(x.s,mod(uT*150.,P),240.); c+=vec3(1.,.95,.78)*run*gs(x.e-1.,2.2)*1.1+uC*run*gs(x.e,13.)*.32; return c; }`;
/* A bronze tablet: carved signs wake up one by one round the edge. */
M.ancient = `float gl(vec2 f,vec2 id){ float s=0.; float a=h2(id),b=h2(id+3.1),k=h2(id+7.7),m=h2(id+11.); f-=.5; f.x*=a>.5?1.:-1.;
  s=max(s,ln(f.x*22.,2.6)*step(abs(f.y),.36)); if(b>.35) s=max(s,ln((f.y-f.x*.8+.1)*18.,2.6)*step(0.,f.x)*step(f.x,.28)); if(k>.4) s=max(s,ln((f.y+f.x*.8-.12)*18.,2.6)*step(0.,f.x)*step(f.x,.28));
  if(m>.55) s=max(s,ln((f.y+f.x-.24)*18.,2.6)*step(f.x,0.)*step(-.26,f.x)); if(a<.3) s=max(s,ln((length(f-vec2(.12,-.12))-.12)*20.,2.6)); return s; }
  float ht(vec2 p){ return fbm(p/34.)*.8+vn(p/3.2)*.10; }
  vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.75);
  float H=ht(p); vec2 g=vec2(ht(p+vec2(1.5,0))-H,ht(p+vec2(0,1.5))-H); vec2 L=normalize(x.l-p+.01);
  float rl=dot(g,-L)*6.; vec3 st=mix(vec3(.16,.105,.062),vec3(.50,.335,.19),H+.12); float vg=smoothstep(.50,.64,fbm(x.u*1.7+8.)); st=mix(st,vec3(.16,.42,.36),vg*.62);
  st*=1.+rl*1.7; st*=.52+.75*x.lit; c=mix(c,st,x.q*.80);
  vec2 G=(p-vec2(8.,20.))/30.; vec2 id=floor(G); float inh=step(20.,p.y)*step(p.y,20.+30.*floor((uHead-24.)/30.));
  float big=gl(fract(G),id+40.)*inh*x.q; float wk=pow(.5+.5*sin(uT*.5+h2(id+40.)*30.),10.); c*=1.-big*.45; c+=uC*big*(.10+.50*wk+.45*x.lit)*x.op;
  float bw=uMode==0?15.:7.; float b=step(uMode==0?3.:2.,x.e)*step(x.e,bw); c=mix(c,vec3(.075,.052,.035),b*.86);
  float P=2.*(uR.x+uR.y),n=floor(P/(uMode==0?13.:11.)),ss=x.s/P*n; vec2 f=vec2(fract(ss),(x.e-(uMode==0?3.:2.))/(bw-(uMode==0?3.:2.))); vec2 i2=vec2(floor(ss),9.);
  vec2 q=cq(p); float cr=step(bw,max(q.x,q.y)); float s=gl(f,i2)*b*cr; float at=mod(uT*70.,P); float wake=runr(x.s,at,230.); float born=smoothstep(0.,.25,uOpen*1.5-x.s/P);
  c+=mix(uC*.42,vec3(1.,.80,.46),wake)*s*(.55+1.1*wake)*born; c=mix(c,uC,(ln(x.e-1.,2.)+ln(x.e-bw-.5,1.))*.72);
  float co=(1.-cr)*step(max(q.x,q.y),bw-2.)*step(uMode==0?5.:3.,min(q.x,q.y)); c=mix(c,uC*.9,co*.8); return c; }`;
/* Black opal: thin sheets of colour that turn as the light moves. */
M.opaline = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.42,.36,.66),.75); float t=uT*.05; vec2 k=(x.l-vec2(uR.x*.5,60.))*.0013;
  vec2 w=vec2(fbm(x.u*.8+t),fbm(x.u*.8+6.-t)); vec4 v=vor(x.u*1.9+w*1.5,.95); vec4 v2=vor(x.u*4.6+w*2.,.95);
  float hu=fbm(x.u*.65+w*1.1)*2.2+h2(v.zw)*.42+h2(v2.zw)*.16+k.x*1.6+k.y+uT*.03;
  float fl=smoothstep(.22,.85,.5+.5*sin(h2(v.zw)*30.+uT*.4+dot(k,vec2(9.,6.))))*(.45+.55*h2(v2.zw)); float body=smoothstep(.30,.62,fbm(x.u*1.1+w+3.));
  vec3 col=iri(hu); col=mix(col*col*1.25,vec3(1.),.10);
  c=mix(c,vec3(.06,.05,.13),x.q*.55); c+=col*(fl*body*1.15+.10)*x.q*x.op; c+=iri(hu+.2)*pow(body,3.)*.16*x.q;
  c+=vec3(1.)*pow(gs(p.x*.8+p.y-x.l.x*.8-x.l.y,34.),1.)*.13*x.q;
  vec3 fr=mix(iri(x.s*.0021-uT*.07+k.x*2.),vec3(1.),.25); c=mix(c,fr,ln(x.e-1.,2.)*.95); c+=fr*gs(x.e,9.)*.18; return c; }`;
/* A rose window: stained glass around the picture, lit from behind. */
M.hallowed = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.9); float r=x.r,a=atan(x.a.y,x.a.x)+PI/12.;
  float ring=r<62.?0.:r<92.?1.:r<136.?2.:r<196.?3.:r<270.?4.:5.; float n=ring<1.5?12.:ring<2.5?12.:ring<3.5?24.:24.; if(mod(ring,2.)>.5) a+=PI/n;
  float ca=a/(2.*PI)*n; float id=mod(floor(ca),n),fa=fract(ca)-.5; float r0=ring<.5?0.:ring<1.5?62.:ring<2.5?92.:ring<3.5?136.:ring<4.5?196.:270.; float r1=ring<.5?62.:ring<1.5?92.:ring<2.5?136.:ring<3.5?196.:ring<4.5?270.:380.;
  float arc=fa*2.*PI/n*r; float lead=min(abs((.5-abs(fa))*2.*PI/n*r),min(r-r0,r1-r));
  float pet=(r-r0)/(r1-r0); float tip=length(vec2(arc,(pet-.55)*(r1-r0)*.62))-(r1-r0)*.27; if(ring>1.5) lead=min(lead,abs(tip));
  float h=h1(id*3.7+ring*17.+(tip<0.?91.:0.)); vec3 gl=h<.34?uC:h<.55?vec3(.55,.28,.86):h<.74?vec3(1.,.66,.36):h<.88?vec3(.98,.34,.42):vec3(.96,.84,.90);
  float back=.40+.60*fbm(x.u*1.3+uT*.06+h*4.); back*=.55+.9*x.lit; float on=smoothstep(0.,1.,uOpen*2.6-ring*.32-h*.3);
  float far=smoothstep(330.,120.,r); vec3 g=gl*back*1.15*on; g*=.82+.3*vn(p*.5);
  g*=smoothstep(.8,2.4,lead); c=mix(c,g+vec3(.02,.01,.025),x.q*far*.78);
  vec2 q=cq(p); float dia=q.x+q.y; c=mix(c,uC,ln(x.e-.5,1.)*.85); c+=uC*ln(x.e-4.5,1.)*.35; c=mix(c,uC,1.-smoothstep(uMode==0?13.:7.,uMode==0?14.:8.,dia)); c+=vec3(1.,.9,.96)*ln((dia-(uMode==0?18.:11.))*.7,1.)*.6*step(dia,30.); return c; }`;
/* Damascus steel still hot from the forge. */
M.molten = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.52,.40,.36),.72);
  vec2 w=vec2(fbm(x.u*.7),fbm(x.u*.7+4.)); float h=fbm(x.u*vec2(.55,1.)+1.9*w); float a=h*74.; float l=.5+.5*sin(a); float bev=cos(a);
  vec3 st=mix(vec3(.085,.085,.10),vec3(.47,.45,.45),smoothstep(.25,.9,l)); st*=.55+.70*x.lit+.22*bev; c=mix(c,st,x.q*.74*x.op);
  float he=smoothstep(uHead+30.,-30.,p.y)*0.+smoothstep(150.,0.,length(vec2(p.x-uR.x,p.y-uHead)*vec2(.55,1.)))*.8; he*=.68+.32*fbm(x.u*2.+uT*.25);
  float cool=1.+1.9*exp(-uOpen*1.5); he*=cool; vec3 hot=mix(uC,vec3(1.,.90,.55),clamp(l*he*.8,0.,1.));
  c+=hot*pow(l,2.5)*he*.80; float ft=smoothstep(46.,0.,uR.y-p.y); c+=uC*ft*ft*(.35+.25*fbm(vec2(p.x*.02,uT*.35)));
  for(int i=0;i<11;i++){ float k=float(i); float sp=.055+.05*h1(k); float f=fract(uT*sp+h1(k+9.)); vec2 e=vec2(uR.x*h1(k+3.)+sin(f*9.+k)*13.,uR.y*(1.02-f*.9)); float d=length(p-e); float br=smoothstep(0.,.08,f)*smoothstep(1.,.25,f); c+=mix(uC,vec3(1.,.86,.5),.5)*(smoothstep(1.7,.6,d)+gs(d,6.)*.30)*br; }
  c=mix(c,mix(vec3(.42,.38,.38),uC,.45),ln(x.e-1.,2.)*.95); vec2 q=cq(p); float R1=length(q-(uMode==0?9.:5.))*(uMode==0?1.:1.7); c=mix(c,vec3(.10,.08,.08),1.-smoothstep(4.,5.,R1)); c=mix(c,vec3(.80,.72,.68)*(.7+.05*(q.x-q.y)),1.-smoothstep(3.,4.,R1)); return c; }`;
/* Something is trying to get out: glowing cracks spread from the corners and breathe. */
M.cursed = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.17,.23,.07),.75); c=mix(c,vec3(.035,.045,.03),x.q*.62);
  vec2 w=x.u+.16*vec2(fbm(x.u*4.)-.5,fbm(x.u*4.+5.)-.5)*2.; vec4 v=vor(w*1.75,1.),v2=vor(w*4.6+3.,1.);
  float a=length(p-vec2(uR.x,0.)),b=length(p-vec2(0.,uR.y)); float d=min(a*.86,b*1.35); float br=.5+.5*sin(uT*1.05);
  float rg=max(smoothstep(250.+22.*br,40.,a),smoothstep(120.+14.*br,20.,b)*.8)*smoothstep(0.,1.,uOpen*2.-d/240.); rg=max(rg*mix(.42,1.,smoothstep(.13,.7,x.q)),x.lit*.5*x.q);
  float wd=.022+.05*rg; float cr=smoothstep(wd,wd*.2,v.x); float gl=exp(-v.x*13.); float fi=smoothstep(.035,.0,v2.x)*step(.45,h2(v2.zw));
  float pl=.55+.45*sin(d*.035-uT*1.5); vec3 hot=mix(uC,vec3(.96,1.,.72),.55);
  c+=hot*cr*rg*(.55+.75*pl); c+=uC*gl*rg*(.20+.22*pl); c+=uC*fi*rg*.34; c-=.05*(1.-x.q)*0.;
  float sm=fbm(x.u*1.2+vec2(0.,uT*.10)); c+=uC*.10*smoothstep(.5,.85,sm)*x.q;
  float er=vn(vec2(x.s*.055,3.))*5.; c=mix(c,uC,ln(x.e-1.-er*.5,1.6)*(.40+.5*rg)); c=mix(c,S0*.4,step(x.e,er*.5-.4)); return c; }`;
/* Black. Only what the light touches can be seen: hidden signs and a ring. */
M.veiled = `float gl(vec2 f,float i){ f-=.5; float a=h1(i),b=h1(i+3.),k=h1(i+7.); f.x*=a>.5?1.:-1.; float s=ln(f.x*20.,2.4)*step(abs(f.y),.34); if(b>.4) s=max(s,ln((f.y-f.x)*16.,2.4)*step(0.,f.x)*step(f.x,.3)); if(k>.4) s=max(s,ln((f.y+f.x*.6-.2)*16.,2.4)*step(0.,f.x)*step(f.x,.3)); if(a<.4) s=max(s,ln((length(f)-.24)*18.,2.4)); return s; }
  vec3 mat_(vec2 p,X x){ vec3 c=mix(vec3(.050,.054,.068),vec3(.016,.018,.024),smoothstep(0.,.6,p.y/uR.y));
  float sm=fbm(x.u*.9+vec2(uT*.03,uT*.05)+fbm(x.u*1.4-uT*.03)); c+=uC*.13*smoothstep(.42,.85,sm)*mix(.45,1.,x.q);
  float L=gs(length(p-x.l),105.)*x.op; vec2 cc=vec2(uR.x*.5,uR.y*.42); vec2 d=p-cc; float r=length(d),a=atan(d.y,d.x)+uT*.03;
  float s=ln(r-150.,1.)+ln(r-124.,1.)+ln(r-70.,1.)*.7; float n=28.; float ca=a/(2.*PI)*n; vec2 f=vec2(fract(ca),(r-128.)/18.); if(f.y>0.&&f.y<1.) s=max(s,gl(f,mod(floor(ca),n)));
  for(int i=0;i<7;i++){ float b=float(i)*.8976+uT*.03; vec2 A=70.*vec2(cos(b),sin(b)),B=70.*vec2(cos(b+2.6928),sin(b+2.6928)); s=max(s,ln(seg(d,A,B),1.)*.8); } s=max(s,ln(r-22.,1.)); s=max(s,ln(length(d*vec2(1.,2.1))-20.,1.6)*.7);
  c+=uC*s*L*.62; c+=uC*L*.055; float ed=ln(x.e-.5,1.); c=mix(c,uC,ed*(.20+.75*gs(length(p-x.l),190.)+.22*pow(vn(vec2(x.s*.012,uT*.25)),3.))); return c; }`;
/* Wild magic out of phase: two colours that never line up. */
M.chaotic = `float pt(vec2 p){ vec2 a=vec2(uR.x*.78+34.*sin(uT*.23),52.+22.*cos(uT*.31)),b=vec2(uR.x*.40+46.*cos(uT*.19),-30.+30.*sin(uT*.27)); return smoothstep(.10,.75,sin(length(p-a)*.23-uT*.5)*sin(length(p-b)*.21+uT*.4)); }
  vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.42,.12,.52),.8); vec3 A=vec3(1.,.22,.82),B=vec3(.10,.92,1.);
  float bh=7.+floor(h1(floor(p.y/38.))*17.); float bd=floor(p.y/bh); float tk=floor(uT*5.); float on=step(.90,h2(vec2(bd,tk)))+2.*exp(-uOpen*3.5)*step(.45,h2(vec2(bd,tk+4.))); float sh=(h2(vec2(bd,tk+9.))-.5)*60.*on;
  vec2 q=p+vec2(sh,0.); float sp=5.+9.*x.lit+abs(sh)*.35; float a=pt(q-vec2(sp,0.)),b=pt(q+vec2(sp,1.5));
  c=mix(c,vec3(.05,.03,.09),x.q*.5); c+=(A*a+B*b)*.42*x.q*x.op; c+=vec3(1.)*a*b*.10*x.q; c+=(A+B)*.10*on*step(1.,abs(sh))*x.q;
  float fs=(h1(floor(x.s/46.)+tk*.0)-.5); float jg=step(.72,h1(floor(x.s/46.)+floor(uT*1.6)))*5.; float e1=ln(x.e-1.-jg*.5,1.5),e2=ln(x.e-3.5+jg*.3,1.5);
  c=mix(c,A,e1*.92); c=mix(c,B,e2*.80); return c; }`;
/* A window to the night sky: depth, drifting nebula, a constellation. */
M.astral = `vec3 st(vec2 p,float sc,float th,vec2 of){ vec2 g=(p+of)/sc,i=floor(g); vec2 h=h22(i+sc); float d=length(fract(g)-.15-.7*h)*sc; float m=step(th,h2(i+5.+sc)); float tw=.55+.45*sin(uT*(.6+h.x*1.6)+h.y*30.); return mix(vec3(.72,.82,1.),vec3(1.,.90,.78),h.x)*m*(smoothstep(1.35,.35,d)+gs(d,3.6)*.22)*tw; }
  vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.95); vec2 k=(x.l-uR*.5)*.03; float t=uT*.025;
  vec2 w=vec2(fbm(x.u*.8+t),fbm(x.u*.8+3.-t)); float n=fbm(x.u*.95+1.9*w-k*.012), m=fbm(x.u*1.7+1.4*w+7.);
  vec3 nb=mix(vec3(.07,.10,.42),vec3(.42,.24,.95),smoothstep(.35,.68,n)); nb=mix(nb,vec3(.95,.42,.78),smoothstep(.52,.80,m)*.62); nb=mix(nb,vec3(.30,.80,1.),smoothstep(.62,.85,n*m*2.4)*.4);
  c=mix(c,vec3(.018,.022,.075),x.q*.6); c+=nb*pow(smoothstep(.24,.82,n),1.5)*1.25*x.q*x.op;
  float dim=.40+.60*x.q; c+=(st(p,15.,.62,k*.5)*.55+st(p,27.,.60,k*1.4)*.85+st(p,58.,.55,k*3.)*1.3)*dim*x.op;
  vec2 o=k*-1.2; vec2 P[6]=vec2[6](vec2(.30,.60),vec2(.41,.80),vec2(.50,.52),vec2(.61,.70),vec2(.56,.98),vec2(.69,.90)); float l=0.,pt=0.; vec2 S=vec2(uR.x,uHead);
  l=max(l,ln(seg(p,P[0]*S+o,P[1]*S+o),1.)); l=max(l,ln(seg(p,P[1]*S+o,P[2]*S+o),1.)); l=max(l,ln(seg(p,P[2]*S+o,P[3]*S+o),1.)); l=max(l,ln(seg(p,P[3]*S+o,P[4]*S+o),1.)); l=max(l,ln(seg(p,P[3]*S+o,P[5]*S+o),1.));
  for(int i=0;i<6;i++){ float d=length(p-P[i]*S-o); pt=max(pt,smoothstep(2.2,1.,d)+gs(d,7.)*.35); } float dr=smoothstep(.2,1.,uOpen); c+=vec3(.70,.80,1.)*(l*.20+pt*.75)*dr;
  c=mix(c,uC,ln(x.e-.5,1.)*.9); c+=uC*gs(x.e,8.)*.30; return c; }`;
/* Light comes down from above; a halo stands behind the picture. */
M.celestial = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,1.05); vec2 s=vec2(uR.x*.80+(x.l.x-uR.x*.5)*.05,-70.); vec2 d=p-s; float a=atan(d.x,d.y),r=length(d);
  float ry=vn(vec2(a*9.+uT*.05,1.))*.55+vn(vec2(a*23.-uT*.07,5.))*.45; ry=smoothstep(.34,.86,ry); float fall=exp(-r/210.)*1.9*smoothstep(0.,1.,uOpen*2.-r/500.);
  vec3 L=mix(vec3(1.,.95,.80),uC,smoothstep(60.,330.,r)); c+=L*ry*fall*(.10+.74*x.q); c+=L*exp(-r/110.)*.40;
  float cl=fbm(x.u*vec2(.9,1.8)+vec2(uT*.03,0.)); float bk=smoothstep(uHead-46.,uHead-4.,p.y)*smoothstep(uHead+54.,uHead+2.,p.y); c+=vec3(.80,.94,1.)*smoothstep(.40,.80,cl)*bk*.26*x.op;
  float hl=x.r-57.; float on=smoothstep(.15,.8,uOpen); c+=vec3(1.,.94,.76)*(ln(hl,1.5)*.95+gs(hl,6.)*.40)*on; float tk=step(.5,fract(atan(x.a.y,x.a.x)/(2.*PI)*48.+uT*.04)); c+=vec3(1.,.94,.76)*ln(x.r-65.,4.)*tk*.42*on;
  for(int i=0;i<12;i++){ float k=float(i); float f=fract(uT*(.02+.02*h1(k))+h1(k+4.)); vec2 e=vec2(uR.x*h1(k+2.)+sin(uT*.3+k)*8.,uR.y*(f)); float q=length(p-e); c+=vec3(1.,.97,.86)*(smoothstep(1.5,.4,q)*.7+gs(q,5.)*.14)*smoothstep(0.,.1,f)*smoothstep(.75,.3,f); }
  c=mix(c,mix(uC,vec3(1.),.35),ln(x.e-.5,1.)*.95); c+=mix(uC,vec3(1.),.5)*ln(x.e-3.5,1.)*.5*smoothstep(uR.y,0.,p.y); c+=uC*gs(x.e,8.)*.22; return c; }`;
/* It is alive. Every heartbeat pushes through the veins from the picture outwards. */
M.bloodbound = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.55,.03,.07),1.); c=mix(c,vec3(.075,.008,.018),x.q*.55); float T=1.55; float b=fract(uT/T)*T;
  float B=exp(-b*7.)+.75*exp(-max(b-.30,0.)*7.)*step(.30,b); vec2 n=normalize(x.a+.01); vec2 u=x.u*(1.-.012*B)+n*(-.03*B);
  vec2 w=vec2(fbm(u*1.3),fbm(u*1.3+4.)); float v=1.-abs(2.*fbm(u*1.05+1.5*w)-1.), v2=1.-abs(2.*fbm(u*2.6+1.3*w+3.)-1.); float V=smoothstep(.925,.995,v), F=smoothstep(.93,.995,v2)*.5;
  float wv=0.; wv+=gs(x.r-b*430.,60.)*exp(-b*1.2); if(b>.30) wv+=.7*gs(x.r-(b-.30)*430.,50.)*exp(-(b-.3)*1.2); wv+=gs(x.r+0.,1.)*0.;
  float far=mix(.55,1.,smoothstep(420.,60.,x.r))*x.op; vec3 hot=mix(uC,vec3(1.,.72,.52),.45);
  c+=uC*(V*.62+F*.34)*far*mix(.24,1.,x.q); c+=hot*(V+F)*wv*1.15*mix(.26,1.,x.q); c+=uC*fbm(u*1.8+w)*.16*x.q*(1.+B*.8); c+=uC*gs(x.r,95.)*(.16+.34*B);
  c=mix(c,uC*.55,ln(x.e-1.,2.)*.9); float P=2.*(uR.x+uR.y); float r1=runr(x.s,mod(uT*120.,P),150.)+runr(x.s,mod(uT*120.+P*.5,P),150.); c+=hot*r1*gs(x.e-1.,2.)*1.1+uC*r1*gs(x.e,12.)*.35; c+=uC*ln(x.e-5.5,1.)*(.25+.6*B); return c; }`;
/* Outside of time: the only pale card. An ivory plate with a gold orrery that carries on into the dark. */
M.eternal = `vec3 mat_(vec2 p,X x){ float cut=uMode==1?uR.y*.36:uMode==2?-60.:uHead; float up=1.-smoothstep(cut-.5,cut+.5,p.y);
  float v=rid(x.u*vec2(.8,1.1)+.9*fbm(x.u*.9)); float vn1=smoothstep(.80,.93,v); vec3 iv=mix(vec3(.80,.755,.67),vec3(.965,.945,.895),fbm(x.u*1.3+2.)*.75+.30); iv=mix(iv,vec3(.70,.60,.44),vn1*.42);
  iv+=vec3(.10,.09,.06)*x.lit; iv*=.90+.12*smoothstep(0.,uR.x,p.x);
  vec3 dk=ground(p,uC,.42); vec3 G=vec3(.66,.47,.17), GL=vec3(.93,.76,.42); float s=0.,pl=0.; float r=x.r,a=atan(x.a.y,x.a.x);
  float R[5]=float[5](60.,88.,126.,176.,240.); for(int i=0;i<5;i++){ float k=float(i),sp=(mod(k,2.)<.5?1.:-1.)*.32/(1.+k*.6); float on=smoothstep(0.,1.,uOpen*2.6-k*.28); s+=ln(r-R[i],1.)*.9*on;
    float an=mod(a-uT*sp,2.*PI); float n=24.+k*24.; float tk=ln((fract(an/(2.*PI)*n)-.5)*2.*PI/n*r,1.)*step(R[i],r)*step(r,R[i]+(mod(floor(an/(2.*PI)*n),6.)<.5?9.:4.5)); s+=tk*.75*on;
    float pa=uT*sp*1.6+k*1.9+2.2; vec2 q=x.a-R[i]*vec2(cos(pa),sin(pa)); float d=length(q); pl=max(pl,(1.-smoothstep(3.2+k*.5,4.2+k*.5,d))*on); s*=1.-(1.-smoothstep(6.,7.,d))*.9; }
  s=min(s,1.); vec3 c=mix(dk+GL*s*.20*smoothstep(330.,140.,r)+GL*pl*0.,mix(iv,G,s*.62),up); c=mix(c,mix(c,vec3(.42,.27,.08),up*.95),pl*up);
  c=mix(c,GL,ln(p.y-cut-1.,3.)); float gl=gs(p.x-mod(uT*90.,uR.x*3.)+80.,60.); c+=vec3(1.,.9,.7)*gl*ln(p.y-cut-1.,3.)*.6; c-=vec3(.35)*gs(p.y-cut-4.,7.)*step(cut+2.,p.y)*.18;
  c=mix(c,GL,ln(x.e-1.,2.)*.95); c=mix(c,mix(GL,vec3(.45,.30,.10),up),ln(x.e-5.5,1.)*.55); return c; }`;
/* Serpent skin: overlapping scales that slide as it breathes, each with its own turn of colour. */
M.exotic = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,uC,.8); vec2 g=p/vec2(21.,13.); g.x+=.42*sin(g.y*.30+uT*.42)+.18*sin(g.y*.83-uT*.27); g.y+=.22*sin(g.x*.5+uT*.3);
  float f0=floor(g.y),sh=0.,ed=0.,dy=0.; vec2 id=vec2(0.),dv=vec2(0.); bool hit=false; for(int k=1;k>=-1;k--){ float r=f0-float(k); float o=mod(r,2.)*.5; float i=floor(g.x-o+.5); vec2 d=vec2(g.x-o-i,(g.y-r)); float L=length(vec2(d.x*1.72,d.y*.60+max(0.,abs(d.x)-.1)*.35)); if(!hit&&d.y>=0.&&L<1.){ hit=true; id=vec2(i,r); dv=d; dy=d.y*.6; ed=1.-L; } }
  float hu=fbm(id*.11+vec2(uT*.05,0.)); vec3 a=mix(vec3(.42,.16,.60),uC,smoothstep(.28,.52,hu)); a=mix(a,vec3(1.,.80,.36),smoothstep(.55,.74,hu)); a=mix(a,vec3(.20,.85,.78),smoothstep(.62,.80,fbm(id*.17+9.))*.7);
  vec3 n=normalize(vec3(dv.x*1.5+(h2(id)-.5)*.5,(dy-.35)*1.2+(h2(id+3.)-.5)*.4,1.)); float sp=pow(max(dot(n,normalize(vec3((x.l-p)*.9,95.))),0.),9.);
  float lum=.20+.55*dy+.95*sp; vec3 s=a*lum+vec3(1.,.94,.86)*pow(sp,3.)*.45; s*=smoothstep(.0,.13,ed); s+=a*gs(ed-.10,.05)*(.18+.4*sp); float cov=smoothstep(.20,.50,fbm(x.u*1.2+3.)+.42*x.q-.10);
  c=mix(c,hit?s:c*.35,x.q*.86*cov*x.op); c=mix(c,mix(uC,vec3(1.,.82,.45),.5+.5*sin(x.s*.03-uT*.6)),ln(x.e-1.,2.)*.85); c+=uC*ln(x.e-4.5,1.)*step(.5,fract(x.s/14.))*.55; return c; }`;
/* Wine velvet with a pattern sewn in gold thread. */
M.royal = `float dam(vec2 u){ vec2 i=floor(u+.5),f=u-i; float od=mod(i.x+i.y,2.); float a=atan(f.y,f.x),r=length(f); float lat=abs(cos(PI*u.x)+cos(PI*u.y)*.92); float s=smoothstep(.10,.04,abs(lat-.16)); 
  float k=od<.5?6.:4.; float pet=.27+.085*cos(a*k)+.03*cos(a*k*2.); s=max(s,smoothstep(.035,.012,abs(r-pet))); s=max(s,smoothstep(.02,.0,r-.055)); s=max(s,step(r,pet-.05)*step(.10,r)*smoothstep(.30,.12,abs(sin(a*k*.5+PI*.5)))*.8); return s; }
  vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.62,.10,.22),1.); vec2 u=p/52.+vec2(.15,.32); u+=.05*vec2(fbm(x.u*1.5+uT*.05),fbm(x.u*1.5+4.-uT*.05)); float fold=fbm(vec2(x.u.x*1.6+x.u.y*.5,x.u.y*.45)+uT*.02);
  vec3 vel=mix(vec3(.17,.015,.05),vec3(.56,.07,.17),smoothstep(.28,.72,fold)); vel*=.55+.75*x.lit+.12*vn(p*1.7); c=mix(c,vel,x.q*.82*x.op);
  float d=dam(u); float th=.62+.38*sin((p.x*.9+p.y*.9)*1.25); float sheen=gs(dot(p-x.l,vec2(.83,.55)),70.)+.35*smoothstep(.45,.75,fold); float sew=smoothstep(0.,1.,uOpen*2.3-x.r/220.);
  vec3 G=mix(vec3(.58,.36,.10),vec3(1.,.88,.58),clamp(sheen,0.,1.)); c=mix(c,G*th*(.62+.65*sheen),d*x.q*.88*sew*(uMode==0?mix(.42,1.,smoothstep(170.,290.,p.x)):1.));
  c=mix(c,vec3(.95,.74,.36),ln(x.e-1.,2.)*.92); c=mix(c,uC,ln(x.e-3.5,1.)*.8); c+=vec3(.95,.74,.36)*ln(x.e-6.5,1.)*.6*step(.38,fract(x.s/9.)); return c; }`;
/* Cold fire that belongs to no one. The frame itself comes and goes. */
M.spectral = `vec3 mat_(vec2 p,X x){ vec3 c=ground(p,vec3(.30,.62,.58),.62); c=mix(c,vec3(.018,.040,.050),x.q*.5); float t=uT*.22;
  vec2 u=x.u*vec2(1.7,1.); vec2 w=vec2(fbm(u*1.5+vec2(0.,t*2.)),fbm(u*1.5+vec2(5.,t*2.2))); float f=fbm(vec2(u.x*1.5+1.5*w.x,u.y*1.15+t*2.6+w.y*.8)); float r=1.-abs(2.*f-1.);
  float th=pow(r,11.); float ha=smoothstep(.36,.74,f); vec3 hot=mix(uC,vec3(1.),.55); c+=mix(vec3(.05,.34,.38),uC,ha)*ha*.62*x.q*x.op; c+=hot*th*(.36+.6*x.lit)*x.q*x.op;
  float y=(uR.y-p.y); float H=uMode==0?96.:34.; float fl=fbm(vec2(p.x*.030,y*.018-uT*.55))*.85+fbm(vec2(p.x*.075,y*.04-uT*.9))*.35; float tongue=smoothstep(.0,.30,fl-y/H*.62-.22); c+=mix(vec3(.04,.40,.44),hot,tongue*tongue)*tongue*smoothstep(H*1.5,0.,y)*.55;
  float g=smoothstep(.62,.9,vn(vec2(x.u.x*1.3-uT*.05,x.u.y*2.2+uT*.09))); c+=uC*g*.10; float fr=.25+.75*smoothstep(.30,.68,vn(vec2(x.s*.016,uT*.35))); c=mix(c,mix(uC,vec3(1.),.35),ln(x.e-.5,1.)*fr); c+=uC*gs(x.e,7.)*fr*.30; c+=uC*ln(x.e-4.5,1.)*(1.-fr)*.4; return c; }`;
/* Nothing is there, and it pulls. Light bends round the picture and falls in. */
M.void = `vec3 mat_(vec2 p,X x){ vec3 c=mix(vec3(.030,.028,.040),vec3(.006,.006,.010),smoothstep(0.,.5,p.y/uR.y)); float R=uMode==0?66.:min(uR.x,uR.y)*.40; float r=x.r,a=atan(x.a.y,x.a.x); float k=R/66.;
  float sw=a+110.*k/(r+14.)+uT*.16; float n=fbm(vec2(cos(sw),sin(sw))*2.2+vec2(r/(46.*k)-uT*.22,0.)), n2=vn(vec2(cos(sw),sin(sw))*7.+vec2(r/(5.5*k)-uT*.5,r/(9.*k))); float dk=smoothstep(R*.98,R*1.10,r)*exp(-(r-R)/(74.*k)); float in1=smoothstep(0.,1.,uOpen*2.-r/420.);
  vec3 W=mix(vec3(1.,.96,.90),vec3(1.,.62,.28),smoothstep(R,R*2.1,r)); W=mix(W,vec3(.62,.48,1.),smoothstep(R*1.7,R*3.6,r)*.75); float side=.62+.38*sin(a*1.+uT*.16+.6); c+=W*pow(smoothstep(.30,.86,n*.72+n2*.36),1.5)*dk*1.75*side*x.q*in1;
  c+=vec3(1.,.95,.88)*(ln(r-R*1.03,1.6)*.95+gs(r-R*1.03,5.*k)*.42)*in1*mix(.35,1.,x.q); vec2 d=x.a/max(r,1.); float pull=1.+R*R/(r*r)*1.6; vec2 sp=x.a*pull+uT*vec2(1.2,.5); vec2 g=sp/24.,i=floor(g),h=h22(i+7.); float sd=length((fract(g)-.2-.6*h)*mat2(d.x,-d.y,d.y,d.x)*vec2(1.,1.+R/r*2.)); c+=vec3(.86,.88,1.)*step(.66,h2(i))*smoothstep(.075,.0,sd)*smoothstep(R,R*1.5,r)*(.30+.7*x.q)*(.5+.5*sin(uT*.9+h.x*40.));
  c*=mix(1.,smoothstep(R*.90,R*1.0,r),step(r,R)); float sh=x.s-2.*(uR.x+uR.y)*.0; float bite=smoothstep(.30,.62,vn(vec2(sh*.013,uT*.10))); c=mix(c,uC,ln(x.e-.5,1.)*(uMode==0?.26+.72*bite:.5+.46*bite)); c=mix(c,vec3(0.),(1.-smoothstep(1.,5.,x.e))*(1.-bite)*.7); c+=uC*gs(x.e,6.)*bite*.10; return c; }`;

export const MATERIALS = Object.freeze(M);
