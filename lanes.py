"""Independent matching of consecutive dark peaks, without using labels."""
import cv2 as cv
import numpy as np
from scipy.signal import find_peaks

def marks(z):
    v=-cv.GaussianBlur(z.mean(0)[None,:],(5,1),1)[0]
    peaks=find_peaks(v,distance=6,prominence=max(2,.12*np.ptp(v)))[0]
    return peaks

def windows(tiles):
    regions=[]
    for i,(_,_,z) in enumerate(tiles):
        peaks=marks(z)
        for start in range(len(peaks)-3):
            p=peaks[start:start+4]
            spacing=np.diff(p)
            if max(spacing)>min(spacing)*1.75:continue
            radius=int(round(np.median(spacing)*.48))
            if p[0]<radius-2 or p[-1]+radius>len(z[0])+2:continue
            parts=[cv.resize(z[:,max(0,x-radius):x+radius+1],(12,16),interpolation=cv.INTER_AREA) for x in p]
            features=np.stack(parts)
            if min(features.std((1,2)))<4:continue
            regions.append((i,int(p[0])-radius,int(p[-1])+radius+1,features))
    return regions

def unit(z):
    z=z-z.mean(-1,keepdims=True)
    return z/np.maximum(np.linalg.norm(z,axis=-1,keepdims=True),1e-6)

def lane_pairs(A,B):
    left,right=windows(A),windows(B)
    if not left or not right:return [],0
    L=np.array([w[-1] for w in left])
    R=np.array([w[-1] for w in right])
    X=unit(L.reshape(len(L),4,-1))
    found={}
    for k,view in enumerate((R,R[:,::-1,:,::-1],R[:,:,::-1],R[:,::-1,::-1,::-1])):
        Y=unit(view.reshape(len(R),4,-1))
        # Require all four individual peaks to match. An isolated band is insufficient.
        scores=np.stack([X[:,j]@Y[:,j].T for j in range(4)],axis=2)
        for i,j in zip(*np.where((scores.min(2)>=.78)&(scores.mean(2)>=.89))):
            a,x,end,_=left[i];b,u,last,_=right[j]
            raw=float(unit(L[i].ravel())@unit(view[j].ravel()))
            if raw<.90:continue
            if (a,b) in found and found[a,b][0]>=raw:continue
            found[a,b]=(raw,k,a,b,max(0,x),min(end,112),max(0,u),min(last,112),scores[i,j].round(4).tolist())
    return sorted(found.values(),reverse=True),len(left)*len(right)

