import { FRAGMENT_COMMON } from "./material-core.mjs";

/**
 * The light in front of the picture on an item sheet's stage (owner 2026-12-26: "the rarity animations are kinda bums"):
 * sparks, bolts, turning runes, falling glass. It is only ever added light, laid over the card with a screen blend, so
 * black means nothing there. Each rarity in fronts.mjs is `vec3 fx_(vec2 p, F f, inout vec3 rim)`: what it returns stays
 * off the name, `rim` is light on the card's own outline. Lengths are CSS pixels, y down.
 */
export const FRONT_HEAD = `${FRAGMENT_COMMON}
struct F{ vec2 a; float r,an,e,s; };
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float glow(float d,float w){ return smoothstep(w+.7,w-.5,d)+gs(d,w*4.+1.5)*.30; }
/* a four-pointed star */
float star(vec2 d,float s){ d=abs(d); return gs(length(d),s*.20)+(exp(-d.x/(s*.30))*gs(d.y,max(.7,s*.05))+exp(-d.y/(s*.30))*gs(d.x,max(.7,s*.05)))*.9; }
/* n sparks going up (1) or down (-1): v speed, w width, b how much they sway, colour a turning into z */
vec3 rise(vec2 p,int n,float up,float v,float w,float b,vec3 a,vec3 z){ vec3 c=vec3(0.); for(int i=0;i<n;i++){ float k=float(i),q=h1(k+5.7),L=uT*v*(.7+.7*h1(k+.3))+h1(k+9.1),f=fract(L),g=floor(L);
  float x=uR.x*(.22+.80*h1(k*3.1+g*1.7)),m=f*6.+k*2.4; vec2 e=vec2(x+sin(m)*b*(.4+f),up>0.?uHead+8.-f*(uHead+24.):-14.+f*(uHead+22.)); float W=w*(.55+1.1*q*q);
  float d=seg(p,e,e+vec2(-cos(m)*b*.05,up)*(2.+22.*v*W)); c+=mix(a,z,smoothstep(0.,.7,f)+.2*q)*glow(d,W)*smoothstep(0.,.10,f)*smoothstep(1.,.45,f)*(.70+.30*sin(uT*(4.+8.*q)+k)); } return c; }
/* the same very close to the eye: large and out of focus */
vec3 bokeh(vec2 p,int n,float up,float v,float w,vec3 a){ vec3 c=vec3(0.); for(int i=0;i<n;i++){ float k=float(i)+40.,L=uT*v*(.7+.6*h1(k))+h1(k+2.2),f=fract(L),g=floor(L); vec2 e=vec2(uR.x*(.30+.75*h1(k*2.7+g))+sin(f*4.+k)*16.,up>0.?uHead+20.-f*(uHead+50.):-26.+f*(uHead+50.));
  float W=w*(.7+.7*h1(k+7.)),d=length(p-e); c+=a*(smoothstep(W+2.,W-2.,d)*.16+smoothstep(W*1.05,W*.9,d)*smoothstep(W*.7,W*.98,d)*.14)*sin(f*PI); } return c; }
/* flat pieces that turn over as they fall: leaves, gold leaf, broken glass */
vec3 tumble(vec2 p,int n,float v,float S,float ro,vec3 a,vec3 z){ vec3 c=vec3(0.); for(int i=0;i<n;i++){ float k=float(i),q=h1(k+3.3),L=uT*v*(.7+.6*h1(k+.8))+h1(k+6.6),f=fract(L),g=floor(L); vec2 e=vec2(uR.x*(.24+.82*h1(k*3.7+g*1.3))+sin(f*5.+k)*20.,-14.+f*(uHead+24.));
  float fl=cos(uT*(1.2+1.8*q)+k*3.); vec2 u=rot(k*2.+uT*(.5+.6*q))*(p-e); u.y/=max(.16,abs(fl)); float s=S*(.5+.9*q),d=mix(abs(u.x)+abs(u.y)*1.5,length(vec2(u.x*.8,u.y*1.8))+abs(u.x)*.2,ro)-s;
  c+=mix(a,z,h1(k+g*2.9))*(smoothstep(.8,-.8,d)*(.30+.70*abs(fl))+pow(abs(fl),14.)*gs(max(d,0.),5.)*.55)*smoothstep(0.,.12,f)*smoothstep(1.,.75,f); } return c; }
/* stars that flash at places round the picture */
vec3 glints(vec2 p,int n,float v,float S,vec3 a){ vec3 c=vec3(0.); for(int i=0;i<n;i++){ float k=float(i),L=uT*v*(.8+.4*h1(k+2.))+h1(k),f=fract(L),g=floor(L); vec2 e=uArt+(vec2(h1(k*1.3+g*2.3),h1(k*1.9+g+4.))-.5)*vec2(210.,150.); float b=pow(sin(f*PI),5.); c+=a*star(rot(.12)*(p-e),S*(.5+.7*h1(k+g))*(.4+.6*b))*b; } return c; }
/* 1 falling to 0 over len seconds, once every so often; id counts them */
float beat(float every,float len,float off,out float id){ float T=uT+off; id=floor(T/every); float f=mod(T,every)/len; return f<1.?1.-f:0.; }
float bolt(vec2 p,vec2 a,vec2 b,float sd,float am){ vec2 d=b-a; float L=length(d); d/=L; vec2 q=p-a; float u=dot(q,d)/L; if(u<0.||u>1.) return 0.; float w=sin(u*PI),o=((vn(vec2(u*5.,sd))-.5)*1.4+(vn(vec2(u*19.,sd+3.))-.5)*.6)*am*(.25+.75*w),k=abs(dot(q,vec2(-d.y,d.x))-o); return (smoothstep(1.7,.4,k)+gs(k,6.)*.40+gs(k,22.)*.14)*(.45+.55*w); }
/* lightning from the picture outwards, flickering as it dies */
vec3 strike(vec2 p,float every,float off,vec3 a,vec3 z){ float id,b=beat(every,.34,off,id); if(b<=0.) return vec3(0.); float n=h1(id+off)*2.*PI,j=floor(b*7.); vec2 d=vec2(cos(n),sin(n)*.75); float l=bolt(p,uArt+d*34.,uArt+d*(120.+50.*h1(id+2.)),id*3.+j,46.); float m=n+.55; vec2 d2=vec2(cos(m),sin(m)*.75); l+=.6*bolt(p,uArt+d*70.,uArt+d2*140.,id*5.+j,30.); return mix(a,z,clamp(l,0.,1.))*l*(.35+.65*b)*(.6+.4*mod(j,2.))+a*gs(length(p-uArt),90.)*b*.35; }
float rune(vec2 q,float k,float S){ q/=S; if(max(abs(q.x),abs(q.y))>.75) return 0.; float w=1.9/S,a=h1(k),b=h1(k+3.1),g=h1(k+7.7); q.x*=a>.5?1.:-1.; float s=smoothstep(w,w*.3,seg(q,vec2(0.,-.5),vec2(0.,.5))); if(b>.3) s=max(s,smoothstep(w,w*.3,seg(q,vec2(0.,-.5),vec2(.34,-.18)))); if(g>.35) s=max(s,smoothstep(w,w*.3,seg(q,vec2(0.,.1),vec2(.34,-.18)))); if(b<.55) s=max(s,smoothstep(w,w*.3,seg(q,vec2(-.32,.3),vec2(0.,.02)))); if(a<.3) s=max(s,smoothstep(w,w*.3,abs(length(q-vec2(.16,.16))-.14))); return s+gs(max(length(q)-.2,0.),.35)*.12; }
/* signs circling the picture: bright in front of it, gone behind it */
vec3 orbit(vec2 p,float n,float R,float sq,float ti,float v,float S,vec3 a,vec3 z){ vec3 c=vec3(0.); vec2 u=rot(ti)*(p-uArt); for(float k=0.;k<n;k++){ float g=k/n*2.*PI+uT*v,d=sin(g); vec2 e=vec2(cos(g)*R,d*R*sq); float s=S*(1.+.35*d); vec2 q=u-e; float hid=d<0.?smoothstep(54.,84.,length(e)):1.; float w=max(.25,abs(sin(g)*.75+.35)); c+=mix(a,z,.5+.5*d)*rune(vec2(q.x/w,q.y),k+1.,s)*(.62+.45*d)*hid; } return c; }
/* a star falls across */
vec3 meteor(vec2 p,float every,float off,vec3 a){ float id,b=beat(every,.85,off,id); if(b<=0.) return vec3(0.); float f=1.-b; vec2 d=normalize(vec2(-1.,.52)),h=vec2(uR.x*(.62+.5*h1(id)),-12.)+d*f*340.; float L=12.+110.*sin(f*PI),al=clamp(dot(h-p,d)/L,0.,1.); return a*(glow(seg(p,h,h-d*L),1.7*(1.-.85*al))*(1.-al)+star(p-h,20.)*.8)*smoothstep(0.,.25,b); }
/* rays coming down from the top */
float rays(vec2 p,vec2 at,float v){ vec2 d=p-at; float a=atan(d.x,d.y); return smoothstep(.42,.92,vn(vec2(a*8.+uT*v,1.))*.6+vn(vec2(a*21.-uT*v*1.6,5.))*.4)*exp(-length(d)/230.); }
/* light running round the outline */
vec3 frame(F f,float v,float len,float n,vec3 a){ float P=2.*(uR.x+uR.y),r=0.; for(float i=0.;i<n;i++) r+=runr(f.s,mod(uT*v+P*i/n,P),len); return (mix(a,vec3(1.),.45)*gs(f.e-1.4,1.8)+a*gs(f.e,11.)*.42)*r; }
/* the shock of opening, and of using it */
vec3 wave(F f,float s,float k){ float R=26.+340.*(1.-exp(-3.*s)); vec3 c=uN*(ln(f.r-R,2.4)*.8+gs(f.r-R,16.)*.34)*exp(-3.2*s); float ca=(f.an/(2.*PI)+.5)*26.,id=floor(ca),h=h1(id+3.),rr=R*(.55+.65*h),da=(fract(ca)-.5)*2.*PI/26.*f.r+(h-.5)*4.; c+=mix(uC,vec3(1.),.35)*(gs(da,1.5)+gs(da,5.)*.3)*smoothstep(rr-20.-50.*h,rr,f.r)*step(f.r,rr)*exp(-2.6*s); return (c+uC*gs(f.r,120.)*exp(-6.*s)*.75)*k; }
vec3 fx_(vec2 p,F f,inout vec3 rim);
void main(){
  vec2 p=vec2(gl_FragCoord.x,uR.y*uD-gl_FragCoord.y)/uD; o=vec4(0.,0.,0.,1.);
  F f; f.e=min(min(p.x,uR.x-p.x),min(p.y,uR.y-p.y)); if(p.y>uHead+4.&&f.e>34.) return;
  f.a=p-uArt; f.r=length(f.a); f.an=atan(f.a.y,f.a.x); f.s=per(p); vec3 rim=vec3(0.),c=fx_(p,f,rim);
  float sec=uOpen/1.9; if(uOpen<2.98) c+=wave(f,sec,BURST); if(uHit>0.&&uHit<1.4) c+=wave(f,uHit,1.);
  c*=smoothstep(uHead+3.,uHead-12.,p.y)*(1.-.86*smoothstep(uR.x*.64,uR.x*.48,p.x)*smoothstep(uHead-98.,uHead-68.,p.y));
  o=vec4(max((c+rim*smoothstep(.1,.7,sec))*min(uLook.x,1.6)*uPow,0.),1.);
}
`;
