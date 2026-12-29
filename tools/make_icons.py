# Draws the icon (a looped band in the four block colours) with no dependencies.
import math, struct, zlib
COL=[(242,183,5),(232,80,58),(61,125,216),(47,158,107)]
def px(x,y):
    d=math.hypot((x-.5)/1.0,(y-.5)/1.0)
    if .20<d<.33: return COL[int(((math.atan2(y-.5,x-.5)/math.tau)+.125)%1*4)%4]
    return (27,33,69)
for n in (180,192,512):
    S=3; rows=b''
    for j in range(n):
        rows+=b'\0'
        for i in range(n):
            s=[px((i+(a+.5)/S)/n,(j+(b+.5)/S)/n) for a in range(S) for b in range(S)]
            rows+=bytes(sum(c[k] for c in s)//9 for k in range(3))
    ch=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    open(f'app/icon-{n}.png','wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+ch(b'IDAT',zlib.compress(rows,9))+ch(b'IEND',b''))
