"""Assa as texturas leves do globo. Uso: python3 assar.py <pasta com as imagens originais> <pasta de saída>
mapa-dados.jpg  R=nuvens G=agua B=luzes das cidades   (uma textura no lugar de três)
relevo.jpg      R,G=normal do relevo  B=altitude
paises-id.png   indice do pais em cada pixel (0 = mar), usado para colorir e para o clique"""
import json,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
src,dst=sys.argv[1],sys.argv[2]
W,H=2048,1024
g=lambda f,m='L':Image.open(f'{src}/{f}').convert(m).resize((W,H),Image.LANCZOS)
nuv,agua=g('clouds.jpg'),g('earth-water.png')
n=np.asarray(Image.open(f'{src}/earth-night.jpg').convert('RGB'),np.int16)
luz=np.clip((n[...,0]-n[...,2]*1.05-10)*4.5,0,255).astype(np.uint8)
luz=Image.fromarray(luz).resize((W,H),Image.BOX)
Image.merge('RGB',(nuv,agua,luz)).save(f'{dst}/mapa-dados.jpg',quality=84,subsampling=0,progressive=True)
h=np.asarray(g('earth-topology.png').filter(ImageFilter.GaussianBlur(.8)),np.float32)/255
lat=np.linspace(np.pi/2,-np.pi/2,H)[:,None]
dx=(np.roll(h,-1,1)-np.roll(h,1,1))/np.maximum(np.cos(lat),.15);dy=np.roll(h,-1,0)-np.roll(h,1,0);dy[0]=dy[-1]=0
q=lambda a:Image.fromarray(np.clip(a*127*4+128,0,255).astype(np.uint8))
Image.merge('RGB',(q(-dx),q(dy),Image.fromarray((h*255).astype(np.uint8)))).save(f'{dst}/relevo.jpg',quality=80,subsampling=0,progressive=True)
IW,IH=4096,2048
im=Image.new('L',(IW,IH),0);d=ImageDraw.Draw(im)
def anel(r):
    """Desenrola o antimeridiano; se o anel dá a volta na Terra (Antártida), fecha pelo polo."""
    o=[];desl=0;ant=None
    for x,y in r:
        if ant is not None:
            if x-ant>180:desl-=360
            elif x-ant<-180:desl+=360
        ant=x;o.append((x+desl,y))
    if abs(o[-1][0]-o[0][0])>180:
        o+=[(o[-1][0],-90),(o[0][0],-90)]
    return o
def pinta(r,i):
    p=anel(r)
    for k in(-360,0,360):
        q=[((x+k+180)/360*IW-.5,(90-y)/180*IH-.5) for x,y in p]
        if max(x for x,_ in q)>=0 and min(x for x,_ in q)<IW:d.polygon(q,fill=i)
P=json.load(open('/tmp/poligonos.json'))
# na Antártida do world-atlas 50m a costa vem como segundo anel (o primeiro é só a linha do polo)
volta=lambda r:max(x for x,_ in r)-min(x for x,_ in r)>350
todos=[(i,p[1] if len(p)>1 and volta(p[1]) else p[0]) for i,ps in P for p in ps or []]
# do maior para o menor: enclaves (Lesoto, San Marino, Vaticano) ficam por cima
todos.sort(key=lambda t:-(max(x for x,_ in t[1])-min(x for x,_ in t[1])))
for i,r in todos:pinta(r,i)
im.save(f'{dst}/paises-id.png',optimize=True)
