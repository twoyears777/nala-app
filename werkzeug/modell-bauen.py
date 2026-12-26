"""Baut das 3D-Modell von Nala: Formfeld (SDF) -> Hautnetz + einzelne Haare, Farben aus dem Foto."""
import numpy as np, base64, json, pathlib, sys
from skimage import measure
from scipy.optimize import least_squares
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter
from PIL import Image,ImageOps
rng=np.random.default_rng(7)
# Aufruf: python3 werkzeug/modell-bauen.py <Frontfoto.jpg> [Haarzahl]
if len(sys.argv)<2:sys.exit('Aufruf: modell-bauen.py <Frontfoto.jpg> [Haarzahl]')
BILD=ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB').resize((1500,2000),Image.LANCZOS)
N_HAARE=int(sys.argv[2]) if len(sys.argv)>2 else 96000
ZIEL=pathlib.Path(__file__).resolve().parent.parent/'js'/'modell-daten.js'
V=lambda *a:np.array(a,float)
norm=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
HP=V(0,1.43,.30)              # Kopfmitte
NASE=HP+V(0,-.058,.455)
AUGE=V(.096,.036,.212)
# ---------- Grundformen
def ell(p,c,r):
    q=p-c;r=V(*r);k0=np.linalg.norm(q/r,axis=-1);k1=np.linalg.norm(q/(r*r),axis=-1)
    return k0*(k0-1)/np.maximum(k1,1e-6)
def cone(p,a,b,ra,rb):
    ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-a-t[...,None]*ab,axis=-1)-(ra+(rb-ra)*t)
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1);return b+(a-b)*h-k*h*(1-h)
def spiegel(p):q=p.copy();q[...,0]=np.abs(q[...,0]);return q
OHR_A=HP+V(.140,.120,-.045);OHR_B=HP+V(.232,.328,.008)
def d_ohr(p):
    q=spiegel(p);a=cone(q,OHR_A,OHR_B,.100,.020)
    innen=cone(q,OHR_A+V(-.002,.03,.066),OHR_B+V(-.004,-.03,.038),.078,.014)
    return np.maximum(a,-innen)
def d_kopf(p):
    q=spiegel(p)-HP
    d=ell(q,V(0,.015,-.01),(.2,.18,.235))
    d=smin(d,ell(q,V(.105,-.06,.06),(.125,.125,.16)),.07)
    d=smin(d,cone(q,V(0,-.045,.17),V(0,-.074,.392),.122,.066),.08)
    d=smin(d,cone(q,V(0,-.105,.12),V(0,-.122,.355),.092,.046),.04)
    d=smin(d,ell(q,V(.085,.088,.175),(.05,.032,.05)),.04)       # Brauen
    return d
def d_auge(p):return np.linalg.norm(spiegel(p)-HP-AUGE,axis=-1)-.037
SCHW=[V(0,.24,-.66),V(.14,.13,-.86),V(.42,.10,-.88),V(.64,.10,-.66),V(.70,.10,-.40)]
def d_schwanz(p):
    d=np.full(p.shape[:-1],9.);r=[.075,.07,.065,.06,.04]
    for i in range(4):d=smin(d,cone(p,SCHW[i],SCHW[i+1],r[i],r[i+1]),.03)
    return d
def d_rumpf(p):
    q=spiegel(p)
    d=cone(p,HP+V(0,-.07,-.08),V(0,.98,.03),.235,.285)
    d=smin(d,ell(p,V(0,.80,.10),(.255,.33,.25)),.12)
    d=smin(d,cone(p,V(0,.86,-.02),V(0,.40,-.42),.25,.29),.12)
    d=smin(d,ell(q,V(.235,.32,-.30),(.125,.26,.27)),.07)
    return d
