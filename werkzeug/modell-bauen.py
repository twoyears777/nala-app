"""Baut das 3D-Modell von Nala: Formfeld (SDF) -> Hautnetz + einzelne Haare, Farben aus dem Foto."""
import numpy as np, base64, json, pathlib, sys
from skimage import measure
from scipy.optimize import least_squares
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter
from PIL import Image,ImageOps
rng=np.random.default_rng(7)
# Aufruf: python3 werkzeug/modell-bauen.py <Frontfoto.jpg> <Seitenfoto.jpg> <Liegefoto.jpg> [Haarzahl]
if len(sys.argv)<4:sys.exit('Aufruf: modell-bauen.py <Frontfoto.jpg> <Seitenfoto.jpg> <Liegefoto.jpg> [Haarzahl]')
def lade(n):
    b=ImageOps.exif_transpose(Image.open(n)).convert('RGB')
    g=Image.new('RGB',(1500,2000));h_=round(b.height*1500/b.width);g.paste(b.resize((1500,h_),Image.LANCZOS),(0,(2000-h_)//2));b=g
    b=np.asarray(b).astype(float)/255;return np.stack([gaussian_filter(b[...,i],1.5) for i in range(3)],-1)
N_HAARE=int(sys.argv[4]) if len(sys.argv)>4 else 122000
ZIEL=pathlib.Path(__file__).resolve().parent.parent/'js'/'modell-daten.js'
V=lambda *a:np.array(a,float)
norm=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
HP=V(0,1.405,.30);KS=1.17      # Kopfmitte und Kopfgroesse; alles am Kopf steht in Kopfmassen
lok=lambda p:(p-HP)/KS
welt=lambda *a:HP+V(*a)*KS
NASE_L=V(0,-.046,.440);NASE=HP+NASE_L*KS;NMASS=V(.040,.033,.042)
AR=.036                       # Augenradius (Kopfmass)
# ---------- Grundformen
def ell(p,c,r):
    q=p-c;r=V(*r);k0=np.linalg.norm(q/r,axis=-1);k1=np.linalg.norm(q/(r*r),axis=-1)
    return k0*(k0-1)/np.maximum(k1,1e-6)
def cone(p,a,b,ra,rb):
    ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-a-t[...,None]*ab,axis=-1)-(ra+(rb-ra)*t)
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1);return b+(a-b)*h-k*h*(1-h)
def spiegel(p):q=p.copy();q[...,0]=np.abs(q[...,0]);return q
OA=V(.132,.110,-.050);OB=V(.222,.282,.022);OHR_A=HP+OA*KS;OHR_B=HP+OB*KS
def d_ohr(p):
    q=spiegel(lok(p));a=cone(q,OA,OB,.112,.030)
    innen=cone(q,OA+V(-.002,.035,.078),OB+V(-.004,-.03,.046),.088,.018)
    return np.maximum(a,-innen)*KS
def kopf_l(q):
    d=ell(q,V(0,.018,-.015),(.195,.172,.225))
    d=smin(d,ell(q,V(.105,-.060,.045),(.125,.125,.15)),.07)
    d=smin(d,cone(q,V(0,-.045,.165),V(0,-.058,.358),.116,.066),.075)
    d=smin(d,cone(q,V(0,-.100,.13),V(0,-.112,.330),.088,.046),.04)
    d=smin(d,ell(q,V(.030,-.078,.345),(.046,.040,.075)),.04)     # Lefzenpolster
    d=smin(d,ell(q,V(.076,.090,.160),(.056,.028,.046)),.035)     # Brauen
    return d
def d_kopf(p):return kopf_l(spiegel(lok(p)))*KS
# Auge: sitzt in der Haut, nur die vordere Kappe schaut heraus
def _auge():
    x,y,z=.090,.038,.35
    while kopf_l(V(x,y,z)[None])[0]>0:z-=.0005
    return V(x-.004,y,z-.019)
AUGE_L=_auge();AUGE=AUGE_L*KS;print('Auge',AUGE_L.round(3))
def d_auge(p):return (np.linalg.norm(spiegel(lok(p))-AUGE_L,axis=-1)-AR+.002)*KS
SCHW=[V(0,.24,-.66),V(.14,.13,-.86),V(.42,.10,-.88),V(.64,.10,-.66),V(.70,.10,-.40)]
def d_schwanz(p):
    d=np.full(p.shape[:-1],9.);r=[.075,.07,.065,.06,.04]
    for i in range(4):d=smin(d,cone(p,SCHW[i],SCHW[i+1],r[i],r[i+1]),.03)
    return d
