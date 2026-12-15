"""Independent synthetic challenge. No document or reference inputs."""
import numpy as np
from multiscale import retrieve
import cv2 as cv

def sample(rng,regular):
    y,x=np.mgrid[:24,:112]
    a=np.full(x.shape,195.)
    for i in range(7):
        cx=8+i*16+rng.uniform(-1 if regular else -4,1 if regular else 4)
        cy=12+rng.normal(0,.5 if regular else 2)
        sx,sy=rng.uniform(3,5),rng.uniform(2,4)
        a-=rng.uniform(50,150)*np.exp(-.5*(((x-cx)/sx)**2+((y-cy)/sy)**2))
    return (a+rng.normal(0,3,x.shape)).astype('float32')

def trial(seed,regular,count=10):
    rng=np.random.default_rng(seed)
    left=[sample(rng,regular) for _ in range(count)]
    right=[sample(rng,regular) for _ in range(count)]
    for i,a in enumerate(left):
        roi=a[3:21,21:91]
        if i&1:roi=roi[:,::-1]
        if i&2:roi=roi[::-1]
        right[i][5:20,14:98]=cv.resize(roi,(84,15))*.9+15+rng.normal(0,3,(15,84))
    results,tried,capped=retrieve(left,right)
    best={}
    for rank,i,j,k,*rest in results:best.setdefault((i,j),k)
    return dict(seed=seed,regular=regular,positive=count,located=sum((i,i) in best for i in range(count)),
                correct_direction=sum(best.get((i,i))==i%4 for i in range(count)),
                negative=count*(count-1),false_pairs=sum(i!=j for i,j in best),tested=tried,capped=capped)

if __name__=='__main__':
    import json
    print(json.dumps([trial(seed,regular) for regular in [False,True] for seed in [3471,9364,2888]],indent=2))
