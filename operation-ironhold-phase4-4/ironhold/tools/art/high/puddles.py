"""Where the yard's water lies, for PUDDLES in assets/light/mirror.js: python3 tools/art/high/puddles.py
Run it again after ground_yard.jpg changes. Prints a box [x0, z0, x1, z1], in whole metres, round each group of pools."""
from pathlib import Path
import numpy as np
from PIL import Image

SIZE, N, JOIN, EDGE = 76, 152, 2, 32     # metres across the picture; cells; cells between pools that share a box; metres to the fence
picture = Image.open(Path(__file__).parents[3]/'assets/textures/high/ground_yard.jpg').split()[1].resize((N*4, N*4), Image.BOX)
wet = (np.asarray(picture)/255 > 0.47).reshape(N, 4, N, 4).sum((1, 3)) > 1      # ground.js shows water from about 0.51, unevenly
todo, boxes = set(zip(*map(np.ndarray.tolist, np.nonzero(wet)))), []
while todo:
    edge = [todo.pop()]; pool = []
    while edge:
        r, c = edge.pop(); pool.append((r, c))
        near = {(r+i, c+j) for i in range(-JOIN, JOIN+1) for j in range(-JOIN, JOIN+1)} & todo
        todo -= near; edge += near
    (z0, x0), (z1, x1) = (np.array(f)*SIZE/N-SIZE/2 for f in (np.min(pool, 0), np.max(pool, 0)+1))
    if len(pool) > 1 and max(x0, z0, -x1, -z1) < EDGE: boxes.append([int(np.floor(x0)), int(np.floor(z0)), int(np.ceil(x1)), int(np.ceil(z1))])
print(str(sorted(boxes)).replace(' ', ''))