def d_rumpf(p):
    q=spiegel(p)
    d=cone(p,HP+V(0,-.07,-.09),V(0,.96,.03),.245,.300)
    d=smin(d,ell(p,V(0,.80,.10),(.300,.33,.265)),.12)
    d=smin(d,cone(p,V(0,.86,-.02),V(0,.40,-.42),.25,.29),.12)
    d=smin(d,ell(q,V(.235,.32,-.30),(.125,.26,.27)),.07)
    return d
def d_beine(p):
    q=spiegel(p)
    d=cone(q,V(.150,.68,.16),V(.150,.12,.25),.10,.060)
    d=smin(d,ell(q,V(.150,.052,.30),(.074,.054,.098)),.04)
    h=cone(q,V(.28,.06,-.22),V(.285,.055,.03),.058,.055)
    h=smin(h,ell(q,V(.285,.05,.05),(.062,.05,.085)),.03)
    d=smin(d,h,.02)
    for dx in(-.050,-.017,.017,.050):
        d=smin(d,ell(q,V(.150+dx,.034,.375-abs(dx)*.45),(.0175,.030,.034)),.008)
        d=smin(d,ell(q,V(.285+dx,.032,.112-abs(dx)*.45),(.0170,.028,.032)),.008)
    return d
def teile(p):return np.stack([d_kopf(p),d_ohr(p),d_rumpf(p),d_beine(p),d_schwanz(p)],-1)
def sdf(p):
    t=teile(p);d=smin(t[...,0],t[...,1],.035);d=smin(d,t[...,2],.07);d=smin(d,t[...,3],.05);d=smin(d,t[...,4],.05)
    return np.maximum(d,-d_auge(p)-.006)
def grad(f,p,e=.004):
    g=np.stack([f(p+V(e,0,0))-f(p-V(e,0,0)),f(p+V(0,e,0))-f(p-V(0,e,0)),f(p+V(0,0,e))-f(p-V(0,0,e))],-1);return norm(g)
def rausch(p,f,s=0):
    q=p*f+s*7.13;return (np.sin(q[...,0]*1.7+np.sin(q[...,1]*2.1+s))*np.cos(q[...,1]*1.3+np.sin(q[...,2]*1.9))+np.sin(q[...,2]*2.3+q[...,0]*.7+s))*.5
def st(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def mix(a,b,t):
    t=np.asarray(t);farbe=any(np.ndim(q)>=1 and np.shape(q)[-1]==3 for q in (a,b))
    if farbe and t.ndim>=1 and t.shape[-1] not in (1,3):t=t[...,None]
    return a+(b-a)*t
# ---------- Netz
h=.0200;lo=V(-.75,-.03,-1.12);hi=V(.95,2.02,1.0)
ax=[np.arange(lo[i],hi[i],h) for i in range(3)]
G=np.stack(np.meshgrid(*ax,indexing='ij'),-1);D=np.empty(G.shape[:3])
for i in range(len(ax[0])):D[i]=sdf(G[i])
vt,fc,_,_=measure.marching_cubes(D,0,spacing=(h,)*3);vt=vt+lo
fc=fc[:,::-1]
tri=vt[fc];cr=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);area=np.linalg.norm(cr,axis=1)/2
if np.mean(np.sum(norm(cr)*grad(sdf,tri.mean(1)),1))<0:fc=fc[:,::-1]
print('Netz',len(vt),len(fc),'Flaeche',area.sum())
# ---------- Regionen
def region(p):
    t=teile(p);w=np.exp(-np.maximum(t,0)/.03);w/=w.sum(-1,keepdims=True);return w
def laenge(p,n):
    w=region(p);l=lok(p);ax_=np.abs(l[...,0]);ly=l[...,1];lz=l[...,2]
    k=.050-.037*st(.05,.24,lz)                                # Schnauze ganz kurz
    k=k+.20*st(.13,-.05,lz)*st(.15,-.02,ly)                   # Backenbart
    k=k+.13*st(.08,.19,ax_)*st(.22,.06,lz)*st(.05,-.05,ly)    # Wangen
    k=k+.07*st(-.08,-.15,ly)*st(.24,.10,lz)
    o=.040+.15*st(.235,.10,ly)
    y=p[...,1];z=p[...,2]
    kr=st(1.42,1.14,y)*st(.45,.75,y);r=.15+.20*kr*st(-.32,.02,z)
    r=r+.13*st(.85,.62,y)*st(-.08,.12,z)
    r=r*mix(1,.62,st(.35,.12,y)*st(-.1,-.3,z))
    fuss=st(.13,.07,y)
    b=.036-.020*fuss+.13*st(.36,.62,y)+.05*st(.2,.1,z)*st(.12,.3,y)
    s=.30-.06*st(.0,.12,.12-np.abs(y-.1))
    L=(w[...,0]*k+w[...,1]*o)*KS+w[...,2]*r+w[...,3]*b+w[...,4]*s
    da=np.linalg.norm(spiegel(l)-AUGE_L,axis=-1);L=L*mix(.30,1,st(.038,.105,da))
    return np.maximum(L,.011)
