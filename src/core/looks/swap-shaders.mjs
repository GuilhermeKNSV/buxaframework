/**
 * Change animations that blend the old token picture into the new one (owner 2026-12-23: "more token swap animations,
 * really cool ones"). Pure: GLSL text (ES 1.00), drawn on the map by integrations/look-anim and in the Looks window by
 * ui/tokens/swap-preview, so both show the same thing.
 *
 * Each is `vec4 go(vec2 p, float t)`: p the place (the token is -1 to 1, y down; SWAP_SPAN is how far the drawing
 * reaches), t 0 → 1. A(p) the old picture, B(p) the new one, uC the effect's colour (the token's border colour).
 * Colours are premultiplied: light with no alpha is added on top of the map. At t = 1 it must be exactly B(p).
 */
export const SWAP_SPAN = 2.4;

export const SWAP_UNIFORMS = Object.freeze(["uOld", "uNew", "uOldM", "uNewM", "uC", "uT", "uSeed", "uFade"]);

const HEAD = `
precision highp float;
varying vec2 vP;
uniform sampler2D uOld, uNew; uniform vec4 uOldM, uNewM; uniform vec3 uC; uniform float uT, uSeed, uFade;
#define PI 3.14159265
float h1(float n){ return fract(sin(n*127.1+uSeed)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)+uSeed*.013); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+vec2(1.,1.)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
vec4 pic(sampler2D s, vec4 m, vec2 p){ vec2 q=vec2(p.x*m.z+p.y*m.w,-p.x*m.w+p.y*m.z)/m.xy; if(max(abs(q.x),abs(q.y))>=1.) return vec4(0.); return texture2D(s,q*.5+.5); }
vec4 A(vec2 p){ return pic(uOld,uOldM,p); }
vec4 B(vec2 p){ return pic(uNew,uNewM,p); }
vec4 over(vec4 a, vec4 b){ return b+a*(1.-b.a); }
vec4 glow(float k){ return vec4(uC*k,0.); }
/* heat: nothing, the colour, then white */
vec3 hot(float k){ return uC*smoothstep(0.,.5,k)+(1.-uC)*smoothstep(.45,1.,k); }
vec4 lit(vec4 c, float k){ return vec4(mix(c.rgb,mix(uC,vec3(1.),.75)*c.a,clamp(k,0.,1.)),c.a); }
float gs(float d, float s){ return exp(-d*d/(s*s)); }
float bump(float t, float a, float b, float c, float d){ return smoothstep(a,b,t)*(1.-smoothstep(c,d,t)); }
float out3(float t){ t=clamp(t,0.,1.); return 1.-pow(1.-t,3.); }
/* drifting sparks: cells of size s going up, brightness by hash */
float sparks(vec2 p, float s, float rise, float t){ vec2 q=p/s+vec2(sin(p.y*3.+t*4.)*.3,t*rise/s); vec2 i=floor(q),f=fract(q)-.5; float r=h2(i); vec2 o=vec2(h2(i+7.)-.5,h2(i+13.)-.5)*.7; return step(.72,r)*smoothstep(.17*r,.0,length(f-o))*(.5+.5*sin(t*30.+r*40.)); }
`;
const TAIL = `
void main(){ vec4 c=go(vP,clamp(uT,0.,1.)); float e=max(abs(vP.x),abs(vP.y)); c*=1.-smoothstep(${(SWAP_SPAN - 0.9).toFixed(2)},${(SWAP_SPAN - 0.02).toFixed(2)},e); gl_FragColor=clamp(c,0.,1.)*uFade; }
`;

const S = {};

/* A burning edge eats the picture from below; the new one is under it. */
S.burn = `vec4 go(vec2 p,float t){ float n=fbm(p*2.6+uSeed)*.9+(1.-p.y)*.34; float d=n-(t*1.75-.22);
  vec4 o=A(p); o.rgb*=mix(.05,1.,smoothstep(.02,.26,d)); vec4 c=mix(B(p),o,smoothstep(-.012,.012,d));
  float body=max(A(p).a,B(p).a), live=bump(t,0.,.08,.82,1.);
  float e=exp(-abs(d)*22.); c.rgb+=hot(e*1.15)*body*live; c+=glow(exp(-abs(d)*7.)*.55*live*body);
  vec2 q=p; q.x+=(vn(vec2(p.x*3.,p.y*3.+t*9.))-.5)*.35; float tongue=smoothstep(.5,1.,fbm(vec2(q.x*4.,q.y*2.4+t*7.)))*exp(-max(0.,length(p*vec2(1.,.8)+vec2(0.,.2))-.8)*3.2);
  c.rgb+=hot(tongue*exp(-abs(d-.1)*4.)*1.5)*live;
  c.rgb+=(uC+.35)*sparks(p,.16,1.8,t)*live*exp(-abs(length(p)-1.)*1.4); return c; }`;

