/**
 * The shared part of every rarity material (board 129): noise, the edge of the painted shape, light, and the frame of
 * the program each material in materials.mjs plugs into with `vec3 mat_(vec2 p, X x)`.
 * Units are CSS pixels times uZ (a tile shows the pattern smaller), y down; x.e is always in plain CSS pixels.
 * uMode: 0 a card (and the light in front of one) · 1 a tile (inventory, hotbar) · 2 a strip (a name plate) · 3 ink (letters filled with the material) · 4 a token ring
 * (round: uS is its inner radius, the outline is its two edges).
 */
export const MODES = Object.freeze({ card: 0, front: 0, tile: 1, strip: 2, ink: 3, ring: 4 });

export const VERTEX = `#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;

export const UNIFORMS = Object.freeze(["uR", "uP", "uArt", "uD", "uZ", "uT", "uOpen", "uHit", "uPow", "uHead", "uSeed", "uC", "uN", "uMode", "uLook", "uG", "uB", "uS"]);

/** Noise, distances and the outline: shared with the light in front (front-core.mjs). */
export const FRAGMENT_COMMON = `#version 300 es
precision highp float; precision highp int;
out vec4 o;
uniform vec2 uR, uP, uArt; uniform float uD, uZ, uT, uOpen, uHit, uPow, uHead, uSeed, uS; uniform vec3 uC, uN, uLook;
uniform int uMode; uniform ivec2 uG; uniform uvec2 uB;
#define PI 3.14159265
float h1(float n){ return fract(sin(n*127.1+uSeed)*43758.5453); }
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)+uSeed*.013); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h2(p); return vec2(n,h2(p+n+17.3)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
float rid(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*(1.-abs(2.*vn(p)-1.)); p=mat2(1.6,1.2,-1.2,1.6)*p+7.7; a*=.5; } return s; }
/* x = distance to the cell border, y = distance to the centre, zw = cell id */
vec4 vor(vec2 x, float j){ vec2 n=floor(x),f=fract(x),mg,mr; float md=8.;
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){ vec2 g=vec2(b,a),r=g+.5+(h22(n+g)-.5)*j-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;} }
  float e=8.; for(int a=-2;a<=2;a++)for(int b=-2;b<=2;b++){ vec2 g=mg+vec2(b,a),r=g+.5+(h22(n+g)-.5)*j-f; if(dot(mr-r,mr-r)>1e-5) e=min(e,dot(.5*(mr+r),normalize(r-mr))); }
  return vec4(e,sqrt(md),n+mg); }
float ln(float d,float w){ return 1.-smoothstep(w*.5-.5,w*.5+.5,abs(d)); }
float gs(float d,float s){ return exp(-d*d/(s*s)); }
float seg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.)); }
/* An item can be any set of grid cells (an L, a cross): uG columns and rows, uB one bit per cell, uS the cell's size. */
bool cel(ivec2 c){ if(c.x<0||c.y<0||c.x>=uG.x||c.y>=uG.y) return false; int i=c.y*8+c.x; return (((i<32?uB.x:uB.y)>>uint(i&31))&1u)==1u; }
/* Distance to the outline: of the box, or of the item's own shape. */
float edge(vec2 p){ if(uMode==3) return 1e3; if(uMode==4){ float r=length(p-uR*.5); return min(abs(r-uS),abs(r-uS*1.1848)); } if(uG.x==0) return min(min(p.x,uR.x-p.x),min(p.y,uR.y-p.y));
  float d=1e3; for(int y=-1;y<=uG.y;y++)for(int x=-1;x<=uG.x;x++){ ivec2 c=ivec2(x,y); if(cel(c)) continue; vec2 lo=vec2(c)*uS; d=min(d,length(max(max(lo-p,p-lo-uS),0.))); } return d; }
/* Distance to the two sides of the nearest corner that sticks out (rivets, brackets, corner plates sit there). */
vec2 cq(vec2 p){ if(uMode>1) return vec2(1e3); if(uG.x==0) return min(p,uR-p)/uZ;
  ivec2 c=ivec2(floor(p/uS)); vec2 f=p-vec2(c)*uS,q=vec2(1e3); if(!cel(c+ivec2(-1,0))) q.x=f.x; if(!cel(c+ivec2(1,0))) q.x=min(q.x,uS-f.x); if(!cel(c+ivec2(0,-1))) q.y=f.y; if(!cel(c+ivec2(0,1))) q.y=min(q.y,uS-f.y); return q/uZ; }