def strom(p,n):
    w=region(p);l=lok(p);z=p[...,2]
    k=norm(p-(NASE+V(0,0,.06)));k=k+V(0,-.45,0)*st(.06,-.1,l[...,1])[...,None]+V(0,-.5,-.25)*st(.05,-.15,l[...,2])[...,None]
    s=np.sign(p[...,0:1]);oa=norm(OB-OA);o=np.concatenate([s*oa[0],np.full_like(s,oa[1]),np.full_like(s,oa[2])],-1)
    # Ohrbasis: lange Bueschel stehen seitlich ab und fallen nach unten
    basis=st(.22,.10,l[...,1])[...,None]
    o=o*(1-basis)+basis*np.concatenate([s*.75,0*s-.45,0*s-.30],-1)
    rl=np.stack([p[...,0]*.9,-np.ones(p.shape[:-1]),-.35-.5*st(.3,-.3,z)+.55*st(.0,.25,z)],-1)
    b=np.zeros_like(p);b[...,1]=-1;b[...,2]=-.25
    fuss=st(.12,.05,p[...,1]);b=b+np.stack([0*fuss,.35*fuss,.8*fuss],-1)
    best=np.full(p.shape[:-1],9.);sd=np.zeros_like(p)
    for i in range(4):
        d=cone(p,SCHW[i],SCHW[i+1],.06,.06);m=d<best;best=np.where(m,d,best);sd[m]=norm(SCHW[i+1]-SCHW[i])
    f=w[...,0:1]*norm(k)+w[...,1:2]*norm(o)+w[...,2:3]*norm(rl)+w[...,3:4]*norm(b)+w[...,4:5]*sd
    f=f-n*np.sum(f*n,-1,keepdims=True)*.9
    return norm(f)
# ---------- Farben (sRGB 0..1)
WEISS=V(.90,.87,.83);GOLD=V(.68,.505,.345);TIEFGOLD=V(.48,.35,.25);DUNKEL=V(.115,.098,.096);GRAU=V(.42,.365,.32);ROST=V(.50,.345,.235);SAND=V(.73,.60,.44);HELL=V(.76,.70,.64);SGRAU=V(.43,.385,.35)
def muster(p,n):
    """Grundmuster fuer alles, was die Fotos nicht zeigen, und fuer die Halskrause."""
    w=region(p);l=lok(p);sx=p[...,0];x=np.abs(sx);y=p[...,1];z=p[...,2];lx=np.abs(l[...,0]);ly=l[...,1];lz=l[...,2]
    nz=rausch(p,9);n2=rausch(p,23,1);n3=rausch(p*V(1,.2,.2),38,2)          # n3: laengs gestreckt = Straehnen
    # Rumpf
    a=(p-V(0,1.02,0))@V(0,-.84,-.54);phi=np.degrees(np.arctan2(x,z+.06-.16*st(1.05,1.25,y)))   # a: Weg vom Hals Richtung Schwanz
    fl=mix(ROST,GOLD,np.clip(.35+.55*nz+.35*n3,0,1))                          # Flanke rotbraun bis gold
    fl=mix(fl,SAND,st(.05,.22,x-.10+.06*nz)*st(.62,.40,y+.06*nz)*st(-.58,-.42,z)*.75)     # Keule hell
    fl=mix(fl,DUNKEL,st(.70,1.0,y-.55*z+.08*n3-.35*x)*.42)                   # Rueckenlinie dunkler
    fl=mix(fl,DUNKEL*1.2,st(-.50,-.62,z+.05*n3)*st(.12,.25,y)*.75)          # Hinterkante
    band=st(.13,.17,a+.03*n3)*st(.30,.21,a+.03*n3);fl=mix(fl,SAND,band*.85) # sandgoldenes Band hinter der Schulter
    m1=mix(mix(GRAU,GOLD,.14+.40*np.clip(n3+.2*n2,0,1)),HELL,np.clip(rausch(p*V(1,.2,.2),85,9)*1.8-.9,0,1)*.6)   # Maehne oben: graubraun-gold, helle Straehnen
    m1=mix(m1,DUNKEL,np.maximum(st(-.10,.05,a+.05*n3),st(42,58,phi+8*n3)*st(160,120,phi)*.92))
    c=mix(m1,fl,st(.10,.18,a+.05*n3))
    # Brust und Halskrause weiss, weit um die Seiten herum; Unterkante der dunklen Maehne haengt in Straehnen
    un=np.interp(phi,[30,46,62,90,115],[.98,.90,.86,.84,.80])-.04*(sx>0)
    unten=st(.07,-.07,y+.05*nz+.10*n3-un)*st(112,86,phi+10*n3)*(1-st(.64,.52,y)*st(.17,.23,x))
    weiss=np.maximum(st(33,25,phi+8*n3),unten);c=mix(c,WEISS,weiss)
    gold=st(25,34,phi+8*n3)*st(50,40,phi+9*n3)*st(.05,.17,y+.08*n3+.05*nz-un)
    c=mix(c,GOLD*mix(1.,.82,np.clip(.5+.5*n3,0,1))[...,None],gold*.95)
    c=mix(c,WEISS,st(.16,.08,y+.02*nz)*.9)
    # Kopf
    hint=st(.04,-.06,lz)*st(-.16,-.04,ly)
    k=mix(mix(mix(DUNKEL,GRAU,np.clip(.30+.4*n3,0,.8)),m1,hint*.8),GOLD,st(.03,-.03,ly+.02*nz)*st(.03,.10,lz+.03*n3-.6*np.maximum(lx-.17,0)))
    k=mix(k,GOLD,st(.14,.24,lz)*st(.12,.05,ly));k=mix(k,WEISS,st(-.115,-.150,ly)*st(.085,.04,lx+.02*n3))
    o=mix(mix(mix(GRAU,DUNKEL,.35),mix(GOLD,HELL,.4),np.clip(n3*1.6-.35,0,.8)),DUNKEL*.85,st(.15,.23,ly+.02*n2));o=mix(o,GOLD*.85,st(.2,.6,n[...,2])*st(.27,.17,ly)*.6)
    b=mix(WEISS,GOLD,st(.0,-.1,z)*st(.12,.2,y))
    b=mix(b,mix(GOLD,ROST,.4),st(.52,.80,rausch(p,52,4)+.25*rausch(p,11,5))*st(.05,.12,y)*.48)      # goldbraune Sprenkel
    # Schwanz: grau bis graubraun, am Ansatz einzelne beigegraue Haare; Weiss nur als wenige Haare ganz am Ende (siehe unten)
    s=mix(mix(DUNKEL,SGRAU,np.clip(.55+.45*n2+.25*nz,0,1)),SGRAU*1.45,st(.30,.05,sx)*np.clip(.25+.6*n3,0,1)*.8)
    W=w[...,None];return np.clip(W[...,0,:]*k+W[...,1,:]*o+W[...,2,:]*c+W[...,3,:]*b+W[...,4,:]*s,0,1)
