/* 3D-Nala in reinem WebGL2: jedes Haar ist ein eigener, gebogener Streifen.
   Modell und Grundlicht sind vorgerechnet (werkzeug/modell-bauen.py). */
(function () {
  'use strict';
  const N = (window.Nala = window.Nala || {});

  // ---------------------------------------------------------------- Mathe
  const klemme = (x, a, b) => Math.min(b, Math.max(a, x));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mal = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const einheit = (a) => mal(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
  // Weiche Annäherung, unabhängig von der Bildrate
  const folge = (ist, soll, tempo, dt) => ist + (soll - ist) * (1 - Math.exp(-tempo * dt));

  // ---------------------------------------------------------------- Shader
  const KOPF = `#version 300 es
precision highp float;`;

  // Gemeinsame Bewegung für Haut, Haare, Augen und Nase
  const BEWEGUNG = `
uniform mat4 uVP; uniform vec3 uAuge; uniform float uZeit, uAtem, uSchwanz;
uniform vec3 uKopf; uniform vec2 uOhr;
uniform vec3 uOhrA; uniform vec3 uSchwanzA;
vec3 dreheX(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}
vec3 dreheY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);}
vec3 dreheZ(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);}
const vec3 HALS=vec3(0.,1.24,.10);
vec3 bewege(vec3 p,float kopf,float schwanz,float ohr,float seite){
  if(ohr>0.){vec3 a=vec3(uOhrA.x*seite,uOhrA.yz);float w=seite<0.?uOhr.x:uOhr.y;
    p=a+dreheZ(dreheX(p-a,-w*.5*ohr),-seite*w*ohr);}
  if(schwanz>0.){p=uSchwanzA+dreheY(p-uSchwanzA,uSchwanz*schwanz);p.y+=abs(uSchwanz)*.10*schwanz*schwanz;}
  if(kopf>0.){vec3 w=uKopf*kopf;p=HALS+dreheY(dreheX(dreheZ(p-HALS,w.z),w.y),w.x);}
  vec3 b=p-vec3(0.,.78,.06);float f=exp(-dot(b,b)*3.2);
  p+=vec3(b.x,b.y*.35,b.z)*f*uAtem*.045;p.y+=uAtem*.006*smoothstep(.4,1.2,p.y);
  return p;
}`;

  const HAAR_VS = KOPF + BEWEGUNG + `
uniform vec3 uBO; uniform float uBS, uBreite, uMinBreite;
uniform vec4 uHand; uniform vec3 uHandR;
layout(location=0) in vec2 aEcke;            // t entlang des Haars, Seite
layout(location=1) in vec3 aP; layout(location=2) in vec2 aW;
layout(location=3) in vec3 aA; layout(location=7) in float aL;
layout(location=4) in vec3 aB; layout(location=8) in float aOhr;
layout(location=5) in vec4 aC0; layout(location=6) in vec4 aC1;
out vec3 vF;
void main(){
  float t=aEcke.x, L=aL*.5, licht=aC0.w, ohr=aOhr;
  vec3 p0=aP*uBS+uBO, p1=p0+aA*L, p2=p0+aB*L;
  float z=fract(sin(float(gl_InstanceID)*12.9898)*43758.547);
  float zz=fract(z*57.31);
  // Geschwisterhaar daneben setzen, zur Spitze hin wieder gebuendelt
  vec3 vs=vec3(z,zz,fract(zz*91.7))-.5;
  float ab=mix(.006,.017,smoothstep(.03,.14,L));
  p0+=vs*ab; p1+=vs*ab*1.1; p2+=vs*ab*.7+(p2-p1)*(zz-.5)*.28;
  // Wind und leichte Naturwelle, nur in langem Fell
  float lang=smoothstep(.05,.2,L);
  vec3 wind=vec3(sin(uZeit*1.3+p0.y*3.+p0.z*2.+z*1.5),.25*sin(uZeit*1.9+p0.x*4.),cos(uZeit*1.1+p0.x*3.+z));
  p2+=wind*L*.055*lang; p1+=wind*L*.015*lang;
  // Streichelnde Hand legt das Fell um
  float h=uHand.w*exp(-dot(p1-uHand.xyz,p1-uHand.xyz)*26.);
  p2+=uHandR*h*L*.8; p1+=uHandR*h*L*.25;
  float u=1.-t;
  vec3 p=u*u*p0+2.*u*t*p1+t*t*p2;
  vec3 T=2.*u*(p1-p0)+2.*t*(p2-p1);
  vec3 q=normalize(cross(T,vec3(z-.5,.7,zz-.5))+1e-5);
  float brust=smoothstep(1.2,.9,p0.y)*smoothstep(.0,.2,p0.z);
  float ph=dot(p0,vec3(41.,13.,29.));   // Nachbarn schwingen gemeinsam: Straehnen statt Einzeldraht
  p+=q*sin(t*(7.+3.*zz)+ph+z*1.4)*L*mix(.022,.050,brust)*lang*t;
  float s=p0.x<0.?-1.:1.;
  vec3 w0=bewege(p,aW.x,aW.y,ohr,s);
  vec3 w1=bewege(p+normalize(T+1e-6)*.006,aW.x,aW.y,ohr,s);
  T=normalize(w1-w0+1e-7);
  vec3 V=normalize(uAuge-w0);
  float weg=distance(uAuge,w0);
  vec3 quer=normalize(cross(T,V)+1e-6);
  float br=aC1.w*.02*uBreite*(1.-t*t*.92);
  br=max(br,uMinBreite*weg*(1.-t*.8));
  w0+=quer*aEcke.y*br*.5;
  gl_Position=uVP*vec4(w0,1.);
  // Licht: Verdeckung vorgerechnet, Glanz entlang der Haarrichtung (Kajiya-Kay)
  vec3 c0=aC0.rgb,c1=aC1.rgb;
  vec3 c=mix(c0*c0,c1*c1,smoothstep(.0,.85,t));
  vec3 S=normalize(vec3(-.55,.95,.80));
  float li=licht*mix(mix(.84,.58,lang),mix(1.02,1.12,lang),smoothstep(0.,.75,t));
  li=mix(li,.74,.50*smoothstep(.35,.7,dot(c,vec3(.3,.6,.1))));   // helles Fell streut Licht in den Schatten
  vec3 H=normalize(S+V);
  float th=dot(T,H+.0), sn=sqrt(max(0.,1.-th*th));
  float th2=dot(T,normalize(H+T*.12)), sn2=sqrt(max(0.,1.-th2*th2));
  float hellig=dot(c,vec3(.3,.6,.1));
  vec3 glanz=vec3(1.,.96,.90)*pow(sn,60.)*.022+c*pow(sn2,14.)*.26;
  vec3 tag=mix(vec3(1.02,.97,.92),vec3(1.07,1.01,.94),smoothstep(.15,.75,licht));
  c=c*tag*(li*li*1.10+li*.50)*mix(.88,1.10,zz)+glanz*licht*licht*(.35+t*.8);
  // zarter Lichtsaum am Umriss
  float saum=pow(1.-abs(dot(normalize(w0-vec3(0.,w0.y,w0.z*.4)+1e-4),V)),3.);
  c+=(c*.5+.012)*saum*t*.6;
  vF=c;
}`;
  const HAAR_FS = KOPF + `
in vec3 vF; out vec4 aus;
void main(){vec3 c=vF;c=c/(1.+max(max(c.r,c.g),c.b)*.38)*1.22;aus=vec4(sqrt(clamp(c,0.,1.)),1.);}`;

  const HAUT_VS = KOPF + BEWEGUNG + `
uniform vec3 uBO; uniform float uBS;
layout(location=0) in vec3 aP; layout(location=1) in vec2 aW; layout(location=2) in float aLicht; layout(location=3) in vec4 aC;
out vec3 vF;
void main(){
  vec3 p=aP*uBS+uBO; float s=p.x<0.?-1.:1.;
  gl_Position=uVP*vec4(bewege(p,aW.x,aW.y,aC.w,s),1.);
  float li=aLicht; vec3 c=aC.rgb*aC.rgb;
  vF=c*(li*li*1.5+li*.4);
}`;

  // Augen und Nase: verformte Kugeln
  const KUGEL_VS = KOPF + BEWEGUNG + `
uniform vec3 uMitte, uMass; uniform float uSeite, uArt;
layout(location=0) in vec3 aP;
out vec3 vL, vW, vN;
void main(){
  vec3 q=aP;
  if(uArt>.5){ // Nase: oben breit, unten schmal, Mittelfurche, Nasenloecher
    q.x*=mix(.70,1.06,smoothstep(-1.,.35,q.y));
    q.z*=1.-.10*smoothstep(.2,1.,q.y);
    float f=exp(-q.x*q.x*90.)*smoothstep(.35,-.3,q.y)*step(0.,q.z);q.z-=f*.13;
    vec2 n=vec2(abs(q.x)-.47,q.y+.10);float l=exp(-dot(n*vec2(1.,1.35),n*vec2(1.,1.35))*26.)*step(0.,q.z);q-=aP*l*.30;
  }
  vec3 p=uMitte+q*uMass; vL=q;
  vec3 a=bewege(p,1.,0.,0.,uSeite), k=uArt>.5?normalize(aP/uMass*uMass.y):aP;
  vec3 b=bewege(p+k*.01,1.,0.,0.,uSeite);
  vW=a; vN=b-a; gl_Position=uVP*vec4(a,1.);
}`;
  const KUGEL_FS = KOPF + `
in vec3 vL, vW, vN; out vec4 aus;
uniform vec3 uAuge, uBlick; uniform float uLid, uSeite, uArt;
float w(float a,float b,float x){return smoothstep(a,b,x);}
void main(){
  vec3 V=normalize(uAuge-vW), S=normalize(vec3(-.55,.95,.80)), c;
  if(uArt>.5){
    vec3 n=normalize(cross(dFdx(vW),dFdy(vW)));n=normalize(mix(n,normalize(vN),.72));
    // feine, feuchte Narbung
    vec2 g=vL.xy*24.;float k=sin(g.x+sin(g.y*1.3))*sin(g.y+sin(g.x*1.7));
    n=normalize(n+vec3(k*.10,sin(g.x*1.9)*k*.10,0.));
    float d=max(0.,dot(n,S));vec3 H=normalize(S+V);
    c=vec3(.017,.015,.018)*(.55+d*1.5);
    c+=vec3(.75,.85,1.)*(pow(max(0.,dot(n,H)),26.)*.20+pow(max(0.,dot(n,H)),110.)*.35);
    c+=vec3(.10,.12,.15)*pow(1.-max(0.,dot(n,V)),3.)*.55*w(-.6,.5,n.y);
    vec2 m=vec2(abs(vL.x)-.47,vL.y+.10);
    c*=mix(.05,1.,w(.012,.075,dot(m*vec2(1.,1.35),m*vec2(1.,1.35))));
    c*=mix(.35,1.,w(.0,.09,abs(vL.x))+w(-.2,.25,vL.y));
  }else{
    vec3 n=normalize(vL);float ax=n.x*uSeite;                    // + = aussen
    float x=ax*.99+n.y*.13, y=n.y*.99-ax*.13;                    // Winkel aussen angehoben
    // Mandelform; das Oberlid deckt den oberen Teil ab
    float ob=mix(-.54,.60-.56*x*x,uLid), un=-.56+.55*x*x;
    float a=acos(clamp(dot(n,normalize(uBlick)),-1.,1.));
    vec3 iris=vec3(.034,.016,.009)*mix(.6,2.0,w(.30,-.55,y));
    c=mix(vec3(.0025),iris,w(.36,.50,a));
    c=mix(c,vec3(.006,.004,.004),w(.62,.80,a));
    vec3 R=reflect(-V,n);
    c+=vec3(.42,.47,.52)*w(.35,.95,R.y)*.045;
    float f=w(.955,.976,dot(R,normalize(vec3(-.30,.50,.80))));c+=vec3(1.,.98,.95)*f*.85;    // ein Glanzpunkt
    c*=mix(.25,1.,w(.0,.26,ob-y));
    vec3 lid=vec3(.0055,.004,.0038);
    float zu=w(-.02,.03,max(y-ob,un-y));vec3 fell=vec3(.040,.024,.016);
    c=mix(c,mix(lid,fell,w(.09,.26,max(y-ob,un-y))),zu);
    // feuchter Lidrand unten
    c+=vec3(.05,.045,.042)*w(.05,.0,abs(y-un-.01))*w(.75,.3,abs(x))*uLid;
  }
  c=c/(1.+max(max(c.r,c.g),c.b)*.38)*1.22;aus=vec4(sqrt(clamp(c,0.,1.)),1.);
}`;

  const SCHATTEN_VS = KOPF + `
uniform mat4 uVP; layout(location=0) in vec2 aP; out vec2 vP;
void main(){vP=aP;gl_Position=uVP*vec4(aP.x,0.,aP.y,1.);}`;
  const SCHATTEN_FS = KOPF + `
in vec2 vP; out vec4 aus; uniform float uSchwanz;
float fleck(vec2 m,vec2 r){vec2 d=(vP-m)/r;return exp(-dot(d,d)*1.6);}
void main(){
  float a=fleck(vec2(.05,-.25),vec2(.75,.85))*.50+fleck(vec2(.22,-.45),vec2(1.15,1.0))*.20;
  a+=fleck(vec2(-.15,.30),vec2(.17,.20))*.38+fleck(vec2(.15,.30),vec2(.17,.20))*.38;
  a+=fleck(vec2(.52+uSchwanz*.1,-.72),vec2(.40,.32))*.32;
  a*=smoothstep(2.1,1.0,length(vP-vec2(.1,-.25)));
  aus=vec4(vec3(.01,.03,.035)*a,min(a,.72));
}`;

  // ---------------------------------------------------------------- Zonen
  // k = 1: bewegt sich mit dem Kopf. n = Richtung, aus der die Stelle zu sehen ist.
  const ZONEN = {
    kopf:    { p: [0, 1.67, .33],     n: [0, .7, .5],    k: 1, r: .20 },
    augen:   { p: [.10, 1.47, .55],   n: [.3, .1, 1],    k: 1, r: .10 },
    ohren:   { p: [.21, 1.70, .30],   n: [.4, .3, .6],   k: 1, r: .14 },
    zaehne:  { p: [0, 1.30, .70],     n: [0, -.1, 1],    k: 1, r: .13 },
    nacken:  { p: [-.10, 1.30, -.16], n: [-.5, .5, -.8], k: 0, r: .24 },
    brust:   { p: [0, .93, .46],      n: [0, .1, 1],     k: 0, r: .30 },
    bauch:   { p: [-.36, .50, .02],   n: [-1, 0, .3],    k: 0, r: .28 },
    fell:    { p: [.40, .78, -.10],   n: [1, .25, -.05], k: 0, r: .36 },
    pfoten:  { p: [-.15, .09, .42],   n: [-.1, .3, 1],   k: 0, r: .17 },
    schwanz: { p: [.52, .20, -.80],   n: [.7, .4, -.45], k: 0, r: .26 }
  };
  // Zusätzliche Trefferkugeln, damit auch Zwischenräume reagieren
  const TREFFER = [
    { zone: 'ohren', p: [-.21, 1.70, .30], k: 1, r: .14 },
    { zone: 'augen', p: [-.10, 1.47, .54], k: 1, r: .10 },
    { zone: 'kopf', p: [0, 1.45, .30], k: 1, r: .27 },
    { zone: 'pfoten', p: [.15, .09, .36], k: 0, r: .17 },
    { zone: 'nacken', p: [0, 1.15, 0], k: 0, r: .32 },
    { zone: 'brust', p: [0, .75, .20], k: 0, r: .38 },
    { zone: 'fell', p: [0, .55, -.38], k: 0, r: .44 },
    { zone: 'fell', p: [-.25, .75, -.05], k: 0, r: .32 },
    { zone: 'schwanz', p: [.66, .15, -.50], k: 0, r: .20 }
  ].concat(Object.keys(ZONEN).map((z) => Object.assign({ zone: z }, ZONEN[z])));

  // Kamera-Ziele für fokus(): Drehung, Neigung, Abstand, Blickpunkt
  const FOKUS = {
    kopf: [0, .22, .62, [0, 1.45, .2]], augen: [.05, .10, .36, [0, 1.42, .3]], ohren: [.35, .20, .42, [.1, 1.6, .2]],
    zaehne: [.35, .02, .36, [0, 1.32, .4]], nacken: [-2.45, .32, .68, [0, 1.2, -.05]], brust: [.08, .06, .66, [0, .92, .2]],
    bauch: [-1.15, .06, .70, [0, .6, 0]], fell: [1.35, .20, .74, [0, .8, -.1]], pfoten: [-.15, .30, .56, [0, .25, .25]],
    schwanz: [2.2, .38, .70, [.25, .3, -.55]]
  };
  const KINDER = 2; // gezeichnete Haare je gespeichertem Haar
  const START = { gier: -.32, nick: .10 };

  // ---------------------------------------------------------------- Daten
  let daten = null;
  function entpacke(b64) {
    const s = atob(b64), n = s.length, a = new Uint8Array(n);
    for (let i = 0; i < n; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function ladeDaten() {
    if (daten) return daten;
    const m = N.modell;
    if (!m || !m.haarDaten) return null;
    const alt = [0, 1.43, .30];
    for (const z of new Set(TREFFER.concat(Object.values(ZONEN)))) if (z.k) { z.p = plus(m.kopf, mal(sub(z.p, alt), m.ks)); z.r *= m.ks; }
    daten = { m, haare: entpacke(m.haarDaten), punkte: entpacke(m.punktDaten), index: entpacke(m.indexDaten) };
    m.haarDaten = m.punktDaten = m.indexDaten = null; // Textfassung freigeben
    return daten;
  }
  function kugel(b, l) {
    const p = [], ix = [];
    for (let i = 0; i <= b; i++) for (let j = 0; j <= l; j++) {
      const t = i / b * Math.PI, f = j / l * Math.PI * 2;
      p.push(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f));
    }
    for (let i = 0; i < b; i++) for (let j = 0; j < l; j++) {
      const a = i * (l + 1) + j, c = a + l + 1;
      ix.push(a, a + 1, c, a + 1, c + 1, c);
    }
    return { p: new Float32Array(p), ix: new Uint16Array(ix) };
  }

  // ---------------------------------------------------------------- Zeichner
  function baueZeichner(gl, d) {
    const programm = (vs, fs) => {
      const pr = gl.createProgram();
      for (const [art, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(art);
        gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); gl.deleteShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
      }
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('Programm: ' + gl.getProgramInfoLog(pr));
      const u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(pr, i); u[a.name] = gl.getUniformLocation(pr, a.name); }
      return { pr, u };
    };
    const puffer = (ziel, inhalt) => { const b = gl.createBuffer(); gl.bindBuffer(ziel, b); gl.bufferData(ziel, inhalt, gl.STATIC_DRAW); return b; };
    const attr = (ort, n, typ, norm, schritt, ab, teiler) => {
      gl.enableVertexAttribArray(ort); gl.vertexAttribPointer(ort, n, typ, norm, schritt, ab);
      if (teiler) gl.vertexAttribDivisor(ort, teiler);
    };
    const haar = programm(HAAR_VS, HAAR_FS), haut = programm(HAUT_VS, HAAR_FS);
    const rund = programm(KUGEL_VS, KUGEL_FS), boden = programm(SCHATTEN_VS, SCHATTEN_FS);

    // Ein Haar: 4 Stufen, Spitze läuft zusammen (Dreiecksstreifen)
    const st = []; for (let i = 0; i < 4; i++) { const t = i / 4; st.push(t, -1, t, 1); } st.push(1, 0);
    const vaoHaar = gl.createVertexArray(); gl.bindVertexArray(vaoHaar);
    puffer(gl.ARRAY_BUFFER, new Float32Array(st)); attr(0, 2, gl.FLOAT, false, 8, 0);
    puffer(gl.ARRAY_BUFFER, d.haare);
    attr(1, 3, gl.UNSIGNED_SHORT, true, 24, 0, KINDER); attr(2, 2, gl.UNSIGNED_BYTE, true, 24, 6, KINDER);
    // Richtung hat Vorzeichen, Länge und Ohr-Gewicht nicht: getrennt einlesen
      attr(3, 3, gl.BYTE, true, 24, 8, KINDER); attr(7, 1, gl.UNSIGNED_BYTE, true, 24, 11, KINDER);
      attr(4, 3, gl.BYTE, true, 24, 12, KINDER); attr(8, 1, gl.UNSIGNED_BYTE, true, 24, 15, KINDER);
      attr(5, 4, gl.UNSIGNED_BYTE, true, 24, 16, KINDER); attr(6, 4, gl.UNSIGNED_BYTE, true, 24, 20, KINDER);

      const vaoHaut = gl.createVertexArray(); gl.bindVertexArray(vaoHaut);
      puffer(gl.ARRAY_BUFFER, d.punkte);
      attr(0, 3, gl.UNSIGNED_SHORT, true, 16, 0); attr(1, 2, gl.UNSIGNED_BYTE, true, 16, 6);
      attr(2, 1, gl.UNSIGNED_BYTE, true, 16, 11); attr(3, 4, gl.UNSIGNED_BYTE, true, 16, 12);
      puffer(gl.ELEMENT_ARRAY_BUFFER, d.index);

      const k = kugel(28, 40), vaoRund = gl.createVertexArray(); gl.bindVertexArray(vaoRund);
      puffer(gl.ARRAY_BUFFER, k.p); attr(0, 3, gl.FLOAT, false, 12, 0); puffer(gl.ELEMENT_ARRAY_BUFFER, k.ix);

      const vaoBoden = gl.createVertexArray(); gl.bindVertexArray(vaoBoden);
      puffer(gl.ARRAY_BUFFER, new Float32Array([-2.2, -2.5, 2.4, -2.5, -2.2, 2.1, 2.4, 2.1])); attr(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);

      const m = d.m;
      const gemeinsam = (P, z) => {
        const u = P.u;
        gl.uniformMatrix4fv(u.uVP, false, z.vp); gl.uniform3fv(u.uAuge, z.auge); gl.uniform1f(u.uZeit, z.zeit);
        gl.uniform1f(u.uAtem, z.atem); gl.uniform1f(u.uSchwanz, z.schwanz); gl.uniform3fv(u.uKopf, z.kopf); gl.uniform2fv(u.uOhr, z.ohr);
        gl.uniform3fv(u.uOhrA, m.ohr); gl.uniform3fv(u.uSchwanzA, m.schwanz);
        gl.uniform3fv(u.uBO, m.bo); gl.uniform1f(u.uBS, m.bs);
      };
      return function zeichne(z) {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
        gl.useProgram(boden.pr); gl.uniformMatrix4fv(boden.u.uVP, false, z.vp); gl.uniform1f(boden.u.uSchwanz, z.schwanz);
        gl.bindVertexArray(vaoBoden); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);

        gl.useProgram(haut.pr); gemeinsam(haut, z);
        gl.bindVertexArray(vaoHaut); gl.drawElements(gl.TRIANGLES, m.dreiecke * 3, gl.UNSIGNED_SHORT, 0);

        gl.useProgram(rund.pr); gemeinsam(rund, z); gl.bindVertexArray(vaoRund);
        const a = m.auge, h = m.kopf, u = rund.u;
        gl.uniform1f(u.uArt, 0); gl.uniform3fv(u.uMass, [m.ar, m.ar, m.ar]); gl.uniform1f(u.uLid, z.lid);
        for (const s of [-1, 1]) {
          gl.uniform1f(u.uSeite, s); gl.uniform3fv(u.uMitte, [h[0] + a[0] * s, h[1] + a[1], h[2] + a[2]]);
          gl.uniform3fv(u.uBlick, einheit([z.blick[0] + s * .16, z.blick[1], 1]));
          gl.drawElements(gl.TRIANGLES, k.ix.length, gl.UNSIGNED_SHORT, 0);
        }
        gl.uniform1f(u.uArt, 1); gl.uniform1f(u.uSeite, 1); gl.uniform3fv(u.uMitte, m.nase); gl.uniform3fv(u.uMass, m.nmass);
        gl.drawElements(gl.TRIANGLES, k.ix.length, gl.UNSIGNED_SHORT, 0);

        gl.useProgram(haar.pr); gemeinsam(haar, z);
        gl.uniform1f(haar.u.uBreite, z.breite); gl.uniform1f(haar.u.uMinBreite, z.pixel * .55);
        gl.uniform4fv(haar.u.uHand, z.hand); gl.uniform3fv(haar.u.uHandR, z.handR);
        gl.bindVertexArray(vaoHaar); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 9, z.anzahl * KINDER);
        gl.bindVertexArray(null);
      };
  }

  // ---------------------------------------------------------------- Start
  function starten(canvas, optionen) {
    const o = optionen || {};
    const d = ladeDaten();
    if (!canvas || !d) return null;
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'default' });
    } catch (e) { gl = null; }
    if (!gl) return null;
    let zeichne;
    try { zeichne = baueZeichner(gl, d); } catch (e) { console.warn('3D-Ansicht nicht verfügbar:', e.message); return null; }

    const ruhig = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
    const punkte = (o.punkte || []).filter((p) => ZONEN[p.zone]);
    const hoerer = [], ab = [];
    const lausche = (ziel, art, fn, opt) => { ziel.addEventListener(art, fn, opt); ab.push(() => ziel.removeEventListener(art, fn, opt)); };
    const melde = (fn, ...a) => { if (typeof fn === 'function') try { fn(...a); } catch (e) { console.error(e); } };

    let lebt = true, pausiert = false, imBild = true, verloren = false, raf = 0, bereit = false, neu = true;
    let breitePx = 0, hoehePx = 0, letzte = 0, zeit = 0, letzteMalzeit = 0;
    // Güte: Anteil der Haare und Auflösung
    // Stufen: [Anteil der Haare, höchste Auflösung]. Die gefundene Stufe merkt sich das Gerät, damit der nächste Start gleich flüssig ist.
    const STUFEN = [[1, 2], [1, 1.5], [.75, 1.5], [.55, 1.5], [.42, 1.25], [.3, 1.25], [.2, 1]];
    let stufe = /Android/.test(navigator.userAgent) && (navigator.deviceMemory || 8) <= 4 ? 3 : 0;
    try { const g = Number(localStorage.getItem('nala.hundstufe')); if (STUFEN[g] && g > stufe) stufe = g; } catch (e) { /* dann wird neu gemessen */ }
    let [guete, dprMax] = STUFEN[stufe]; const messung = []; let messAb = 0, lahm = 0;
    // Kamera
    let gier = START.gier, nick = START.nick, zielGier = gier, zielNick = nick, schwung = 0;
    let nah = 1, blickpunkt = [0, .98, -.02], zielFokus = null;
    let kam = null;
    // Lebendigkeit
    const kopf = [0, 0, 0], ohr = [0, 0], blick = [0, 0];
    let zeiger = null, zeigerBis = 0, lid = 1, blinzelAb = 2.2, blinzelZeit = -1, ohrAb = 3.5, ohrZeit = -1, ohrSeite = 0;
    let freude = 0, nickenZeit = -1, wedel = 0, wedelPhase = 0, neigung = 0, neigungAb = 7;
    const hand = [0, 0, 0, 0]; let handR = [0, 0, 0], handSoll = 0;
    let ziehen = null, letzteBewegung = -10;

    // -------------------------------------------------- Kamera
    function rechneKamera() {
      const seiten = breitePx / Math.max(1, hoehePx), fov = 26 * Math.PI / 180, f = 1 / Math.tan(fov / 2);
      // Hund ganz ins Bild, egal ob Hoch- oder Querformat
      const abstand = Math.max(1.12 * f, .98 * f / seiten) * nah + .25;
      const cn = Math.cos(nick), auge = plus(blickpunkt, [Math.sin(gier) * cn * abstand, Math.sin(nick) * abstand, Math.cos(gier) * cn * abstand]);
      if (auge[1] < .12) auge[1] = .12;
      const v = einheit(sub(blickpunkt, auge)), r = einheit(kreuz(v, [0, 1, 0])), h = kreuz(r, v);
      const n = .3, w = 30, a = f / seiten, c = (w + n) / (n - w), e = 2 * w * n / (n - w);
      const t = [-punkt(r, auge), -punkt(h, auge), punkt(v, auge)];
      kam = {
        auge, v, r, h, f, seiten,
        vp: new Float32Array([a * r[0], f * h[0], -c * v[0], v[0], a * r[1], f * h[1], -c * v[1], v[1],
          a * r[2], f * h[2], -c * v[2], v[2], a * t[0], f * t[1], c * t[2] + e, -t[2]])
      };
    }
    function projiziere(p) {
      const q = sub(p, kam.auge), z = punkt(q, kam.v);
      return { x: (punkt(q, kam.r) * kam.f / kam.seiten / z * .5 + .5) * breitePx, y: (.5 - punkt(q, kam.h) * kam.f / z * .5) * hoehePx };
    }
    function kopfDrehen(p, k, richtung) {
      if (!k) return p;
      const HALS = richtung ? [0, 0, 0] : [0, 1.24, .10];
      let [x, y, z] = sub(p, HALS), c, s;
      c = Math.cos(kopf[2]); s = Math.sin(kopf[2]); [x, y] = [c * x - s * y, s * x + c * y];
      c = Math.cos(kopf[1]); s = Math.sin(kopf[1]); [y, z] = [c * y - s * z, s * y + c * z];
      c = Math.cos(kopf[0]); s = Math.sin(kopf[0]); [x, z] = [c * x + s * z, -s * x + c * z];
      return plus([x, y, z], HALS);
    }
    function treffer(x, y) {
      if (!kam) return null;
      const nx = (x / breitePx * 2 - 1) * kam.seiten / kam.f, ny = (1 - y / hoehePx * 2) / kam.f;
      const s = einheit(plus(kam.v, plus(mal(kam.r, nx), mal(kam.h, ny))));
      let best = null;
      for (const t of TREFFER) {
        const m = kopfDrehen(t.p, t.k), q = sub(m, kam.auge), b = punkt(q, s), h2 = t.r * t.r - (punkt(q, q) - b * b);
        if (h2 < 0) continue;
        const e = b - Math.sqrt(h2);
        if (!best || e < best.e) best = { e, zone: t.zone, p: plus(kam.auge, mal(s, e)) };
      }
      return best;
    }

    // -------------------------------------------------- Bewegung
    function lebe(dt) {
      const still = ruhig.matches;
      zeit += dt;
      // Kamera
      if (zielFokus) {
        const t = still ? 60 : 4.2, F = zielFokus;
        gier = folge(gier, F.gier, t, dt); nick = folge(nick, F.nick, t, dt); nah = folge(nah, F.nah, t, dt);
        blickpunkt = blickpunkt.map((v, i) => folge(v, F.p[i], t, dt));
        zielGier = gier; zielNick = nick; schwung = 0;
      } else {
        if (!ziehen) { zielGier += schwung * dt; schwung *= Math.exp(-3.2 * dt); }
        const t = still ? 60 : 14;
        gier = folge(gier, zielGier, t, dt); nick = folge(nick, zielNick, t, dt);
        nah = folge(nah, 1, still ? 60 : 4.2, dt);
        blickpunkt = blickpunkt.map((v, i) => folge(v, [0, .98, -.02][i], still ? 60 : 4.2, dt));
      }
      // Kopf: schaut zum Finger, sonst freundlich Richtung Betrachter
      let g = Math.atan2(Math.sin(gier), Math.cos(gier));
      let sollG = Math.abs(g) < 2.2 ? klemme(g * .55, -.62, .62) : 0, sollN = -.05 - klemme((nick - .08) * .8, 0, .42);
      if (zeiger && zeit < zeigerBis) { sollG += klemme(zeiger[0], -1, 1) * .30; sollN += klemme(zeiger[1], -1, 1) * .16; }
      if (still) { sollG = klemme(g * .55, -.62, .62); sollN = -.05 - klemme((nick - .08) * .8, 0, .42); }
      else { sollG += Math.sin(zeit * .37) * .045 + Math.sin(zeit * .83) * .02; sollN += Math.sin(zeit * .51 + 1) * .018; }
      if (nickenZeit >= 0) { nickenZeit += dt; sollN += Math.sin(nickenZeit * 9) * .20 * Math.max(0, 1 - nickenZeit / 1.1); if (nickenZeit > 1.1) nickenZeit = -1; }
      // Ab und zu den Kopf schief legen
      if (!still && zeit > neigungAb) { neigung = neigung ? 0 : (Math.random() < .5 ? -1 : 1) * .17; neigungAb = zeit + (neigung ? 2.4 : 8 + Math.random() * 9); }
      const tk = still ? 60 : 5;
      const altG = kopf[0];
      kopf[0] = folge(kopf[0], sollG, tk, dt); kopf[1] = folge(kopf[1], sollN, tk + 4, dt); kopf[2] = folge(kopf[2], still ? 0 : neigung + freude * Math.sin(zeit * 6) * .03, 4, dt);
      // Augen eilen dem Kopf voraus
      blick[0] = folge(blick[0], klemme((sollG - altG) * 1.1, -.35, .35), 16, dt); blick[1] = folge(blick[1], klemme(-(sollN - kopf[1]) * .8 + nick * .25, -.25, .25), 16, dt);
      // Blinzeln
      if (blinzelZeit < 0 && !still && zeit > blinzelAb) blinzelZeit = 0;
      if (blinzelZeit >= 0) {
        blinzelZeit += dt; const b = blinzelZeit / .20; lid = b >= 1 ? 1 : Math.abs(b * 2 - 1);
        if (b >= 1) { blinzelZeit = -1; blinzelAb = zeit + (Math.random() < .18 ? .18 : 2.2 + Math.random() * 3.8); }
      } else lid = folge(lid, 1 - freude * .28 - hand[3] * .22, 10, dt);
      // Ohren
      if (ohrZeit < 0 && !still && zeit > ohrAb) { ohrZeit = 0; ohrSeite = Math.random() < .5 ? 0 : 1; }
      const zuck = [0, 0];
      if (ohrZeit >= 0) { ohrZeit += dt; zuck[ohrSeite] = Math.sin(ohrZeit * 34) * .16 * Math.max(0, 1 - ohrZeit / .38); if (ohrZeit > .38) { ohrZeit = -1; ohrAb = zeit + 3 + Math.random() * 6; } }
      for (let i = 0; i < 2; i++) ohr[i] = folge(ohr[i], zuck[i] + freude * .22 + hand[3] * .14, ohrZeit >= 0 ? 40 : 8, dt);
      // Schwanz und Freude
      freude = Math.max(0, freude - dt * .32);
      const wS = still ? 0 : .05 + .34 * Math.min(1, freude * 1.4) + hand[3] * .16;
      wedelPhase += dt * (2 + 11 * Math.min(1, freude + hand[3] * .6)); wedel = folge(wedel, Math.sin(wedelPhase) * wS, 18, dt);
      hand[3] = folge(hand[3], handSoll, handSoll ? 9 : 3, dt); handR = mal(handR, Math.exp(-1.5 * dt));
    }

    function male() {
      const anzahl = Math.floor(d.m.haare * guete);
      rechneKamera();
      const atem = ruhig.matches ? 0 : Math.sin(zeit * (1.7 + freude * 1.6)) * .5 + .5;
      zeichne({
        vp: kam.vp, auge: kam.auge, zeit: ruhig.matches ? 0 : zeit, atem, schwanz: wedel, kopf, ohr, blick, lid, anzahl,
        breite: 1 / Math.sqrt(guete), pixel: 2 / (kam.f * canvas.height), hand, handR
      });
      if (!bereit) { bereit = true; melde(o.beiBereit); }
      for (const fn of hoerer) melde(fn);
    }

    // Haarzahl und Auflösung an die gemessene Bildzeit anpassen
    function messe(ms) {
      if (zeit < messAb) return;
      // Ein einzelner Aussetzer zählt nicht, vier sehr langsame Bilder hintereinander schon
      if (ms > 250) { if (++lahm < 4) return; } else { lahm = 0; messung.push(ms); if (messung.length < 40) return; }
      messung.sort((a, b) => a - b); const mitte = lahm ? 250 : messung[20]; messung.length = 0; lahm = 0;
      // Erst über 36 ms eingreifen: der Stromsparmodus drosselt das iPhone von sich aus auf etwa 33 ms
      if (mitte > 36) {
        if (stufe >= STUFEN.length - 1) return;
        stufe = Math.min(STUFEN.length - 1, stufe + (mitte > 90 ? 2 : 1)); [guete, dprMax] = STUFEN[stufe]; // sehr langsam: gleich zwei Stufen
        try { localStorage.setItem('nala.hundstufe', String(stufe)); } catch (e) { /* gilt dann nur bis zum Schliessen */ }
        messAb = zeit + .6; groesse();
      }
    }

    function bild(jetzt) {
      raf = 0;
      if (!laeuft()) { letzte = 0; return; }
      raf = requestAnimationFrame(bild);
      const ms = letzte ? jetzt - letzte : 16; letzte = jetzt;
      messe(ms);
      // Akku schonen: ohne Berührung reichen rund 30 Bilder pro Sekunde
      const aktiv = ziehen || Math.abs(schwung) > .02 || zeit - letzteBewegung < 1.5 || freude > .02 || neu;
      const seit = letzteMalzeit ? jetzt - letzteMalzeit : 16;
      if (!aktiv && seit < 28) return;
      letzteMalzeit = jetzt;
      const alt = ruhig.matches ? zustand() : 0;
      lebe(klemme(seit / 1000, .001, .1));
      if (ruhig.matches && !neu && Math.abs(zustand() - alt) < 1e-5) return; // Standbild: nichts zu tun
      neu = false; male();
    }
    const zustand = () => gier + nick * 3 + nah * 7 + kopf[0] * 11 + kopf[1] * 13 + kopf[2] * 5 + lid * 17 + hand[3] * 19 + ohr[0] + blickpunkt[1] * 23 + blickpunkt[0] * 29;
    const laeuft = () => lebt && !pausiert && imBild && !verloren && !document.hidden && breitePx > 0;
    function anstossen() { if (laeuft() && !raf) { letzte = 0; letzteMalzeit = 0; messung.length = 0; raf = requestAnimationFrame(bild); } }

    function groesse() {
      const r = canvas.getBoundingClientRect(); breitePx = canvas.clientWidth || r.width; hoehePx = canvas.clientHeight || r.height;
      if (!breitePx || !hoehePx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, dprMax), w = Math.round(breitePx * dpr), h = Math.round(hoehePx * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; if (laeuft() && bereit) male(); }
      neu = true; anstossen();
    }

    // -------------------------------------------------- Eingaben
    const ort = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    function schaue(x, y) {
      const n = kam ? projiziere(kopfDrehen([0, 1.42, .6], 1)) : { x: breitePx / 2, y: hoehePx * .35 };
      zeiger = [(x - n.x) / (breitePx * .4), (y - n.y) / (hoehePx * .4)]; zeigerBis = zeit + 2.5;
    }
    canvas.style.touchAction = 'pan-y';
    lausche(canvas, 'pointerdown', (e) => {
      if (e.button > 0 || ziehen) return;
      const [x, y] = ort(e); ziehen = { id: e.pointerId, x, y, sx: x, sy: y, weg: 0, t: performance.now(), v: 0, zone: treffer(x, y) };
      schwung = 0; letzteBewegung = zeit; schaue(x, y);
      if (ziehen.zone) { hand[0] = ziehen.zone.p[0]; hand[1] = ziehen.zone.p[1]; hand[2] = ziehen.zone.p[2]; handSoll = 1; }
      try { canvas.setPointerCapture(e.pointerId); } catch (f) { /* Zeiger schon weg */ }
    });
    lausche(canvas, 'pointermove', (e) => {
      const [x, y] = ort(e);
      if (!ziehen) { if (e.pointerType === 'mouse') { schaue(x, y); letzteBewegung = zeit; } return; }
      if (e.pointerId !== ziehen.id) return;
      const dx = x - ziehen.x, dy = y - ziehen.y, jetzt = performance.now(), dt = Math.max(.004, (jetzt - ziehen.t) / 1000);
      ziehen.x = x; ziehen.y = y; ziehen.t = jetzt; ziehen.weg = Math.max(ziehen.weg, Math.hypot(x - ziehen.sx, y - ziehen.sy)); letzteBewegung = zeit;
      if (ziehen.weg < 7) return;
      handSoll = 0;
      const s = 3.6 / Math.max(280, breitePx);
      zielGier -= dx * s; ziehen.v = ziehen.v * .6 + (-dx * s / dt) * .4;
      if (e.pointerType === 'mouse') zielNick = klemme(zielNick + dy * .004, -.02, .75);
      if (zielFokus) { gier -= dx * s; zielGier = gier; zielFokus.gier = gier; }
    });
    const los = (e, abbruch) => {
      if (!ziehen || e.pointerId !== ziehen.id) return;
      const z = ziehen; ziehen = null; handSoll = 0; letzteBewegung = zeit;
      if (abbruch) return;
      if (z.weg < 7) {
        const [x, y] = ort(e);
        const nahe = punktLage().filter((p) => p.sichtbar && Math.hypot(p.x - x, p.y - y) < 20)[0];
        if (nahe) { melde(o.beiPunkt, nahe.id); return; }
        if (z.zone) {
          freude = Math.min(1, freude + .55); handR = mal(einheit([z.zone.p[0], -.8, .2]), .9); hand[3] = Math.max(hand[3], .8);
          neu = true; melde(o.beiStreicheln, z.zone.zone);
        }
      } else if (performance.now() - z.t < 90 && !ruhig.matches) schwung = klemme(z.v, -6, 6);
    };
    lausche(canvas, 'pointerup', (e) => los(e, false));
    lausche(canvas, 'pointercancel', (e) => los(e, true));
    lausche(canvas, 'pointerleave', (e) => { if (e.pointerType === 'mouse' && !ziehen) zeigerBis = 0; });
    lausche(document, 'visibilitychange', anstossen);
    if (ruhig.addEventListener) lausche(ruhig, 'change', () => { neu = true; anstossen(); });

    lausche(canvas, 'webglcontextlost', (e) => { e.preventDefault(); verloren = true; canvas.style.visibility = 'hidden'; if (raf) cancelAnimationFrame(raf); raf = 0; }); // sonst waere die Buehne solange weiss
    lausche(canvas, 'webglcontextrestored', () => {
      if (!lebt) return;
      try { zeichne = baueZeichner(gl, d); verloren = false; canvas.style.visibility = ''; neu = true; anstossen(); } catch (e) { console.warn('3D-Ansicht nicht wiederhergestellt:', e.message); }
    });
    const ro = window.ResizeObserver ? new ResizeObserver(groesse) : null;
    if (ro) { ro.observe(canvas); ab.push(() => ro.disconnect()); } else lausche(window, 'resize', groesse);
    if (window.IntersectionObserver) {
      const io = new IntersectionObserver((l) => { imBild = l[l.length - 1].isIntersecting; anstossen(); }, { threshold: .02 });
      io.observe(canvas); ab.push(() => io.disconnect());
    }

    // -------------------------------------------------- Schnittstelle
    function punktLage() {
      if (!kam) return punkte.map((p) => ({ id: p.id, x: 0, y: 0, sichtbar: false }));
      return punkte.map((p) => {
        const z = ZONEN[p.zone], w = kopfDrehen(z.p, z.k), n = einheit(kopfDrehen(z.n, z.k, true)), q = projiziere(w);
        const vorn = punkt(n, einheit(sub(kam.auge, w))) > .12;
        return { id: p.id, x: q.x, y: q.y, sichtbar: vorn && q.x > 0 && q.y > 0 && q.x < breitePx && q.y < hoehePx };
      });
    }
    const steuer = {
      punktLage,
      beiBild(fn) { if (typeof fn === 'function') hoerer.push(fn); return () => { const i = hoerer.indexOf(fn); if (i >= 0) hoerer.splice(i, 1); }; },
      reagieren(art) {
        if (!lebt) return;
        if (art === 'freude') freude = 1;
        else if (art === 'nicken') { if (!ruhig.matches) nickenZeit = 0; }
        else if (art === 'blinzeln') { if (!ruhig.matches) blinzelZeit = 0; }
        letzteBewegung = zeit; anstossen();
      },
      fokus(zone) {
        const f = zone && FOKUS[zone];
        if (f) {
          // kürzesten Weg herum nehmen
          const rund = Math.round((gier - f[0]) / (2 * Math.PI)) * 2 * Math.PI;
          zielFokus = { gier: f[0] + rund, nick: f[1], nah: f[2], p: f[3] };
        } else if (zielFokus) {
          zielFokus = null; zielGier = START.gier + Math.round((gier - START.gier) / (2 * Math.PI)) * 2 * Math.PI; zielNick = START.nick; schwung = 0;
        }
        letzteBewegung = zeit; neu = true; anstossen();
      },
      pause(an) { pausiert = !!an; if (pausiert && raf) { cancelAnimationFrame(raf); raf = 0; } anstossen(); },
      beenden() {
        if (!lebt) return; lebt = false;
        if (raf) cancelAnimationFrame(raf); raf = 0;
        ab.forEach((f) => f()); ab.length = 0; hoerer.length = 0;
        const v = gl.getExtension('WEBGL_lose_context'); if (v && !gl.isContextLost()) v.loseContext();
      },
      // nur für Tests und feste Ansichten
      _ansicht(g, n, k, p) { zielFokus = { gier: g, nick: n, nah: k || 1, p: p || [0, .98, -.02] }; gier = g; nick = n; nah = zielFokus.nah; blickpunkt = zielFokus.p.slice(); neu = true; anstossen(); },
      _stand() { return { haare: Math.floor(d.m.haare * guete), stufe, dprMax, laeuft: !!raf, gier, nick, freude, zeit }; }
    };
    groesse();
    return steuer;
  }

  N.hund3d = { starten, zonen: Object.keys(ZONEN) };
})();