/* where along the border this pixel is, clockwise from the top left */
float per(vec2 p){ if(uG.x>0||uMode==4){ vec2 d=p-uR*.5; return (atan(d.y,d.x)/(2.*PI)+.5)*2.*(uR.x+uR.y); }
  float t=p.y,r=uR.x-p.x,b=uR.y-p.y,l=p.x,m=min(min(t,r),min(b,l)); return m==t?p.x : m==r?uR.x+p.y : m==b?uR.x*2.+uR.y-p.x : uR.x*2.+uR.y*2.-p.y; }
/* a light running round the border: 1 at the head, fading over len behind it */
float runr(float s,float at,float len){ float L=2.*(uR.x+uR.y),d=mod(at-s,L); return smoothstep(len,8.,d)*smoothstep(0.,8.,d)*step(d,len); }
vec3 iri(float t){ return .62+.38*cos(6.2831*(t+vec3(0.,.33,.67))); }
const vec3 S1=vec3(.051,.071,.125), S0=vec3(.027,.035,.059);
vec3 ground(vec2 p,vec3 c,float k){ float y=uMode==0?p.y/uR.y:.25*p.y/uR.y; vec3 a=mix(S1,c,.30*k),b=mix(S1,c,.12*k); return mix(mix(a,b,smoothstep(0.,.34,y)),S0,smoothstep(.34,1.,y)); }`;
export const FRAGMENT_HEAD = `${FRAGMENT_COMMON}
struct X{ vec2 u; float e,s,q,lit,op; vec2 l,a; float r; };
vec3 mat_(vec2 p, X x);
void main(){
  vec2 p=vec2(gl_FragCoord.x,uR.y*uD-gl_FragCoord.y)/uD;
  X x; x.u=p/100.; x.e=edge(p)/uZ; x.s=per(p);
  float head=1.-smoothstep(uHead-30.,uHead+26.,p.y);
  if(uMode==0){ x.q=mix(.13,1.,head)*mix(mix(.26,1.,smoothstep(80.,255.,p.x)),1.,1.-head); x.q=mix(x.q,max(x.q,.55),uLook.z); }
  else x.q=uMode==1?mix(1.,.50,smoothstep(1.,9.,x.e)):uMode==2?mix(.55,.30,smoothstep(0.,10.,x.e)):1.;
  x.l=uP; x.lit=gs(length(p-uP),uMode==0?130.:70.);
  x.a=p-uArt; x.r=length(x.a);
  x.op=smoothstep(0.,1.,(uOpen*1.6-x.r/uR.y)*2.5);
  vec3 c=mat_(p,x);
  if(uMode==3){ const vec3 L=vec3(.3,.59,.11); float n=dot(uN,L),g=dot(c,L); c=uN*(.86+.5*smoothstep(.1,.75,g))+(c-g)*1.35; c+=vec3(1.)*smoothstep(.5,1.,g)*.28; float m=dot(c,L); c*=max(1.,n*.84/max(m,.02)); o=vec4(clamp(c,0.,1.),1.); return; }
  if(uMode==4){ const vec3 L=vec3(.3,.59,.11); float g=dot(c,L); vec3 k=uC*(.42+.95*smoothstep(.04,.62,g))+(c-g)*1.25+vec3(.8)*smoothstep(.55,1.,g)*.4; float a=x.s/(2.*(uR.x+uR.y));
    float sw=pow(.5+.5*cos(6.2831853*(a-uT*.11)),30.)+.6*pow(.5+.5*cos(6.2831853*(a+.5-uT*.11)),40.); c=mix(k,c*1.4,.30)+mix(uC,vec3(1.),.55)*sw*.55; o=vec4(clamp(c,0.,1.),1.); return; }
  float w=x.r-uHit*820.; float hit=(uHit>0.&&uHit<1.4)?(gs(w,46.)*(1.-uHit/1.4)):0.;
  c+=uC*hit*.55+hit*.10;
  vec3 g0=ground(p,uC,.7); c=mix(g0+(c-g0)*uLook.x,c,1.-smoothstep(5.,9.,x.e)); c*=1.+uLook.y*.5;
  float g=dot(c,vec3(.3,.59,.11)); c=mix(mix(c,vec3(g)*vec3(.78,.86,1.),.82)*.62,c,uPow);
  c+=(h2(p+fract(uT))-.5)/200.;
  o=vec4(c,1.);
}
`;