# ---------- Fotokamera: aus Orientierungspunkten zurueckgerechnet
def kam(q,p):
    ex,ey,ez,yaw,pit,rol,f=q;d=p-V(ex,ey,ez)
    cy,sy=np.cos(yaw),np.sin(yaw);x=d[...,0]*cy+d[...,2]*sy;z=-(-d[...,0]*sy+d[...,2]*cy)
    cp,sp=np.cos(pit),np.sin(pit);y=d[...,1]*cp+z*sp;z2=np.maximum(z*cp-d[...,1]*sp,.05)
    cr_,sr=np.cos(rol),np.sin(rol);X=x*cr_-y*sr;Y=x*sr+y*cr_
    return np.stack([750+1000*f*X/z2,1000-1000*f*Y/z2],-1)
class Foto:
    """Foto als Farbquelle: Kamera nur am Kopf ausgerichtet, Rest per weicher Verzerrung."""
    def __init__(s,datei,pkt,gierwerte,name):
        s.b=lade(datei);P3=np.array([welt(*a) for a,_,_ in pkt]);P2=np.array([b for _,b,_ in pkt],float);g=np.array([c for _,_,c in pkt])[:,None];best=None
        for gi in gierwerte:
            for pit in(0,.4,.8):
                for di in(1.6,2.6):
                    q0=[HP[0]+di*np.sin(gi)*np.cos(pit),HP[1]+di*np.sin(pit),HP[2]+di*np.cos(gi)*np.cos(pit),gi,pit,0,1.4]
                    # Vorzeichen des Gierwinkels so waehlen, dass der Kopf vor der Kamera liegt
                    for v in(1,-1):
                        q1=list(q0);q1[3]=v*gi
                        if np.min((V(*q1[:3])-P3)@V(-np.sin(q1[3]),0,np.cos(q1[3])))<.2:continue
                        e=least_squares(lambda q:((kam(q,P3)-P2)*g).ravel(),q1,loss='soft_l1',f_scale=25,bounds=([-6,-1,-6,-3.2,-.6,-.6,.6],[6,6,7,3.2,1.5,.6,4.5]))
                        if best is None or e.cost<best.cost:best=e
        s.q=best.x;res=P2-kam(s.q,P3);print(name,'Kamera',np.round(s.q,2),'Rest px',np.round(np.linalg.norm(res,axis=1)))
        s.t=RBFInterpolator(kam(s.q,P3),res,kernel='thin_plate_spline',smoothing=3);s.pos=V(*s.q[:3])
    def farbe(s,p):
        uv=kam(s.q,p);uv=uv+np.clip(s.t(uv),-90,90);x=np.clip(uv[:,0],0,1499).astype(int);y=np.clip(uv[:,1],0,1999).astype(int);return s.b[y,x],uv
    def sicht(s,p,start=.05):
        r_=norm(s.pos-p);t=np.full(len(p),start);v=np.ones(len(p))
        for _ in range(28):
            e=sdf(p+r_*t[:,None]);v=np.minimum(v,st(-.02,.012,e));t+=np.clip(e,.012,.12)
        return v