def d_beine(p):
    q=spiegel(p)
    d=cone(q,V(.145,.68,.17),V(.14,.12,.25),.10,.052)
    d=smin(d,ell(q,V(.142,.052,.30),(.066,.052,.095)),.04)
    h=cone(q,V(.28,.06,-.22),V(.285,.055,.03),.058,.055)
    h=smin(h,ell(q,V(.285,.05,.05),(.062,.05,.085)),.03)
    return smin(d,h,.02)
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
h=.0195;lo=V(-.75,-.03,-1.12);hi=V(.95,2.02,1.0)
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
    w=region(p);l=p-HP;ax_=np.abs(l[...,0])
    vorn=st(.02,.22,l[...,2])
    k=.050-.034*vorn                       # Kopf: Schnauze ganz kurz
    k=k+.19*st(.10,-.08,l[...,2])*st(.15,-.02,l[...,1])     # Backenbart nach hinten
    k=k+.09*st(.09,.2,ax_)*st(.2,.04,l[...,2])*st(.06,-.05,l[...,1])+.05*st(-.08,-.15,l[...,1])*st(.24,.10,l[...,2])
    o=.034+.105*st(.25,.11,l[...,1])
    y=p[...,1];z=p[...,2]
    kr=st(1.36,1.12,y)*st(.45,.75,y);r=.15+.13*kr*st(-.30,.02,z)
    r=r+.09*st(.80,.60,y)*st(-.05,.15,z)
    r=r*mix(1,.62,st(.35,.12,y)*st(-.1,-.3,z)*1.0)
    b=.026+.12*st(.38,.62,y)+.03*st(.2,.1,z)*st(.12,.3,y)
    s=.23-.05*st(.0,.12,.12-np.abs(y-.1))
    L=w[...,0]*k+w[...,1]*o+w[...,2]*r+w[...,3]*b+w[...,4]*s
    # rund ums Auge sehr kurz
    da=np.linalg.norm(spiegel(p)-HP-AUGE,axis=-1);L=L*mix(.34,1,st(.045,.12,da))
    return np.maximum(L,.012)
def strom(p,n):
    w=region(p);l=p-HP
    k=norm(p-(NASE+V(0,-.0,.05)));k=k+V(0,-.35,0)*st(.05,-.1,l[...,1])[...,None]+V(0,-.5,-.25)*st(.05,-.15,l[...,2])[...,None]
    s=np.sign(p[...,0:1]);oa=norm(OHR_B-OHR_A);o=np.concatenate([s*oa[0],np.full_like(s,oa[1]),np.full_like(s,oa[2])],-1)
    o=o+np.concatenate([s*.35,0*s,.15+0*s],-1)
    rl=np.stack([p[...,0]*.9,-np.ones(p.shape[:-1]),-.35-.5*st(.3,-.3,p[...,2])],-1)
    rl=rl+np.stack([0*l[...,0],0*l[...,0],.55*st(.0,.25,p[...,2])],-1)
    b=np.zeros_like(p);b[...,1]=-1;b[...,2]=-.25
    fuss=st(.12,.05,p[...,1]);b=b+np.stack([0*fuss,.35*fuss,.8*fuss],-1)
    best=np.full(p.shape[:-1],9.);sd=np.zeros_like(p)
    for i in range(4):
        d=cone(p,SCHW[i],SCHW[i+1],.06,.06);m=d<best;best=np.where(m,d,best);sd[m]=norm(SCHW[i+1]-SCHW[i])
    f=w[...,0:1]*norm(k)+w[...,1:2]*norm(o)+w[...,2:3]*norm(rl)+w[...,3:4]*norm(b)+w[...,4:5]*sd
    f=f-n*np.sum(f*n,-1,keepdims=True)*.9
    return norm(f)