/* Everything is pulled into a whirl, and the new one unwinds out of it. */
S.portal = `vec4 go(vec2 p,float t){ float r=length(p), a=atan(p.y,p.x); float k=t<.5?t*2.:2.-t*2.; float e=k*k*(3.-2.*k);
  float open=sin(PI*clamp(t*1.04,0.,1.)); float R=1.18*pow(open,.55);
  float arm=.5+.5*sin(a*3.+log(r+.08)*7.+t*26.); float w=pow(arm,2.)*(.55+.45*fbm(vec2(a*2.,r*5.-t*6.)));
  float inside=smoothstep(R,R-.16,r); vec4 c=vec4(uC*.10,1.)*inside*.94*smoothstep(0.,.25,open);
  c.rgb+=hot(w*(.25+.75*smoothstep(0.,R,r)))*inside*open; c.rgb+=hot(gs(r-R,.07)*1.05)*open+uC*gs(r-R,.26)*.55*open;
  c.rgb+=vec3(1.)*gs(r,.10+.18*e)*e*.9;
  float s=max(1.-e,.001); vec2 q=rot((t<.5?1.:-1.)*e*e*7.*(1.2-min(r,1.)))*p/s; vec4 o=t<.5?A(q):B(q); o.rgb=mix(o.rgb,uC*o.a,e*.6); return over(c,o*smoothstep(0.,.06,s)); }`;

/* The picture cracks like glass and its pieces fly off. */
S.shatter = `vec2 ce(vec2 i){ return (i+.5+(vec2(h2(i),h2(i+31.))-.5)*.85)*.44; }
  float near(vec2 q, vec2 me){ vec2 b=floor(q/.44); float m=8.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 i=b+vec2(float(x),float(y)); if(abs(i.x-me.x)+abs(i.y-me.y)<.5) continue; m=min(m,dot(q-(ce(i)+ce(me))*.5,normalize(ce(i)-ce(me)))*-1.); } return m; }
  vec4 go(vec2 p,float t){ float hitT=.20; float k=max(0.,(t-hitT)/(1.-hitT)); vec4 c=B(p); 
  if(k<=0.){ vec4 o=A(p); vec2 b=floor(p/.44); float m=9.; vec2 id=b; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 i=b+vec2(float(x),float(y)); float d=length(p-ce(i)); if(d<m){ m=d; id=i; } }
    float g=near(p,id), reach=smoothstep(t/hitT*1.9,t/hitT*1.9-.3,length(p)); o.rgb+=vec3(1.)*smoothstep(.022,.0,g)*reach*o.a; o.rgb+=uC*gs(g,.05)*reach*o.a*.6; return o; }
  c=lit(c,(1.-smoothstep(0.,.35,k))*.95);
  for(int y=-3;y<=3;y++) for(int x=-3;x<=3;x++){ vec2 i=vec2(float(x),float(y)), m=ce(i); float r=h2(i+3.), v=out3(k*1.05); vec2 to=m*(1.+v*(1.1+r*1.3))+vec2(0.,k*k*.7); float sz=1.-k*.55; vec2 q=p-to; if(dot(q,q)>.30) continue; q=rot((r-.5)*9.*v)*q/sz; q.x/=max(.12,abs(cos(v*(3.+r*5.)))); q+=m; float g=near(q,i); if(g<0.) continue;
    vec4 s=A(q); s.rgb+=(vec3(1.)*smoothstep(.03,.0,g)*.8+uC*.35*pow(abs(sin(v*8.+r*6.)),6.))*s.a; c=over(c,s*(1.-smoothstep(.45,.95,k))); }
  c+=glow(gs(length(p)-k*2.4,.16)*(1.-k)*.9); return c; }`;

/* Two bolts from above; the second one leaves the new one standing, still crackling. */
S.thunder = `float bolt(vec2 p,float s,float w){ float x=(fbm(vec2(p.y*1.7,s))-.5)*1.1+(vn(vec2(p.y*9.,s+4.))-.5)*.22; x*=smoothstep(.9,-1.2,p.y)+.12; return abs(p.x-x)/w; }
  vec4 go(vec2 p,float t){ float s1=bump(t,.05,.07,.12,.24), s2=bump(t,.30,.32,.40,.62); float on=max(s1,s2); vec4 c=t<.31?A(p):B(p);
  c=lit(c,s1*.85+s2*1.1); float seed=floor(t*26.)*3.7+uSeed; float up=smoothstep(.85,.7,p.y);
  float d=min(bolt(p,seed,1.),bolt(p,seed+9.,1.3)+.03); float d2=bolt(p*vec2(1.,1.1)+vec2(.25,0.),seed+21.,1.6)+.05;
  c.rgb+=(vec3(1.)*smoothstep(.035,.0,d)+hot(exp(-d*9.))+uC*exp(-d2*16.)*.9)*on*up;
  c.rgb+=(uC*.6+.4)*exp(-length((p-vec2(0.,.85))*vec2(.8,3.))*2.2)*on*1.1;
  float r=length(p),a=atan(p.y,p.x); float after=bump(t,.34,.40,.72,1.); float w=r-1.02-(vn(vec2(a*5.,seed))-.5)*.34; c.rgb+=(vec3(.7)+uC)*smoothstep(.035,.0,abs(w))*step(.52,vn(vec2(a*2.4,seed*1.3)))*after; c+=glow(gs(w,.13)*step(.52,vn(vec2(a*2.4,seed*1.3)))*after*.6);
  float ring=(t-.31)*3.6; c+=glow(gs(r-ring,.12)*step(.31,t)*exp(-ring*1.1)*(1.-smoothstep(.85,.98,t))); return c; }`;