ax_a=AUGE_L+V(0,0,AR)
VORN=Foto(sys.argv[1],[((-ax_a[0],ax_a[1],ax_a[2]),(608,730),3),(ax_a,(790,742),3),((0,-.046,.48),(680,930),3),((0,-.128,.40),(682,1000),2),
 ((-OB[0]-.004,OB[1]+.045,OB[2]),(530,335),1),((OB[0]+.004,OB[1]+.045,OB[2]),(948,375),1),
 ((-.055,.180,-.02),(690,515),1),((.055,.180,-.02),(800,525),1),((-.062,.108,.205),(642,655),2),((.062,.108,.205),(765,668),2),
 ((0,.06,.235),(704,745),2),((0,.165,.12),(712,590),1),((0,.0,.33),(692,825),2),((-.086,-.078,.36),(585,945),2),((.086,-.078,.36),(783,940),2)],(0,),'vorne')
SEITE=Foto(sys.argv[2],[((-ax_a[0]-.012,ax_a[1],ax_a[2]-.012),(872,822),3),((0,-.046,.48),(1085,962),3),((0,.06,.235),(957,748),2),((0,.022,.31),(1005,840),2),
 ((0,-.165,.33),(1005,1025),2),((-.082,-.115,.20),(838,975),2),((-OB[0],OB[1]+.03,OB[2]),(700,455),1),((OB[0],OB[1]+.03,OB[2]),(925,450),.7),
 ((-.095,.150,.03),(755,610),1),((0,.165,.12),(890,625),1)],(-1.2,-.8),'Seite')
lp=lambda x,y:(x*1500/1400,y*1500/1400+437)
LINKS=Foto(sys.argv[3],[(ax_a,lp(388,395),3),((-ax_a[0],ax_a[1],ax_a[2]),lp(246,384),3),((0,-.046,.48),lp(258,570),3),((0,.06,.235),lp(312,385),2),
 ((.062,.108,.205),lp(372,330),2),((-.062,.108,.205),lp(272,330),1),((.082,-.115,.20),lp(425,530),2),((0,-.135,.39),lp(287,607),2),
 ((OB[0],OB[1]+.035,OB[2]),lp(528,98),1),((-OB[0],OB[1]+.035,OB[2]),lp(238,86),1),((.055,.17,-.02),lp(398,190),1)],(.5,.9),'links')
# ---------- Haare
mitte=tri.mean(1);Ld=laenge(mitte,None)
dichte=area*np.clip(.10/np.maximum(Ld,.02),.70,4.6)
dichte[mitte[:,1]<.03]*=.05
dichte*=1-.25*st(.1,-.3,mitte[:,2])
idx=rng.choice(len(fc),N_HAARE,p=dichte/dichte.sum())
u,v=rng.random((2,N_HAARE));m=u+v>1;u[m]=1-u[m];v[m]=1-v[m]
P=tri[idx,0]+u[:,None]*(tri[idx,1]-tri[idx,0])+v[:,None]*(tri[idx,2]-tri[idx,0])
P-=sdf(P)[:,None]*grad(sdf,P);n=grad(sdf,P)
ok=(np.linalg.norm(spiegel(lok(P))-AUGE_L,axis=1)>AR+.0015)&(np.linalg.norm((lok(P)-NASE_L)/(NMASS*1.02),axis=1)>1)
P=P[ok];n=n[ok];N=len(P);l=lok(P)
L=laenge(P,n)*rng.uniform(.62,1.14,N)
f=strom(P,n);w=region(P)
# Straehnen: Nachbarn gemeinsam ablenken, zwei Groessen
def gruppe(z,a):
    h_=(np.floor(P/z+a).astype(int)@np.array([73856093,19349663,83492791]))%8192;return rng.normal(size=(8192,3))[h_]