# ---------- Farben (sRGB 0..1)
WEISS=V(.90,.875,.84);GOLD=V(.74,.555,.385);TIEFGOLD=V(.52,.365,.25);DUNKEL=V(.15,.125,.13);GRAU=V(.44,.39,.375)
def muster(p,n):
    """Grundmuster fuer alles, was auf den Fotos nicht zu sehen ist."""
    w=region(p);l=p-HP;x=np.abs(p[...,0]);y=p[...,1];z=p[...,2]
    nz=rausch(p,9);n2=rausch(p,23,1)
    # Rumpf: dunkler Sattel, goldener Saum, weisser Kragen und Brust
    ober=st(.30,.62,y+.10*nz+.10*st(-.2,-.6,z))
    c=mix(TIEFGOLD,DUNKEL,np.clip(ober+.25*n2,0,1));c=mix(c,GOLD,.55*st(.45,.2,y+.05*nz)*st(.05,-.2,z))
    kragen=st(-.03,.09,z+.42*(y-.98)+.05*nz)*np.maximum(st(1.22,1.10,y),st(.12,.24,z))
    kragen=np.maximum(kragen,.97*st(-.10,-.01,(y-1.03)-.55*(z+.12)+.03*nz)*st(1.27,1.15,y+.02*nz))
    kragen=kragen*(1-st(.60,.50,y)*st(.16,.22,x))
    c=mix(c,WEISS,kragen)
    mantel=st(.90,1.10,y+.07*nz+.35*(x-.25))*st(.10,.22,x+.03*n2)*st(.40,.2,z)*st(-.20,-.06,z)
    c=mix(c,mix(DUNKEL,GOLD*.95,st(.35,.65,.22*nz+st(.02,.16,z)*st(.335,.235,x+.03*n2))),mantel)
    locke=st(.10,.03,np.abs(p[...,0]-.27-.10*(y-.95))+.02*n2)*st(.72,.86,y+.05*nz)*st(1.25,1.12,y)*st(-.02,.08,z)
    c=mix(c,DUNKEL*1.15,locke*.92)
    saum=st(.055,.015,np.abs(x-.20-.12*(y-.95))+.03*n2)*st(.84,1.0,y+.05*nz)*st(.0,.1,z);c=mix(c,GOLD,saum*.7*(1-locke))
    c=mix(c,WEISS,st(.16,.08,y+.02*nz)*.9)
    k=mix(DUNKEL,GOLD,st(.02,-.05,l[...,1]+.02*nz)*st(.0,.12,l[...,2]-.45*np.maximum(x-.17,0)))
    k=mix(k,GOLD,st(.12,.3,l[...,2]));k=mix(k,WEISS,st(-.12,-.16,l[...,1])*st(.02,.16,l[...,2]))
    k=mix(k,WEISS,st(.018,.004,x)*st(.1,.16,l[...,2])*st(-.05,.0,l[...,1]))
    o=mix(mix(GRAU,GOLD,.35),DUNKEL*.8,st(.18,.30,l[...,1]+.02*n2));o=mix(o,GOLD*.85,st(.2,.6,n[...,2])*st(.33,.2,l[...,1])*.7)
    b=mix(WEISS,mix(GOLD,TIEFGOLD,.4),np.maximum(st(.0,-.1,z)*st(.12,.2,y),0))
    sp=st(.42,.62,p[...,0]+.04*nz)*st(-.75,-.55,z);s=mix(mix(DUNKEL,TIEFGOLD,.25+.3*n2.clip(0,1)),WEISS,sp)
    W=w[...,None];return np.clip(W[...,0,:]*k+W[...,1,:]*o+W[...,2,:]*c+W[...,3,:]*b+W[...,4,:]*s,0,1)
# ---------- Fotokamera: aus Orientierungspunkten zurueckgerechnet
M=lambda s,v:HP+V(s*v[0],v[1],v[2])
PKT=[(M(-1,AUGE+V(0,0,.05)),(608,728)),(M(1,AUGE+V(0,0,.05)),(790,740)),(NASE+V(0,0,.035),(680,935)),(HP+V(0,-.15,.45),(682,1003)),
 (M(-1,OHR_B-HP+V(.0,.05,0)),(533,335)),(M(1,OHR_B-HP+V(.0,.05,0)),(950,375)),
 (M(-1,V(.075,.185,.0)),(690,512)),(M(1,V(.075,.185,.0)),(800,520)),
 (M(-1,V(.066,.105,.215)),(642,655)),(M(1,V(.066,.105,.215)),(765,668)),(HP+V(0,.055,.245),(704,745)),(HP+V(0,.165,.13),(712,590)),(HP+V(0,.0,.31),(692,810)),
 (V(-.14,.02,.36),(600,1490)),(V(.14,.02,.36),(850,1495)),
 (V(-.44,.95,.08),(372,1010)),(V(.44,.95,.08),(1088,1040)),(M(-1,V(.30,.10,-.02)),(425,640)),(M(1,V(.30,.10,-.02)),(1015,640))]