/* A ninja's smoke bomb. */
S.smoke = `vec4 go(vec2 p,float t){ float b=out3(t*3.); float cover=smoothstep(.10,.26,t); vec4 c=mix(A(p),B(p),smoothstep(.26,.34,t));
  float den=0., lt=0.; for(int i=0;i<20;i++){ float n=float(i); float a=n*2.4+h1(n)*1.3, q=(n<7.?.10:.55)+h1(n+20.)*.55; vec2 o=vec2(cos(a),sin(a))*q*b*(1.+t*.45)+vec2((h1(n+3.)-.5)*.3*t,-t*t*.95*(.4+h1(n+9.))); float R=(.52+h1(n+40.)*.34)*b*(1.+t*.55); vec2 d=(p-o)/R; float l=length(d)+(fbm(p*3.2+n-vec2(0.,t*1.2))-.5)*.95; float m=smoothstep(1.,.35,l); den=max(den,m); lt=max(lt,m*(.55-.5*d.y)); }
  float gone=1.-smoothstep(.42,1.,t+(fbm(p*2.4+t)-.5)*.5); float al=clamp(den*1.7,0.,1.)*gone*smoothstep(0.,.05,t);
  vec3 s=mix(vec3(.13,.13,.16),mix(vec3(.80,.80,.86),uC,.22),clamp(lt*1.1,0.,1.)); c=over(c,vec4(s*al,al)*.97); c.rgb+=hot(gs(length(p),.7)*(1.-smoothstep(0.,.16,t))*1.2)*step(.001,t); return c; }`;

/* Ink falls on the picture, floods it, and drains away from the new one. */
S.ink = `float blob(vec2 p,float R,float s){ float a=atan(p.y,p.x); return length(p)-R*(1.+.34*(fbm(vec2(cos(a),sin(a))*2.2+s)-.45)+.22*pow(vn(vec2(cos(a),sin(a))*5.+s),3.)); }
  vec4 go(vec2 p,float t){ vec4 c=t<.5?A(p):B(p); float g=out3(t/.46)*1.42, h=smoothstep(.50,.97,t)*1.75; float d=blob(p,g,1.);
  for(int i=0;i<9;i++){ float n=float(i),a=n*.7+h1(n)*.5; float q=(.95+h1(n+5.)*.75)*out3((t-.06-h1(n+8.)*.12)*3.2); d=min(d,length(p-vec2(cos(a),sin(a))*q)-(.05+.10*h1(n+2.))*smoothstep(.06,.2,t)); }
  float hole=blob(p,h,7.); float m=smoothstep(.02,-.02,d)*smoothstep(-.02,.02,hole)*step(.004,t); m*=1.-smoothstep(.88,.99,t);
  vec3 k=uC*.07+.012; float shine=smoothstep(.55,.8,fbm(p*3.+vec2(t*1.4,0.))); k+=uC*.22*shine+uC*.55*gs(d+.05,.045)+uC*.5*gs(hole-.05,.05)*step(.5,t); return over(c,vec4(k*m,m)); }`;

/* The picture falls apart into blocks and is read back as the new one. */
S.pixels = `vec4 go(vec2 p,float t){ float k=sin(PI*t); float n=floor(mix(46.,7.,smoothstep(0.,.9,k))); float s=2./n; vec2 i=floor(p/s), q=(i+.5)*s; float r=h2(i+3.); float sw=.30+r*.40; float near=1.-smoothstep(0.,.14,abs(t-sw));
  float row=floor(p.y*9.); float jit=step(.80,h2(vec2(row,floor(t*18.))))*(h2(vec2(row,floor(t*18.)+9.))-.5)*.55*k; vec2 u=mix(p,q,smoothstep(.02,.16,k))+vec2(jit,0.);
  vec4 c=t<sw?A(u):B(u); float sp=.045*k+abs(jit)*.12; vec4 l=t<sw?A(u-vec2(sp,0.)):B(u-vec2(sp,0.)), g=t<sw?A(u+vec2(sp,0.)):B(u+vec2(sp,0.)); c=vec4(l.r,c.g,g.b,max(c.a,max(l.a,g.a)*.8));
  vec2 f=abs(fract(p/s)-.5); c.rgb+=(uC*.9+.25)*near*k*c.a*(.35+.65*step(.40,max(f.x,f.y)));
  float fly=step(.86,h2(i+floor(t*12.)))*k*smoothstep(1.7,.9,length(q)); c.rgb+=uC*fly*(1.-c.a)*.9*step(max(f.x,f.y),.36); c.rgb*=1.-.22*k*step(.5,fract(p.y*28.)); return c; }`;