lg=st(.03,.12,L)[:,None];bv=(gruppe(.055,.3)*.10+gruppe(.024,.7)*.09)*lg
j=rng.normal(size=(N,3))*np.where(L<.05,.05,.075)[:,None]
lift=np.where(L<.05,.24,.60)*(1-.3*w[:,3])+.12*w[:,1]+.10*w[:,0]*st(.08,.16,L)
d0=norm(n*lift[:,None]+f*(1-lift)[:,None]+j+bv)
grav=st(.07,.2,L)[:,None]*V(0,-.55,0)*(1-.75*w[:,1:2])
d1=norm(f+n*(.10+.25*w[:,1]*st(.05,.1,L))[:,None]+grav+j*1.2+bv*1.5)
P1=P+d0*(L*.45)[:,None];P2=P1+d1*(L*.55)[:,None]
for _ in range(6):
    for A,mi in((P1,.012),(P2,.010)):
        e=sdf(A);b=np.maximum(mi*np.minimum(1,L/.04)-e,0);A+=grad(sdf,A)*b[:,None]
        # kein Haar haengt ueber Auge oder Nase
        for sg in(-1,1):
            q=(lok(A)-AUGE_L*V(sg,1,1))/(AR*V(1.08,.98,1.35));dd=np.linalg.norm(q,axis=1);m=dd<1;A[m]=HP+(AUGE_L*V(sg,1,1)+q[m]/dd[m,None]*AR*V(1.08,.98,1.35))*KS
        q=(lok(A)-NASE_L)/(NMASS*1.06);dd=np.linalg.norm(q,axis=1);m=dd<1;A[m]=HP+(NASE_L+q[m]/dd[m,None]*NMASS*1.06)*KS
    P1[:,1]=np.maximum(P1[:,1],.004);P2[:,1]=np.maximum(P2[:,1],.004)
# ---------- Farbe: Kopf aus den Fotos, Rest aus dem Grundmuster
grund=muster(P,n);mid=P*.25+P1*.45+P2*.30;ri=norm(n*.7+(mid-P)/np.maximum(L,1e-3)[:,None]*.5)
kopfanteil=np.clip(w[:,0]+w[:,1],0,1)
def quelle(F,p,richt,skala):
    c,uv=F.farbe(p);gr=c[:,1]-c[:,0];c=np.stack([np.maximum(c[:,0],c[:,2]*1.0),np.maximum(c[:,1],c[:,2]*.93),np.minimum(c[:,2],(c[:,0]+c[:,1])*.485)],1);z=np.sum(norm(F.pos-p)*richt,1);v=F.sicht(p)*st(.12,.60,z)
    v*=1-st(.0,.03,gr);return np.clip(c*skala,0,1),v*kopfanteil,uv