P3=np.array([a for a,_ in PKT]);P2D=np.array([b for _,b in PKT],float)
def kam(q,p):
    ex,ey,ez,yaw,pit,rol,f=q;d=p-V(ex,ey,ez)
    cy,sy=np.cos(yaw),np.sin(yaw);x=d[...,0]*cy+d[...,2]*sy;z=-(-d[...,0]*sy+d[...,2]*cy)
    cp,sp=np.cos(pit),np.sin(pit);y=d[...,1]*cp+z*sp;z2=z*cp-d[...,1]*sp
    cr_,sr=np.cos(rol),np.sin(rol);X=x*cr_-y*sr;Y=x*sr+y*cr_
    return np.stack([750+1000*f*X/z2,1000-1000*f*Y/z2],-1)
gw=np.array([3,3,3,2,1,1,1,1,2,2,2,1,2,.5,.5,.3,.3,.3,.3])[:,None]
best=None
for pit in(.3,.6,.9):
    for dist in(1.8,2.8):
        q0=[0,1.2+dist*np.sin(pit),.3+dist*np.cos(pit),0,pit,0,1.3]
        r=least_squares(lambda q:((kam(q,P3)-P2D)*gw).ravel(),q0,loss='soft_l1',f_scale=30,bounds=([-1,.5,1.2,-.5,-.2,-.3,.6],[1,5,6,.5,1.5,.3,4]))
        if best is None or r.cost<best.cost:best=r
Q=best.x;res=P2D-kam(Q,P3);print('Kamera',np.round(Q,2),'Restfehler px',np.round(np.linalg.norm(res,axis=1)))
TPS=RBFInterpolator(kam(Q,P3),res,kernel='thin_plate_spline',smoothing=4)
FOTO=np.asarray(BILD).astype(float)/255
FOTO=np.stack([gaussian_filter(FOTO[...,i],1.6) for i in range(3)],-1)
KAM=V(*Q[:3])
def foto(p):
    uv=kam(Q,p);uv=uv+TPS(uv);x=np.clip(uv[:,0],0,1499).astype(int);y=np.clip(uv[:,1],0,1999).astype(int);return FOTO[y,x],uv
def sichtbar(p,start=.05):
    d=KAM-p;s=norm(d);t=np.full(len(p),start);v=np.ones(len(p))
    for _ in range(28):
        e=sdf(p+s*t[:,None])-.0;v=np.minimum(v,st(-.02,.012,e));t+=np.clip(e,.012,.12)
    return v
# ---------- Haare
g0=norm(cr)*1.0;mitte=tri.mean(1);Ld=laenge(mitte,None)
dichte=area*np.clip(.10/np.maximum(Ld,.02),.62,5.0)
unter=mitte[:,1]<.03;dichte[unter]*=.05
hinten=st(.1,-.3,mitte[:,2]);dichte*=1-.25*hinten
idx=rng.choice(len(fc),N_HAARE,p=dichte/dichte.sum())
u,v=rng.random((2,N_HAARE));m=u+v>1;u[m]=1-u[m];v[m]=1-v[m]
P=tri[idx,0]+u[:,None]*(tri[idx,1]-tri[idx,0])+v[:,None]*(tri[idx,2]-tri[idx,0])
P-=sdf(P)[:,None]*grad(sdf,P);n=grad(sdf,P)
ok=(d_auge(P)>.003)&(np.linalg.norm((P-NASE)/V(.056,.046,.05),axis=1)>.93)
P=P[ok];n=n[ok];N=len(P)
L=laenge(P,n)*rng.uniform(.68,1.12,N)
f=strom(P,n)
# Straehnen: Nachbarn leicht buendeln
zell=np.floor(P/np.maximum(.045,0)).astype(int);hsh=(zell@np.array([73856093,19349663,83492791]))%4096
bv=rng.normal(size=(4096,3))[hsh]*.13*st(.03,.12,L)[:,None]
j=rng.normal(size=(N,3))*.10
w=region(P);lift=np.where(L<.05,.30,.62)*(1-.3*w[:,3])+.30*w[:,1]
d0=norm(n*lift[:,None]+f*(1-lift)[:,None]+j+bv)
grav=st(.07,.2,L)[:,None]*V(0,-.55,0)
d1=norm(f+n*.10+grav+j*1.2+bv*1.5)
P1=P+d0*(L*.45)[:,None];P2=P1+d1*(L*.55)[:,None]
for _ in range(6):
    for A,mi in((P1,.012),(P2,.010)):
        e=sdf(A);b=np.maximum(mi*np.minimum(1,L/.04)-e,0);A+=grad(sdf,A)*b[:,None]
    P1[:,1]=np.maximum(P1[:,1],.004);P2[:,1]=np.maximum(P2[:,1],.004)