/* Ice grows over it from the rim, holds, and breaks into powder. */
S.frost = `float cells(vec2 x){ vec2 n=floor(x),f=fract(x); float a=8.,b=8.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)),r=g+vec2(h2(n+g),h2(n+g+17.))-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
  vec4 go(vec2 p,float t){ float r=length(p),a=atan(p.y,p.x); vec3 ice=mix(uC,vec3(.82,.94,1.),.68); vec4 b0=t<.5?A(p):B(p); float nz=fbm(p*3.4)*.55+pow(vn(vec2(a*7.,1.)),2.)*.25;
  float grow=smoothstep(.0,.10,r-(1.45-out3(t/.42)*1.75)+nz-.25); float brk=smoothstep(.56,.95,t); float thr=fbm(p*4.2+9.)*.65+h2(floor(p*13.))*.35; float hold=grow*smoothstep(brk*1.12-.06,brk*1.12+.02,thr+.02);
  float e1=cells(p*3.2+2.), e2=cells(p*8.); float shine=smoothstep(.10,.0,e1)*.8+smoothstep(.07,.0,e2)*.3+pow(vn(p*5.+vec2(e1*3.,0.)),3.)*.7; float gr=dot(b0.rgb,vec3(.3,.59,.11));
  vec4 c=b0; vec3 f=mix(vec3(gr)*ice*1.25,ice*.72,.38)*b0.a+ice*shine*.55*b0.a; c.rgb=mix(c.rgb,f,hold);
  float spike=smoothstep(.0,.035,(1.06+.42*pow(vn(vec2(a*9.,3.)),2.)*(.4+.6*vn(vec2(a*30.,5.))))*min(1.,t*3.4)-r)*step(.96,r)*(1.-smoothstep(.56,.72,t)); c=over(c,vec4(ice*(.55+.45*vn(p*14.)),1.)*spike*.92*(1.-c.a*.4));
  float edge=gs(thr+.02-brk*1.12,.05)*grow*step(.56,t)*(1.-smoothstep(.88,1.,t)); c.rgb+=vec3(.9)*edge*b0.a; vec2 q=p*vec2(1.,1.)/(1.+brk*.7)-vec2(0.,brk*brk*.35); c.rgb+=ice*step(.80,h2(floor(q*17.)))*smoothstep(.45,.1,length(fract(q*17.)-.5))*bump(t,.57,.66,.74,1.)*smoothstep(1.35,.7,length(q)); 
  c.rgb+=vec3(1.)*b0.a*gs(t-.535,.03)*.4; return c; }`;

/* One cut: the old one slides apart in two halves. */
S.slash = `vec4 go(vec2 p,float t){ vec2 d=normalize(vec2(1.,-.62)), n=vec2(-d.y,d.x); float u=dot(p,d),v=dot(p,n); float cut=.17; float k=max(0.,(t-cut)/(1.-cut)); float e=out3(k*1.1);
  float head=mix(-2.3,2.3,clamp(t/cut,0.,1.)); vec4 c=k>0.?B(p):A(p); if(k>0.){ c=lit(c,(1.-smoothstep(0.,.28,k))*.75); float g=.05+e*.46; float fade=1.-smoothstep(.42,.92,k);
    vec2 q1=p-n*g+d*e*.34, q2=p+n*g-d*e*.34; q1=rot(e*.16)*q1; q2=rot(e*.16)*q2; vec4 a1=A(q1)*step(0.,dot(q1,n)), a2=A(q2)*step(dot(q2,n),0.); a1.rgb+=(uC+.4)*gs(dot(q1,n),.05)*a1.a*(1.-k); a2.rgb+=(uC+.4)*gs(dot(q2,n),.05)*a2.a*(1.-k); c=over(c,(a1+a2)*fade); }
  float trail=smoothstep(head-2.6,head,u)*step(u,head)*(1.-smoothstep(0.,.34,k)); float w=.020*(1.-smoothstep(1.2,2.2,abs(u)))+.004; c.rgb+=(vec3(1.)*smoothstep(w,.0,abs(v))+hot(gs(v,.07))*.9+uC*gs(v,.24)*.5)*trail; 
  float sp=sparks(rot(-.55)*p+vec2(-t*3.,0.),.13,.0,t)*gs(v,.32+k*.7)*(1.-smoothstep(.2,.75,k))*step(.12,t); c.rgb+=(uC+.45)*sp; return c; }`;

