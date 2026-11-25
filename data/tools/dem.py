# Builds a heightmap grid (metres) for the map bbox from Terrarium tiles.
import math, sys, numpy as np, json
from PIL import Image
RAW='/home/user/fungame/data/raw/'
S,W,N,E = 49.100,-1.130,49.150,-1.060
z=14
def t(lat,lon):
    n=2**z; return (lon+180)/360*n*256, (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n*256
px0,py0=t(N,W); px1,py1=t(S,E)
tx0,ty0=int(px0//256),int(py0//256); tx1,ty1=int(px1//256),int(py1//256)
mos=np.zeros(((ty1-ty0+1)*256,(tx1-tx0+1)*256))
for x in range(tx0,tx1+1):
  for y in range(ty0,ty1+1):
    a=np.asarray(Image.open(f'{RAW}t_{z}_{x}_{y}.png').convert('RGB')).astype(float)
    mos[(y-ty0)*256:(y-ty0+1)*256,(x-tx0)*256:(x-tx0+1)*256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
G=int(sys.argv[1]) if len(sys.argv)>1 else 257
out=np.zeros((G,G))
for j in range(G):
  for i in range(G):
    lat=N+(S-N)*j/(G-1); lon=W+(E-W)*i/(G-1)
    X,Y=t(lat,lon); X-=tx0*256; Y-=ty0*256
    x0=int(X); y0=int(Y); fx=X-x0; fy=Y-y0
    out[j,i]=(mos[y0,x0]*(1-fx)*(1-fy)+mos[y0,x0+1]*fx*(1-fy)+mos[y0+1,x0]*(1-fx)*fy+mos[y0+1,x0+1]*fx*fy)
print('min',out.min(),'max',out.max(), 'sizeX m', (E-W)*111320*math.cos(math.radians(49.125)), 'sizeY m',(N-S)*110574)
np.save('/home/user/fungame/data/raw/height.npy',out)
v=(out-out.min())/(out.max()-out.min())
Image.fromarray((v*255).astype('uint8')).resize((512,512)).save('/home/user/fungame/data/raw/height_preview.png')