# Farbe
grund=muster(P,n)
mid=P*.25+P1*.45+P2*.30
fo,uv=foto(mid)
fo=np.clip(fo*V(1.10,1.13,1.20),0,1)
lum=fo@V(.3,.59,.11);sat=(fo.max(1)-fo.min(1))/np.maximum(fo.max(1),.01)
zur=np.sum(norm(KAM-mid)*norm(n*.7+f*.0+ (mid-P)/np.maximum(L,1e-3)[:,None]*.5),1)
vis=sichtbar(mid)*st(.02,.34,zur)
rand=st(395,440,uv[:,0])*st(1085,1030,uv[:,0])*st(1440,1340,uv[:,1])*st(330,365,uv[:,1])
ohrl=w[:,1]*st(.4,.7,w[:,1]);vis*=rand*(1-ohrl*st(.2,.0,n[:,2]))
gruen=(fo[:,1]>fo[:,0]*1.02);vis[gruen]*=.0
# Weiss von Raumlicht befreien
lk=P-HP
# Fotofarben nur dort, wo sie sicher sitzen: Gesicht, Ohren, seitliche Maehne. Brust und Koerper folgen dem Grundmuster.
vis*=np.clip(w[:,0]+w[:,1]+st(1.14,1.24,P[:,1])*st(.16,.24,np.abs(P[:,0])),0,1)*st(1.10,1.2,P[:,1])*(1-st(-.12,-.16,lk[:,1])*st(.22,.16,np.abs(P[:,0])))
hell=st(.56,.76,lum)*st(.34,.18,sat)*st(.05,.0,lk[:,1]);brust=np.zeros(N)
ff=fo*.94;ff=mix(ff,WEISS*np.clip(.62+.52*lum,0,1.03)[:,None],np.clip(hell+brust*st(.22,.4,lum),0,1))
ff=np.clip((ff-.015)*1.03,0,1)
ff=mix(ff@V(.3,.59,.11)[:,None]*np.ones(3),ff,.90)
C=np.clip(mix(grund,ff,vis),0,1)
# Lefzen und Lidrand dunkel
l=P-HP;lef=np.abs(l[:,1]+.122-.030*st(.36,.17,l[:,2]));m=st(.007,.003,lef)*st(.20,.25,l[:,2])*st(.46,.40,l[:,2])*w[:,0]
C=mix(C,V(.12,.09,.085),m*.7)
dl=d_auge(P);C=mix(C,V(.06,.045,.045),st(.013,.004,dl)*.95)
C*=rng.uniform(.84,1.10,(N,1))
dun=1-st(.12,.5,C@V(.3,.59,.11))
wurzel=np.clip(C*mix(.74,.62,dun)[:,None],0,1);spitze=np.clip(C*mix(1.05,1.25,dun)[:,None]+dun[:,None]*V(.05,.042,.045),0,1)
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
    return np.clip((.30+.22*hi_)*(1-.75*ao)+.62*di*(.25+.75*sh)*(1-.3*ao),0,1)