/* A scanner passes over: the new one is printed in light first, then turns solid. */
S.hologram = `vec4 go(vec2 p,float t){ float y=mix(-1.55,1.55,smoothstep(.04,.62,t)); float d=p.y-y; float solid=smoothstep(.45,.98,t+(h2(floor(p*22.))-.5)*.22); float line=.55+.45*step(.42,fract(p.y*20.-t*5.)); float gl=(h2(vec2(floor(p.y*26.),floor(t*30.)))-.5)*.10*(1.-solid);
  vec4 o=A(p), n=B(p+vec2(gl,0.)); float g=dot(n.rgb,vec3(.3,.59,.11)); vec4 holo=vec4((uC*(.30+1.15*g)+.10*g)*line*n.a,n.a*(.42+.3*line)); holo=mix(holo,B(p),solid); vec4 c=mix(o,holo,smoothstep(.02,-.02,d));
  float on=1.-smoothstep(.60,.68,t); c.rgb+=(vec3(1.)*smoothstep(.018,.0,abs(d))+hot(gs(d,.07))+uC*gs(d,.32)*.55)*on*smoothstep(1.55,1.05,abs(p.x)); c.rgb+=uC*.16*step(abs(p.x),1.25)*smoothstep(.0,.6,-d)*smoothstep(1.6,.2,-d)*on*step(.5,fract(p.x*9.))*(1.-c.a);
  vec2 q=abs(p); float br=bump(t,.02,.08,.80,.95); float bx=max(q.x,q.y); c.rgb+=(uC+.2)*smoothstep(.022,.0,abs(bx-1.16))*step(.84,min(q.x,q.y))*br; return c; }`;

/* A gust of petals goes round it, and someone else is standing there. */
S.petals = `vec4 go(vec2 p,float t){ float k=sin(PI*t); vec4 c=mix(A(p),B(p),smoothstep(.40,.60,t+(vn(p*3.)-.5)*.3)); c.rgb=mix(c.rgb,(uC*.5+.5)*c.a,gs(t-.5,.12)*.55); 
  for(int i=0;i<46;i++){ float n=float(i), r0=h1(n+3.), q=mix(1.95,.05+r0*1.12,smoothstep(0.,.5,t))+smoothstep(.55,1.,t)*(.5+r0*1.3); float a=n*2.39996+t*(5.2+h1(n)*3.2); vec2 o=vec2(cos(a),sin(a)*.92)*q+vec2(0.,(h1(n+60.)-.5)*.3-smoothstep(.5,1.,t)*.25); vec2 d=rot(-a*1.6-t*9.*(h1(n+7.)-.4))*(p-o); float sz=.17+.13*h1(n+30.); d/=sz; d.y/=max(.28,abs(cos(t*13.+n))); if(dot(d,d)>1.6) continue;
    float l=d.x*.5+.5; float w=.62*sqrt(max(0.,l))*(1.-l*l*.75)*(1.-.35*smoothstep(.12,.0,abs(d.y))*smoothstep(.82,1.,l)); float m=smoothstep(.05,-.02,abs(d.y)-w)*step(0.,l)*step(l,1.); m*=smoothstep(0.,.12,t)*(1.-smoothstep(.78,1.,t)); vec3 f=mix(uC,vec3(1.),.35+.45*l)*(.82+.3*h1(n+11.)); f*=1.-.22*smoothstep(.10,.0,abs(d.y)); c=over(c,vec4(f*m,m)); }
  c+=glow(gs(length(p)-1.05,.35)*k*.28); return c; }`;

/* Darkness climbs up it. Eyes open. It sinks away, and it is someone else. */
S.shadow = `vec4 go(vec2 p,float t){ vec4 c=t<.5?A(p):B(p); float up=smoothstep(0.,.42,t), dn=smoothstep(.60,.97,t); float lev=mix(1.35,-1.75,t<.5?up:1.-dn); float wob=(fbm(vec2(p.x*3.1,p.y*1.1+t*4.))-.5)*1.15+(vn(vec2(p.x*9.,t*7.))-.5)*.20; float m=smoothstep(-.05,.06,p.y-lev+wob); float r=length(p*vec2(1.,.96)); float edge=1.12+.26*fbm(vec2(atan(p.y,p.x)*2.6,t*4.5+r)); m*=smoothstep(edge,edge-.24,r); m*=smoothstep(0.,.05,t)*(1.-smoothstep(.94,1.,t));
  vec3 k=vec3(.012,.008,.022)+uC*.12*pow(fbm(p*2.8+vec2(0.,t*3.)),2.); c=over(c,vec4(k*m,m)); c.rgb+=uC*gs(p.y-lev+wob,.10)*.65*step(r,edge)*bump(t,.03,.1,.9,1.);
  float op=bump(t,.38,.46,.56,.62)*(1.-.92*gs(t-.505,.012)); for(int s=-1;s<=1;s+=2){ vec2 e=p-vec2(float(s)*.36,-.14); e.y+=float(s)*e.x*-.42; float sh=length(e*vec2(1.,2.5/max(op,.05)))-.27; c.rgb+=(hot(smoothstep(.05,-.10,sh))*1.1+uC*exp(-max(sh,0.)*7.)*.55)*op; c.rgb*=1.-smoothstep(.02,-.03,length(e*vec2(4.2,1.))-.15)*op*.95; } return c; }`;