cf,vf,uf=quelle(VORN,mid,ri,V(.98,1.0,1.07));vf*=st(395,440,uf[:,0])*st(1075,1010,uf[:,0])
vf*=1-w[:,1]*st(.3,.0,n[:,2])
links=mid[:,0]<0
rechts=~links;seitlich=st(.02,.06,np.abs(l[:,0]))*(1-.9*st(.24,.32,l[:,2]))*(1-w[:,1]*.6)
cs,vs,us=quelle(SEITE,mid,ri,V(1.0,1.02,1.08));vs*=links*st(400,450,us[:,0])*st(-.03,.05,l[:,2])
cl,vl,ul=quelle(LINKS,mid,ri,V(1.02,1.03,1.05));vl*=rechts*st(720,620,ul[:,0])*st(-.03,.05,l[:,2])    # dahinter liegt im Foto der helle Schrank
cs=np.where(links[:,None],cs,cl);vs=np.where(links,vs*.85,vl*.85)*seitlich
wf=vf**1.5+1e-6;ws=vs*(1-.9*vf);ges=np.clip(wf+ws,0,1)
ff=(cf*wf[:,None]+cs*ws[:,None])/(wf+ws)[:,None]
lum=ff@V(.3,.59,.11);sat=(ff.max(1)-ff.min(1))/np.maximum(ff.max(1),.01)
hell=st(.55,.72,lum)*st(.36,.20,sat)*st(.04,.0,l[:,1]);ff=mix(ff,WEISS*np.clip(.64+.5*lum,0,1.02)[:,None],hell*.8)
ff=mix((ff@V(.3,.59,.11))[:,None]*V(1.03,1,.96),ff,.84)
C=np.clip(mix(grund,ff,ges),0,1)
# Zeichnung im Gesicht nachziehen, damit sie auch von der Seite stimmt
al=np.abs(l[:,0]);lx,ly,lz=l.T;kw=w[:,0];zf=rausch(P,60,6)*.004
C*=(1-.34*st(.10,.15,ly+zf)*kw*st(.30,.2,lz))[:,None]                                       # Oberkopf dunkler
C=mix(C,DUNKEL*1.5,st(.016,.005,al+zf)*st(.075,.105,ly)*st(.17,.13,ly)*st(.05,.12,lz)*kw*.65)  # dunkle Mittellinie zwischen den Brauen
bb=np.interp(lz,[.20,.26,.36,.42],[.004,.009,.015,.026])
bl=st(1.5,.7,(np.abs(lx+.004+zf)/bb))*st(.075,.05,ly)*st(.19,.215,lz)*st(-.075,-.045,ly)
C=mix(C,WEISS*V(.95,.93,.93),bl*kw*.72)                                                       # schmale Blesse
wl=st(-.004,-.022,lx+zf)*st(.30,.385,lz-.45*(ly+.05)+zf)*st(-.018,-.040,ly)                    # Schnauze: im Bild links weiss
C=mix(C,WEISS*.97,np.maximum(wl,st(-.100,-.118,ly+zf)*st(.085,.045,al+zf)*st(.12,.22,lz))*kw*.85)
band=st(.022,.008,np.abs(ly-.038-.10*(al-.12)+zf))*st(.112,.135,al)*st(-.02,.05,lz)            # dunkles Band Auge -> Ohr
C=mix(C,DUNKEL,band*kw*.85)
n3=rausch(P*V(1,.2,.2),38,2)
aussen=st(.185,.235,al+.022*n3)*st(.13,.03,lz)*st(-.24,-.18,ly)*(1-st(.12,.2,ly))
C=mix(C,mix(DUNKEL,GRAU,np.clip(n3*1.5-.6,0,.7)),aussen*kw*.85)                              # dunkle Maehne neben den Wangen
# Lefze: vorn kurz unter der Nase, seitlich fast gerade und im Fell verschwindend
lef=np.abs(l[:,1]+.112+.10*np.maximum(.40-l[:,2],0))
m=st(.0075,.003,lef)*st(.33,.40,l[:,2])*st(.050,.022,al)*w[:,0]
m=np.maximum(m,st(.008,.002,al)*st(-.085,-.09,l[:,1])*st(-.114,-.108,l[:,1])*st(.38,.42,l[:,2]))
C=mix(C,V(.09,.07,.068),m*.85)
dl=np.linalg.norm(spiegel(l)-AUGE_L,axis=1)-AR;C=mix(C,V(.05,.04,.038),st(.0065,.002,dl)*.92)
# Zehen: dunklere Linien zwischen den Ballen
fx=np.where(P[:,2]>.2,.150,.285);ze=np.minimum.reduce([np.abs(np.abs(P[:,0])-fx-d) for d in(-.034,0,.034)])
C*=1-.55*(st(.008,.002,ze)*st(.075,.055,P[:,1])*w[:,3]*st(.0,.6,n[:,2]))[:,None]
C*=rng.uniform(.84,1.10,(N,1))
dun=1-st(.12,.5,C@V(.3,.59,.11))
wurzel=np.clip(C*mix(.80,.66,dun)[:,None],0,1);spitze=np.clip(C*mix(1.05,1.12,dun)[:,None]+dun[:,None]*V(.020,.017,.016),0,1)
# ---------- Licht: Hauptlicht + Himmel, mit Verdeckung vorgerechnet
SO=norm(V(-.55,.95,.80))
def licht(p,nn,le):
    d=lambda q:sdf(q)-.5*np.minimum(laenge(q,None),.2)
    ao=np.zeros(len(p));s=norm(nn+V(0,.25,0))
    for k_,t in enumerate((.05,.11,.2,.34)):ao+=np.clip((t-(d(p+s*t)-d(p)))/t,0,1)*(.5,.28,.14,.08)[k_]
    sh=np.ones(len(p));t=np.full(len(p),.05)
    for _ in range(16):
        e=d(p+SO*t[:,None]);sh=np.minimum(sh,np.clip(.5+4.5*e/t,0,1));t+=np.clip(e,.03,.12)
    di=np.clip(nn@SO*.6+.4,0,1);hi_=.5+.5*nn[:,1]
    return np.clip((.36+.22*hi_)*(1-.58*ao)+.55*di*(.35+.65*sh)*(1-.3*ao),0,1)
nh=norm(n*.75+(P2-P)/np.maximum(L,1e-3)[:,None]*.25)
Li=licht(P1,nh,L)
# Knochen-Gewichte
def gewichte(p):
    r=region(p);kopf=st(1.14,1.36,p[:,1]+.35*(p[:,2]-.12)*st(.0,.3,p[:,2]));kopf=np.maximum(kopf*st(-.25,-.05,p[:,2]),np.clip(r[:,0]+r[:,1],0,1)*st(1.1,1.3,p[:,1]))
    seg=st(-.05,.55,np.where(p[:,0]>0,p[:,0],0)*1.0+st(-.70,-.95,p[:,2])*.12)*r[:,4]
    lq=lok(p);ohr=st(.12,.28,lq[:,1])*st(.08,.13,np.abs(lq[:,0]))*np.clip(r[:,1]*1.3,0,1)
    return kopf,seg,ohr