nh=norm(n*.75+(P2-P)/np.maximum(L,1e-3)[:,None]*.25)
Li=licht(P1,nh,L)
# Knochen-Gewichte
def gewichte(p):
    r=region(p);kopf=st(1.14,1.36,p[:,1]+.35*(p[:,2]-.12)*st(.0,.3,p[:,2]));kopf=np.maximum(kopf*st(-.25,-.05,p[:,2]),np.clip(r[:,0]+r[:,1],0,1)*st(1.1,1.3,p[:,1]))
    seg=st(-.05,.55,np.where(p[:,0]>0,p[:,0],0)*1.0+st(-.70,-.95,p[:,2])*.12)*r[:,4]
    ohr=st(HP[1]+.13,HP[1]+.30,p[:,1])*st(.08,.13,np.abs(p[:,0]))*np.clip(r[:,1]*1.3,0,1)
    return kopf,seg,ohr
g=gewichte(P)
# ---------- packen
BO=V(-1.3,-.3,-1.4);BS=2.7
u16=lambda p:np.clip((p-BO)/BS*65535,0,65535).astype('<u2');u8=lambda x:np.clip(np.asarray(x)*255,0,255).round().astype('u1');i8=lambda x:np.clip(x*127,-127,127).round().astype('i1')
LS=np.clip(np.maximum(np.linalg.norm(P1-P,axis=1),np.linalg.norm(P2-P,axis=1))*1.02,.004,.5)
br=np.clip(np.where(L<.05,.0032+.02*np.minimum(L,.05),.0044+.010*np.minimum(L,.3)),0,.016)
dt=np.dtype([('p','<u2',3),('w','u1',2),('a','i1',3),('l','u1'),('b','i1',3),('o','u1'),('c0','u1',3),('li','u1'),('c1','u1',3),('br','u1')]);print(dt.itemsize)
H=np.zeros(N,dt);H['p']=u16(P);H['w']=np.stack([u8(g[0]),u8(g[1])],1);H['l']=np.maximum(u8(LS/.5),1);ls=(H['l']/255*.5)[:,None]
H['a']=i8((P1-P)/ls);H['b']=i8((P2-P)/ls);H['o']=u8(g[2]);H['c0']=u8(wurzel);H['c1']=u8(spitze);H['li']=u8(Li);H['br']=u8(br/.02)
H=H[rng.permutation(N)]
nv=grad(sdf,vt);cv=muster(vt,nv);fv,uvv=foto(vt);vv=sichtbar(vt)*st(.1,.4,np.sum(norm(KAM-vt)*nv,1))*st(395,440,uvv[:,0])*st(1085,1030,uvv[:,0])*st(1440,1340,uvv[:,1])
cv=np.clip(mix(cv,np.clip(fv*1.15,0,1),vv*(1-region(vt)[:,1])),0,1)*.62
cv=mix(cv,V(.05,.04,.04),st(.018,.006,d_auge(vt)));gv=gewichte(vt)
innen=region(vt)[:,1]*st(.2,.7,nv[:,2]);cv=mix(cv,V(.34,.24,.22),innen*.6)
dm=np.dtype([('p','<u2',3),('w','u1',2),('n','i1',3),('li','u1'),('c','u1',3),('o','u1')])
MN=np.zeros(len(vt),dm);MN['p']=u16(vt);MN['w']=np.stack([u8(gv[0]),u8(gv[1])],1);MN['n']=i8(nv);MN['li']=u8(licht(vt+nv*.02,nv,None)*.8);MN['c']=u8(cv);MN['o']=u8(gv[2])
b=lambda a:base64.b64encode(a.tobytes()).decode()
meta=dict(bo=BO.tolist(),bs=BS,haare=N,punkte=len(vt),dreiecke=len(fc),kopf=HP.tolist(),auge=AUGE.tolist(),nase=NASE.tolist(),ohr=OHR_A.tolist(),schwanz=SCHW[0].tolist())
ZIEL.open('w').write('// Vorgerechnetes 3D-Modell von Nala (erzeugt von werkzeug/modell-bauen.py)\n(window.Nala=window.Nala||{}).modell='+json.dumps(meta)[:-1]+',\nhaarDaten:"'+b(H)+'",\npunktDaten:"'+b(MN)+'",\nindexDaten:"'+b(fc.astype('<u2'))+'"};\n')
print('Haare',N,'Index max',fc.max())