/* It turns to white light, flickers between the two shapes, faster and faster, and bursts. */
S.evolve = `vec4 go(vec2 p,float t){ float w=smoothstep(0.,.16,t); float ph=pow(clamp((t-.12)/.58,0.,1.),1.9)*9.; float f=.5+.5*cos(ph*2.*PI); float k=t>.70?0.:smoothstep(.35,.65,f); float s=1.+.10*sin(ph*PI*2.)*step(t,.7)*w; float bt=max(0.,(t-.70)/.30);
  vec4 a=A(p/(s*mix(.82,1.,k))), b=B(p/(s*mix(1.,.82,k)*(1.+.16*exp(-bt*6.)*step(.7,t)))); vec4 c=mix(b,a,k); vec3 li=mix(uC,vec3(1.),.78); c.rgb=mix(c.rgb,li*c.a,t<.70?w:1.-smoothstep(.05,.75,bt)); 
  float r=length(p),an=atan(p.y,p.x); float g=t<.70?w*(.45+.35*(1.-abs(2.*f-1.))+.5*smoothstep(.4,.7,t)):exp(-bt*4.)*1.4; c+=glow(exp(-max(0.,r-.85)*3.4)*g*(1.-c.a*.6)); 
  float ray=pow(.5+.5*sin(an*9.+t*5.),5.)+pow(.5+.5*sin(an*14.-t*7.),8.); c.rgb+=mix(uC,vec3(1.),.4)*ray*exp(-max(0.,r-.7)*1.7)*(t<.70?smoothstep(.25,.7,t)*.6:exp(-bt*4.5))*(1.-c.a);
  float R=bt*2.5; c.rgb+=(vec3(.8)+uC*.5)*gs(r-R,.07)*step(.7,t)*(1.-bt)*(1.-bt)*1.4; float a2=floor(an/PI*13.); vec2 q=vec2(r-(.6+bt*(1.2+h1(a2)*1.1)),fract(an/PI*13.)-.5); c.rgb+=(uC*.6+.5)*smoothstep(.075,.0,length(q*vec2(1.,.26*r)))*step(.7,t)*(1.-bt); return c; }`;

/* It runs like hot wax. */
S.melt = `vec4 go(vec2 p,float t){ float x=p.x*3.4; float sp=.55+1.5*vn(vec2(x,3.))+.28*vn(vec2(x*2.3,8.)); float fall=pow(max(0.,t*1.22-.10*vn(vec2(x*.8,1.))),2.)*sp*1.75; vec2 q=vec2(p.x+(vn(vec2(p.y*4.-t*5.,x))-.5)*.12*t,p.y-fall); q.y=mix(q.y,-1.+(p.y+1.-fall)*1./(1.+fall*.35),.35); vec4 o=A(q); float top=A(q-vec2(0.,.05)).a; float wet=smoothstep(.02,.5,t); 
  float tip=(o.a-A(q+vec2(0.,.05)).a); vec3 m=mix(o.rgb,mix(o.rgb,uC*o.a*(.55+.6*vn(vec2(p.x*22.,q.y*3.))),.62),wet); m+=vec3(1.)*pow(vn(vec2(p.x*16.+2.,q.y*2.2)),5.)*1.5*wet*o.a; m+=uC*max(0.,tip)*.8*wet; m+=vec3(.7)*max(0.,o.a-top)*wet*.6; o=vec4(m,o.a)*(1.-smoothstep(.80,.99,t)); 
  vec4 n=B(p); n.rgb*=mix(.45,1.,smoothstep(.25,.85,t)); vec4 c=over(n*smoothstep(0.,.2,t),o); float py=1.02; vec2 pd=(p-vec2(0.,py))/vec2(.25+t*1.15,.05+t*.13); float pool=smoothstep(1.,.8,length(pd)+(vn(vec2(p.x*6.,2.))-.5)*.3)*bump(t,.25,.5,.72,.98); return over(vec4(uC*(.42+.5*smoothstep(.2,-.8,pd.y))*pool,pool)*.9,c); }`;

/* The old one breaks its limit: a rising aura, the ground shaking, a shockwave. */
S.awaken = `vec4 go(vec2 p,float t){ float pw=bump(t,0.,.36,.62,1.); float hit=.50; float sh=pw*(1.-smoothstep(.5,.6,t))*.035; vec2 j=vec2(h1(floor(t*46.))-.5,h1(floor(t*46.)+9.)-.5)*sh*2.; float s=t<hit?1.-.05*smoothstep(0.,.5,t):1.+.24*exp(-(t-hit)*13.); vec4 body=t<hit?A((p+j)/s):B(p/s); body=lit(body,.55*smoothstep(.18,.5,t)*step(t,hit)+step(hit,t)*exp(-(t-hit)*8.));
  float r=length(p*vec2(1.,.86)+vec2(0.,.12)); vec2 q=vec2(p.x*(1.+.24*max(0.,-p.y)),p.y); float fl=fbm(vec2(q.x*3.6,q.y*1.9+t*13.))*1.2+fbm(vec2(q.x*8.,q.y*3.4+t*20.))*.45; float reach=1.0+1.05*pw*smoothstep(.75,-1.7,p.y)*(1.-.35*abs(p.x))+.08*pw; float d=(reach-r)/.95; float au=smoothstep(.15,1.05,d*.9+fl*1.0-.66)*pw; au*=smoothstep(2.35,1.4,length(p));
  vec4 c=vec4(hot(au*.74)*.95,au*.45); c.rgb+=uC*exp(-max(0.,r-.9)*3.)*pw*.45; c=over(c,body); c.rgb+=hot(au*.6)*.22*body.a; c.rgb+=(uC+.5)*sparks(p,.15,3.6,t)*pw*smoothstep(1.7,.8,abs(p.x)*1.4); 
  float R=(t-hit)*4.6; float ro=length(p*vec2(1.,1.)); c.rgb+=(vec3(.9)+uC*.4)*gs(ro-R,.09)*step(hit,t)*exp(-R*.95)*1.3*(1.-smoothstep(.85,.98,t)); c.rgb+=(uC+.2)*gs(length((p-vec2(0.,.98))*vec2(1.,3.4))-.9-pw*.35*fract(t*4.),.09)*pw*.7; return c; }`;

