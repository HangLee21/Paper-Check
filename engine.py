import cv2 as cv
import numpy as np
from skimage.metrics import structural_similarity

TRANSFORMS = {"原向": None, "水平翻转": 1, "垂直翻转": 0, "旋转 180°": -1}
SCALES = (.9, 1., 1.1)


def compare(images, boxes, same_page=False):
    crops = []
    for image, (x,y,w,h) in zip(images, boxes):
        if min(x,y)<0 or min(w,h)<16 or y+h>len(image) or x+w>image.shape[1]:
            raise ValueError("请在图内框选至少 16 × 16 像素的区域。")
        crop = image[y:y+h,x:x+w]
        if crop.std()<4:
            raise ValueError("区域纹理不足，请避开空白区域。")
        crops.append(crop)
    if same_page:
        (x,y,w,h),(u,v,a,b) = boxes
        if max(x,u)<min(x+w,u+a) and max(y,v)<min(y+h,v+b):
            raise ValueError("同一页上的两框相交，请分开框选以排除自匹配。")
    t = int(crops[1].size < crops[0].size)
    template, search = crops[t], crops[1-t]
    trials = []
    for name, flip in TRANSFORMS.items():
        rotated = template if flip is None else cv.flip(template,flip)
        for scale in SCALES:
            a = cv.resize(rotated,None,fx=scale,fy=scale,interpolation=cv.INTER_LINEAR)
            h,w = a.shape
            if h>search.shape[0] or w>search.shape[1] or a.std()<4:
                continue
            scores = cv.matchTemplate(search,a,cv.TM_CCOEFF_NORMED)
            _,score,_,(x,y) = cv.minMaxLoc(scores)
            b = search[y:y+h,x:x+w]
            if b.std()<4:
                continue
            trials.append(dict(direction=name,scale=scale,score=score,offset=[x,y,w,h]))
    if not trials:
        raise ValueError("两框尺寸或纹理不适合匹配。请将一侧框得更紧，另一侧扩大为搜索区。")
    best = max(trials,key=lambda r:r['score'])
    x,y,w,h = best['offset']
    f = TRANSFORMS[best['direction']]
    aligned = cv.resize(template if f is None else cv.flip(template,f),None,
                        fx=best['scale'],fy=best['scale'])
    target = search[y:y+h,x:x+w]
    u,v = boxes[1-t][:2]
    result = dict(**best, template=t, hit=[u+x,v+y,w,h], trials=trials,
                  coverage=w*h/search.size, ssim=float(structural_similarity(aligned,target,data_range=255)))
    return result, aligned, target


def sample(seed, width=640, height=320):
    rng = np.random.default_rng(seed)
    y,x = np.mgrid[:height,:width]
    a = rng.normal(219,6,x.shape)
    for j in (.23,.53,.79):
        for i in range(8):
            cx,cy = (i+.5)*width/8, (j+rng.normal(0,.024))*height
            radius = rng.uniform(.027,.05)*width
            a -= rng.uniform(25,189)*np.exp(-((x-cx)/radius)**4-((y-cy)/(.032*height))**2)
    return cv.GaussianBlur(a.clip(0,255).astype('uint8'),(3,3),.65)


def demo():
    a,b = sample(42),sample(19)
    b[118:218,202:522] = cv.flip(a[24:124,80:400],1)
    return [a,b], [[80,24,320,100],[112,84,465,165]]