g=gewichte(P)
# ---------- packen
BO=V(-1.3,-.3,-1.4);BS=2.7
u16=lambda p:np.clip((p-BO)/BS*65535,0,65535).astype('<u2');u8=lambda x:np.clip(np.asarray(x)*255,0,255).round().astype('u1');i8=lambda x:np.clip(x*127,-127,127).round().astype('i1')
LS=np.clip(np.maximum(np.linalg.norm(P1-P,axis=1),np.linalg.norm(P2-P,axis=1))*1.02,.004,.5)
br=np.where(L<.05,.0026+.016*np.minimum(L,.05),.0034+.0045*np.minimum(L,.3))
dt=np.dtype([('p','<u2',3),('w','u1',2),('a','i1',3),('l','u1'),('b','i1',3),('o','u1'),('c0','u1',3),('li','u1'),('c1','u1',3),('br','u1')]);print(dt.itemsize)
n3=rausch(P*V(1,.2,.2),38,2);sp_=w[:,2]*st(.10,.2,(P-V(0,1.02,0))@V(0,-.84,-.54))*st(.12,.0,P[:,2])
sp_*=np.clip(.28+.35*n3+.42*st(.45,.75,P[:,1])-.55*st(.55,.35,P[:,1])*st(-.6,-.45,P[:,2]),0,.9)
spitze=mix(spitze,DUNKEL*.9,np.clip(sp_,0,1))
ende=w[:,4]*st(-.46,-.38,P[:,2])*st(.55,.65,P[:,0])*(rng.random(N)<.09);wurzel=mix(wurzel,HELL*.8,ende);spitze=mix(spitze,WEISS,ende)
H=np.zeros(N,dt);H['p']=u16(P);H['w']=np.stack([u8(g[0]),u8(g[1])],1);H['l']=np.maximum(u8(LS/.5),1);ls=(H['l']/255*.5)[:,None]
H['a']=i8((P1-P)/ls);H['b']=i8((P2-P)/ls);H['o']=u8(g[2]);H['c0']=u8(wurzel);H['c1']=u8(spitze);H['li']=u8(Li);H['br']=u8(br/.02)
H=H[rng.permutation(N)]
nv=grad(sdf,vt);cv=muster(vt,nv);lv=lok(vt);wv=region(vt)
fv,uvv=VORN.farbe(vt);vv=VORN.sicht(vt)*st(.1,.4,np.sum(norm(VORN.pos-vt)*nv,1))*st(395,440,uvv[:,0])*st(1075,1010,uvv[:,0])*wv[:,0]
cv=np.clip(mix(cv,fv,vv),0,1)*.72
cv=mix(cv,V(.04,.032,.03),st(.016,.005,np.linalg.norm(spiegel(lv)-AUGE_L,axis=1)-AR));gv=gewichte(vt)
innen=region(vt)[:,1]*st(.2,.7,nv[:,2]);cv=mix(cv,V(.34,.24,.22),innen*.6)
dm=np.dtype([('p','<u2',3),('w','u1',2),('n','i1',3),('li','u1'),('c','u1',3),('o','u1')])
MN=np.zeros(len(vt),dm);MN['p']=u16(vt);MN['w']=np.stack([u8(gv[0]),u8(gv[1])],1);MN['n']=i8(nv);MN['li']=u8(licht(vt+nv*.02,nv,None)*.8);MN['c']=u8(cv);MN['o']=u8(gv[2])
b=lambda a:base64.b64encode(a.tobytes()).decode()
meta=dict(bo=BO.tolist(),bs=BS,haare=N,punkte=len(vt),dreiecke=len(fc),kopf=HP.tolist(),auge=AUGE.tolist(),nase=NASE.tolist(),ks=KS,ar=AR*KS,nmass=(NMASS*KS).tolist(),ohr=OHR_A.tolist(),schwanz=SCHW[0].tolist())
ZIEL.open('w').write('// Vorgerechnetes 3D-Modell von Nala (erzeugt von werkzeug/modell-bauen.py)\n(window.Nala=window.Nala||{}).modell='+json.dumps(meta)[:-1]+',\nhaarDaten:"'+b(H)+'",\npunktDaten:"'+b(MN)+'",\nindexDaten:"'+b(fc.astype('<u2'))+'"};\n')
print('Haare',N,'Index max',fc.max())