/* It comes apart in the wind, grain by grain; the new one gathers from the same dust. */
S.dust = `float lag(vec2 q){ return (q.x*.5+.5)*.52+fbm(q*3.)*.42; }
  vec4 go(vec2 p,float t){ float go1=t*1.75-.10; vec4 c=vec4(0.); float hn=lag(vec2(-p.x,p.y)); float nk=smoothstep(hn-.02,hn+.16,t*1.9-.86); vec2 pf=p-vec2((1.-nk)*.10,0.); c=B(pf)*nk; c.rgb+=(uC*.8+.2)*gs(t*1.9-.86-hn-.05,.06)*B(p).a*step(nk,.98); 
  float still=go1-lag(vec2(-p.x,p.y)); vec4 o=A(p)*smoothstep(.02,-.02,still); o.rgb+=uC*gs(still+.03,.035)*o.a*step(.01,t); c=over(c,o);
  for(int i=1;i<15;i++){ float d=float(i)/14.; float s=d*1.45; vec2 q=p-vec2(s,-s*.30-(fbm(p*2.2+vec2(-t*2.,d))-.5)*s*1.25); vec2 g=floor(q*30.); float z=h2(g+d*0.); vec2 gc=(g+.5)/30.; float age=go1-lag(vec2(-gc.x,gc.y)); if(age<0.) continue; float want=age*(1.3+z*1.5); float on=smoothstep(.075,.0,abs(want-s))*step(z,1.05-d*.75); vec4 k=A(gc)*on*(1.-d*.85); k.rgb=mix(k.rgb,uC*k.a,.25+d*.4); k*=smoothstep(.56,.22,length(fract(q*30.)-.5)+d*.18); c=over(c,k); } return c; }`;

/* A drop falls on still water: the old reflection breaks and settles as the new one. */
S.ripple = `vec4 go(vec2 p,float t){ float r=length(p); float f=t*2.5; float env=smoothstep(f+.05,f-.12,r)*exp(-max(0.,f-r)*1.35)*(1.-smoothstep(.62,1.,t)); float w=sin((r-f)*17.); vec2 n=r>.001?p/r:vec2(0.); vec2 q=p+n*w*env*.15+vec2(sin(p.y*9.+t*14.),cos(p.x*8.+t*11.))*.022*env; float m=smoothstep(-.05,.30,f*.80-r-.12); vec4 c=mix(A(q),B(q),m); 
  float lite=pow(max(0.,cos((r-f)*17.)),7.)*env; float side=.45+.55*dot(n,normalize(vec2(-.6,-.8))); c.rgb+=(vec3(.85)+uC*.4)*lite*side*max(c.a,.38); c.rgb=mix(c.rgb,uC*.75*c.a,env*.30); c.rgb+=(uC*.7+.3)*gs(r-f,.045)*smoothstep(2.3,.9,r)*.75*(1.-t); 
  float dr=t/.07; if(dr<1.){ vec2 d=p-vec2(0.,mix(-1.6,0.,dr*dr)); c.rgb+=(uC*.5+.5)*smoothstep(.09,.05,length(d*vec2(1.,.55))); } return c; }`;

/* A clock hand goes round and time turns with it. */
S.clock = `vec4 go(vec2 p,float t){ float r=length(p), a=mod(atan(p.x,-p.y)+2.*PI,2.*PI); float k=clamp((t-.10)/.74,0.,1.); k=k*k*(3.-2.*k); float h=k*2.*PI; float show=bump(t,0.,.09,.86,.99); float past=step(a,h); vec4 o=A(p), n=B(p); float g=dot(o.rgb,vec3(.3,.59,.11)); o.rgb=mix(o.rgb,mix(vec3(g),uC*g*1.7,.55),show*.85); vec4 c=mix(o,n,past); if(k>=1.) c=n; 
  float back=mod(h-a,2.*PI); float tr=exp(-back*2.6)*step(r,1.12)*step(.001,k)*step(k,.999); c.rgb+=(uC*.75+.12)*tr*.75; vec2 d=vec2(sin(h),-cos(h)); float u=dot(p,d), v=abs(dot(p,vec2(-d.y,d.x))); float hand=smoothstep(.034*(1.15-u*.8)+.012,.0,v)*step(-.16,u)*step(u,1.08); c.rgb+=(vec3(1.)*hand+uC*gs(v,.09)*step(0.,u)*step(u,1.10)*.7)*show; vec2 d2=vec2(sin(h*12.),-cos(h*12.)); float u2=dot(p,d2),v2=abs(dot(p,vec2(-d2.y,d2.x))); c.rgb+=(uC+.3)*smoothstep(.028,.006,v2)*step(0.,u2)*step(u2,.58)*show*.9; c.rgb+=vec3(1.)*smoothstep(.07,.05,r)*show;
  float m=abs(fract(a/(2.*PI)*60.+.5)-.5)/60.*2.*PI*r; float five=abs(fract(a/(2.*PI)*12.+.5)-.5)/12.*2.*PI*r; float lt=mix(.35,1.,past); c.rgb+=(uC*.8+.35)*(smoothstep(.018,.004,m)*step(1.24,r)*step(r,1.32)*.7+smoothstep(.034,.016,five)*step(1.17,r)*step(r,1.36))*show*lt; c.rgb+=uC*(gs(r-1.13,.016)+gs(r-1.40,.022)+gs(r-1.27,.20)*.25)*show; return c; }`;

/* A summoning circle draws itself on the ground, light stands up from it, and the new one rises out. */
S.ritual = `float poly(vec2 p,float n,float R){ float a=atan(p.x,-p.y), s=2.*PI/n; return cos(floor(.5+a/s)*s-a)*length(p)-R; }
  vec4 go(vec2 p,float t){ float on=bump(t,.02,.22,.74,.98); float r=length(p), an=atan(p.y,p.x); vec2 q=rot(t*2.6)*p, q2=rot(-t*3.4)*p; float draw=smoothstep(0.,.02,t/.30*2.*PI-mod(an+PI*.5+2.*PI,2.*PI)); float L=0.; L+=smoothstep(.026,.006,abs(r-1.62))+smoothstep(.018,.004,abs(r-1.50))+smoothstep(.022,.006,abs(r-1.16)); L+=smoothstep(.020,.005,abs(poly(q,3.,.745)))*step(r,1.50)+smoothstep(.020,.005,abs(poly(-q,3.,.745)))*step(r,1.50);
  float sg=floor((atan(q2.y,q2.x)/(2.*PI)+.5)*24.); vec2 gp=vec2(fract((atan(q2.y,q2.x)/(2.*PI)+.5)*24.)-.5,(r-1.33)/.22); float b1=h1(sg),b2=h1(sg+30.); float gl=smoothstep(.12,.04,abs(gp.x-(b1-.5)*.35))*step(abs(gp.y),.36)+smoothstep(.12,.03,abs(gp.y-(b2-.5)*.5-gp.x*(b1-.5)*2.))*step(abs(gp.x),.30); L+=gl*.9; 
  vec4 c=vec4(0.); c.rgb+=(uC+.22)*L*draw*on; c+=glow((gs(r-1.56,.14)+gs(r-1.16,.12)*.7)*draw*on*.55); c.rgb+=uC*.16*smoothstep(1.6,.3,r)*on; float be=bump(t,.26,.44,.58,.84); 
  vec4 o=A(p)*(1.-smoothstep(.30,.46,t)); vec2 bp=p-vec2(0.,(1.-out3((t-.46)/.40))*.42); vec4 n=B(bp)*smoothstep(.46,.60,t); o=lit(o,smoothstep(.20,.42,t)); n=lit(n,1.-smoothstep(.56,.88,t)); c=over(over(c,o),n);
  float w=.98*be; float col=smoothstep(w,w*.55,abs(p.x))*smoothstep(1.25,.9,p.y+p.x*p.x*.22); float st=.55+.45*vn(vec2(p.x*13.,p.y*.8+t*11.)); c.rgb+=mix(uC,vec3(1.),.42*smoothstep(.75,.0,abs(p.x)))*col*st*be*.92; c.rgb+=(uC+.45)*sparks(p,.14,2.8,t)*smoothstep(1.3,.7,abs(p.x))*max(be,on*.4); return c; }`;

export const SWAP_SHADERS = Object.freeze(Object.fromEntries(Object.entries(S).map(([id, go]) => [id, `${HEAD}${go}${TAIL}`])));

/** How long each takes, in ms. */
export const SWAP_MS = Object.freeze({
  burn: 1500, portal: 1400, shatter: 1250, thunder: 1100, smoke: 1500, ink: 1400, pixels: 1000, frost: 1700, slash: 1050, hologram: 1500,
  petals: 1700, shadow: 1900, evolve: 2200, melt: 1500, awaken: 1700, dust: 1800, ripple: 1500, clock: 1600, ritual: 2100
});
export const isSwap = (id) => Object.hasOwn(SWAP_SHADERS, id ?? "");
