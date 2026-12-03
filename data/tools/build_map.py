# PROTOTYPE - NOT FOR PRODUCTION
# Builds the Saint-Lô map for the game from real elevation (Mapzen/AWS Terrarium tiles,
# EU-DEM/SRTM based) plus a hand-placed 1944 layout: villages, nodes, roads routed over the
# real terrain, Voronoi bocage fields with hedgerows, the ruined town.
# OSM was not reachable from the build machine, so roads and fields are generated, not traced.
import math, json, base64, heapq, io, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import Voronoi, cKDTree

random.seed(7); np.random.seed(7)
ROOT = '/home/user/fungame/'
OUT = ROOT + 'prototypes/saint-lo-1944/assets/'
S, W, N, E = 49.100, -1.130, 49.150, -1.060
SX = (E - W) * 111320 * math.cos(math.radians((S + N) / 2))   # metres east-west
SY = (N - S) * 110574                                          # metres north-south

# ---------------------------------------------------------------- heights, 513 grid ~10 m
h0 = np.load(ROOT + 'data/raw/height.npy')            # 257x257, rows north->south
G = 513
H = ndimage.zoom(h0, (G - 1) / (h0.shape[0] - 1), order=3)[:G, :G]
DX, DZ = SX / (G - 1), SY / (G - 1)

def g2w(r, c):  # grid (row, col) -> world (x east, z south), centred
    return c * DX - SX / 2, r * DZ - SY / 2
def w2g(x, z):
    return (z + SY / 2) / DZ, (x + SX / 2) / DX
def ll2w(lat, lon):
    return (lon - W) / (E - W) * SX - SX / 2, (N - lat) / (N - S) * SY - SY / 2
def hat(x, z):
    r, c = w2g(x, z); r = min(max(r, 0), G - 1.001); c = min(max(c, 0), G - 1.001)
    r0, c0 = int(r), int(c); fr, fc = r - r0, c - c0
    return (H[r0, c0] * (1 - fr) * (1 - fc) + H[r0, c0 + 1] * (1 - fr) * fc +
            H[r0 + 1, c0] * fr * (1 - fc) + H[r0 + 1, c0 + 1] * fr * fc)

def astar(cost, start, goal):
    R, C = cost.shape
    INF = 1e18
    dist = np.full(cost.shape, INF); prev = -np.ones(cost.shape, dtype=np.int64)
    sr, sc = start; gr, gc = goal
    dist[sr, sc] = 0
    pq = [(0, sr, sc)]
    nb = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1), (-1, -1, 1.414), (-1, 1, 1.414), (1, -1, 1.414), (1, 1, 1.414),
          (-2, -1, 2.236), (-2, 1, 2.236), (2, -1, 2.236), (2, 1, 2.236), (-1, -2, 2.236), (1, -2, 2.236), (-1, 2, 2.236), (1, 2, 2.236)]
    while pq:
        f, r, c = heapq.heappop(pq)
        if (r, c) == (gr, gc): break
        d = dist[r, c]
        for dr, dc, l in nb:
            rr, cc = r + dr, c + dc
            if 0 <= rr < R and 0 <= cc < C:
                mr, mc = r + (dr // 2 if abs(dr) == 2 else 0), c + (dc // 2 if abs(dc) == 2 else 0)
                nd = d + l * (cost[r, c] + cost[rr, cc] + 2 * cost[mr, mc]) / 4
                if nd < dist[rr, cc]:
                    dist[rr, cc] = nd; prev[rr, cc] = r * C + c
                    heapq.heappush(pq, (nd + math.hypot(rr - gr, cc - gc), rr, cc))
    path = []; k = gr * C + gc
    while k >= 0:
        path.append((k // C, k % C))
        if k == sr * C + sc: break
        k = prev[k // C, k % C]
    return path[::-1]

def chaikin(pts, n=3):
    for _ in range(n):
        out = [pts[0]]
        for a, b in zip(pts[:-1], pts[1:]):
            out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        out.append(pts[-1]); pts = out
    return pts

def resample(pts, step):
    out = [pts[0]]; acc = 0
    for a, b in zip(pts[:-1], pts[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1]); t = 0
        while acc + (L - t) >= step:
            t += step - acc; acc = 0
            out.append((a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L))
        acc += L - t
    if math.hypot(out[-1][0] - pts[-1][0], out[-1][1] - pts[-1][1]) > step * 0.3: out.append(pts[-1])
    return out

# ---------------------------------------------------------------- the Vire
hmin = H.min()
rcost = np.exp((H - hmin) / 4.0)
start = (G - 1, int(np.argmin(H[-1])))
end = (int(np.argmin(H[:, 0])), 0)
rp = astar(rcost, start, end)
river = chaikin([g2w(r, c) for r, c in rp], 4)
river = resample(river, 12)
# water level: running minimum downstream (south -> west exit), a little under the banks
lv = []; m = 1e9
for x, z in river:
    m = min(m, hat(x, z)); lv.append(m)
lv = np.array(lv)
lv = ndimage.uniform_filter1d(lv, 9) - 1.2
RIVER_W = 22.0
riv_tree = cKDTree(np.array(river))
# carve the channel
gx, gz = np.meshgrid(np.arange(G) * DX - SX / 2, np.arange(G) * DZ - SY / 2)
d, idx = riv_tree.query(np.stack([gx.ravel(), gz.ravel()], 1))
d = d.reshape(G, G); wl = lv[idx].reshape(G, G)
bed = wl - 2.5
bank = np.clip((d - RIVER_W / 2) / 40.0, 0, 1)            # 0 in channel -> 1 at 40 m beyond bank
target = bed * (1 - bank) + H * bank
inside = d < RIVER_W / 2 + 40
H = np.where(inside, np.minimum(H, target), H)
river_d = d

# ---------------------------------------------------------------- nodes (1944 layout)
def gp(r257, c257):
    return g2w(r257 * 2, c257 * 2)
NODES = [
    dict(id='us_hq', name='US-Gefechtsstand', sub='Straße nach Isigny', kind='hq', owner='us', pos=gp(10, 150)),
    dict(id='sgm', name='Saint-Georges-Montcocq', sub='Dorf', kind='village', owner='us', pos=gp(70, 150)),
    dict(id='h122', name='Höhe 122', sub='Höhenrücken', kind='hill', owner='de', pos=gp(82, 182)),
    dict(id='rampan', name='Rampan', sub='Weiler an der Vire', kind='village', owner='neutral', pos=gp(88, 64)),
    dict(id='mesnil', name='Le Mesnil-Rouxelin', sub='Dorf', kind='village', owner='neutral', pos=gp(42, 226)),
    dict(id='madeleine', name='La Madeleine', sub='Kapelle, Straße nach Bayeux', kind='crossroads', owner='de', pos=gp(158, 210)),
    dict(id='bridge', name='Vire-Brücke', sub='Brücke', kind='bridge', owner='de', pos=None),
    dict(id='stlo', name='Saint-Lô', sub='Stadt, deutscher Gefechtsstand', kind='hq', owner='de', pos=gp(178, 146)),
]
# bridge: river point nearest the west side of town, a little north
sx, sz = NODES[-1]['pos']
cand = [p for p in river if p[0] < sx - 120]
bp = min(cand, key=lambda p: math.hypot(p[0] - (sx - 300), p[1] - (sz - 120)))
NODES[6]['pos'] = bp
for n in NODES:
    n['pos'] = [round(n['pos'][0], 1), round(n['pos'][1], 1)]
nid = {n['id']: i for i, n in enumerate(NODES)}

EDGES = [('us_hq', 'sgm'), ('us_hq', 'mesnil'), ('us_hq', 'rampan'), ('sgm', 'rampan'), ('sgm', 'h122'),
         ('h122', 'mesnil'), ('h122', 'madeleine'), ('mesnil', 'madeleine'), ('sgm', 'stlo'),
         ('rampan', 'bridge'), ('bridge', 'stlo'), ('madeleine', 'stlo')]

# ---------------------------------------------------------------- roads over the real terrain
gy, gxx = np.gradient(H, DZ, DX)
slope = np.hypot(gy, gxx)
rnoise = ndimage.zoom(np.random.rand(24, 24), G / 24, order=3)[:G, :G]
rc = (1 + 1.6 * rnoise) * (1 + 60 * slope ** 2) + np.where(river_d < RIVER_W / 2 + 6, 400.0, 0.0)
road_used = np.zeros_like(H, dtype=bool)
roads = []
def route(a, b, kind='main'):
    ra, ca = [int(round(v)) for v in w2g(*a)]; rb, cb = [int(round(v)) for v in w2g(*b)]
    ra, ca, rb, cb = [min(max(v, 0), G - 1) for v in (ra, ca, rb, cb)]
    cost = rc * np.where(road_used, 0.35, 1.0)
    p = astar(cost, (ra, ca), (rb, cb))
    for r, c in p: road_used[r, c] = True
    pts = [tuple(a)] + [g2w(r, c) for r, c in p[1:-1]] + [tuple(b)]
    pts = chaikin(pts, 3); pts = resample(pts, 10)
    roads.append(dict(kind=kind, pts=pts))
    return pts

# the bridge itself is crossable
for n in [NODES[6]]:
    r, c = [int(round(v)) for v in w2g(*n['pos'])]
    rc[max(r - 4, 0):r + 5, max(c - 4, 0):c + 5] = 1 + 60 * slope[max(r - 4, 0):r + 5, max(c - 4, 0):c + 5] ** 2

edges = []
for a, b in EDGES:
    pts = route(NODES[nid[a]]['pos'], NODES[nid[b]]['pos'])
    L = sum(math.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(pts[:-1], pts[1:]))
    edges.append(dict(a=a, b=b, len=round(L), path=[[round(x, 1), round(z, 1)] for x, z in pts]))
# exit roads, scenery only: the towns beyond the map edge
def edgept(r257, c257): return g2w(r257 * 2, c257 * 2)
route(NODES[nid['us_hq']]['pos'], edgept(0, 152), 'exit')            # to Isigny
route(NODES[nid['stlo']]['pos'], edgept(256, 150), 'exit')           # to Villedieu
route(NODES[nid['stlo']]['pos'], edgept(200, 256), 'exit')           # to Torigni
route(NODES[nid['madeleine']]['pos'], edgept(140, 256), 'exit')      # to Bayeux
route(NODES[nid['bridge']]['pos'], edgept(196, 0), 'exit')           # to Coutances / Périers
route(NODES[nid['rampan']]['pos'], edgept(40, 0), 'exit')            # to Pont-Hébert
route(NODES[nid['mesnil']]['pos'], edgept(0, 236), 'exit')
# a few farm lanes
for (r1, c1), (r2, c2) in [((120, 100), (70, 150)), ((40, 90), (10, 150)), ((120, 236), (82, 182)), ((210, 200), (178, 146)), ((60, 30), (88, 64))]:
    route(edgept(r1, c1), edgept(r2, c2), 'lane')
# Saint-Lô streets: a loose web around the old town
_tc = NODES[nid['stlo']]['pos']
for k in range(9):
    a = k / 9 * 6.283 + 0.3
    route((_tc[0] + math.cos(a) * 330, _tc[1] + math.sin(a) * 330), (_tc[0] + math.cos(a + 1.9) * 160, _tc[1] + math.sin(a + 1.9) * 160), 'street')

# flatten the terrain under roads (cut and fill toward a smoothed road profile)
road_pts = []
for rd in roads:
    hs = np.array([hat(x, z) for x, z in rd['pts']])
    hs = ndimage.uniform_filter1d(hs, 5)
    for (x, z), hh in zip(rd['pts'], hs):
        road_pts.append((x, z, hh, 4.0 if rd['kind'] != 'lane' else 3.0))
rt = cKDTree(np.array([(p[0], p[1]) for p in road_pts]))
rd_d, rd_i = rt.query(np.stack([gx.ravel(), gz.ravel()], 1))
rd_d = rd_d.reshape(G, G); rd_h = np.array([p[2] for p in road_pts])[rd_i].reshape(G, G)
wgt = np.clip(1 - (rd_d - 4) / 14, 0, 1)
H = H * (1 - wgt * 0.85) + rd_h * wgt * 0.85
# keep the river carved
H = np.where(river_d < RIVER_W / 2 + 2, np.minimum(H, wl - 2.0), H)

# ---------------------------------------------------------------- settlements
buildings = []   # x, z, rot, w, d, h, type(0 house 1 barn 2 church 3 ruin 4 rubble)
def near_road(x, z):
    d, i = rt.query((x, z)); p = road_pts[i]
    # direction from nearby road points
    j = max(i - 1, 0); k = min(i + 1, len(road_pts) - 1)
    ang = math.atan2(road_pts[k][1] - road_pts[j][1], road_pts[k][0] - road_pts[j][0])
    return d, ang, p
def place_cluster(cx, cz, n, radius, ruin_p, town=False):
    tries = 0; placed = 0
    while placed < n and tries < n * 40:
        tries += 1
        a = random.random() * 6.283; r = radius * math.sqrt(random.random())
        x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
        d, ang, p = near_road(x, z)
        if d < 9 or d > (40 if town else 70): continue
        if river_d[int(round(w2g(x, z)[0])), int(round(w2g(x, z)[1]))] < RIVER_W / 2 + 15: continue
        big = random.random() < (0.2 if town else 0.35)
        w = random.uniform(9, 14) if not big else random.uniform(16, 24)
        dd = random.uniform(6, 8) if not big else random.uniform(8, 11)
        ok = all(math.hypot(x - b[0], z - b[1]) > (max(w, b[3]) * 0.75 + 3) for b in buildings)
        if not ok: continue
        t = 1 if (big and not town) else 0
        if random.random() < ruin_p: t = 3 if random.random() < 0.7 else 4
        hgt = random.uniform(6, 9) if t != 1 else random.uniform(7, 10)
        rot = ang + (0 if random.random() < 0.8 else math.pi / 2) + random.uniform(-0.08, 0.08)
        buildings.append([round(x, 1), round(z, 1), round(rot, 3), round(w, 1), round(dd, 1), round(hgt, 1), t])
        placed += 1
for nd in NODES:
    x, z = nd['pos']
    if nd['id'] == 'stlo':
        # Saint-Lô: terraced rows along every street, mostly gutted by the bombing of June 1944
        tc = (x, z)
        gridB = {}
        def free(px, pz, rad):
            gx, gz = int(px // 20), int(pz // 20)
            for i in range(gx - 1, gx + 2):
                for j in range(gz - 1, gz + 2):
                    for (bx, bz, br) in gridB.get((i, j), []):
                        if math.hypot(px - bx, pz - bz) < rad + br: return False
            return True
        for rd in roads:
            pts = resample(rd['pts'], 2.0)
            k = 0
            while k < len(pts) - 2:
                px, pz = pts[k]
                if math.hypot(px - tc[0], pz - tc[1]) > 400: k += 1; continue
                a2 = math.atan2(pts[k + 1][1] - pz, pts[k + 1][0] - px)
                front = random.uniform(6.5, 10); depth = random.uniform(8, 12)
                for side in (-1, 1):
                    off = 6.5 + depth / 2
                    bx, bz = px - math.sin(a2) * off * side, pz + math.cos(a2) * off * side
                    if rivd(bx, bz) < RIVER_W / 2 + 10 if 'rivd' in dir() else river_d[int(round(w2g(bx, bz)[0])), int(round(w2g(bx, bz)[1]))] < RIVER_W / 2 + 10: continue
                    d_r, _ = rt.query((bx, bz))
                    if d_r < depth / 2 + 4: continue
                    if not free(bx, bz, max(front, depth) * 0.45): continue
                    v = random.random()
                    t = 3 if v < 0.68 else (4 if v < 0.8 else 0)
                    hgt = random.uniform(7.5, 11.5)
                    buildings.append([round(bx, 1), round(bz, 1), round(a2 + random.uniform(-0.03, 0.03), 3), round(front, 1), round(depth, 1), round(hgt, 1), t])
                    gridB.setdefault((int(bx // 20), int(bz // 20)), []).append((bx, bz, max(front, depth) * 0.45))
                k += max(1, int((front + random.uniform(0, 1.5)) / 2.0))
        buildings.append([round(x + 30, 1), round(z - 20, 1), 0.2, 34, 14, 16, 2])   # Notre-Dame, damaged
    elif nd['kind'] in ('village',):
        place_cluster(x, z, 16, 150, 0.15)
        buildings.append([round(x + 12, 1), round(z + 18, 1), random.uniform(0, 3), 22, 9, 11, 2])
    elif nd['kind'] == 'crossroads':
        place_cluster(x, z, 7, 110, 0.3)
        buildings.append([round(x + 18, 1), round(z - 14, 1), 0.4, 13, 7, 8, 2])     # the chapel
    elif nd['kind'] == 'hq':
        place_cluster(x, z, 6, 120, 0.0)
    elif nd['kind'] == 'bridge':
        place_cluster(x + 60, z, 5, 90, 0.5)
    elif nd['kind'] == 'hill':
        place_cluster(x, z, 3, 140, 0.2)
# scattered farms
for _ in range(26):
    x = random.uniform(-SX / 2 + 150, SX / 2 - 150); z = random.uniform(-SY / 2 + 150, SY / 2 - 150)
    if min(math.hypot(x - n['pos'][0], z - n['pos'][1]) for n in NODES) < 350: continue
    place_cluster(x, z, random.randint(2, 4), 60, 0.1)
town_c = NODES[nid['stlo']]['pos']

# ---------------------------------------------------------------- fields, hedges, woods, orchards
# Bocage parcels: large farm blocks split recursively across their long axis, which gives the
# irregular, roughly rectangular 0.5-2 ha fields of the Norman bocage (not a honeycomb).
from shapely.geometry import Polygon, LineString, box as sbox
from shapely.ops import split as ssplit
def slope_at(x, z):
    r, c = w2g(x, z); r = int(min(max(r, 0), G - 1)); c = int(min(max(c, 0), G - 1)); return slope[r, c]
def rivd(x, z):
    r, c = w2g(x, z); r = int(min(max(r, 0), G - 1)); c = int(min(max(c, 0), G - 1)); return river_d[r, c]
def in_town(x, z): return math.hypot(x - town_c[0], z - town_c[1]) < 470
bseeds = []
for zz in np.arange(-SY / 2 - 300, SY / 2 + 300, 380):
    for xx in np.arange(-SX / 2 - 300, SX / 2 + 300, 380):
        bseeds.append((xx + random.uniform(-150, 150), zz + random.uniform(-150, 150)))
bvor = Voronoi(np.array(bseeds))
frame = sbox(-SX / 2 - 20, -SY / 2 - 20, SX / 2 + 20, SY / 2 + 20)
fields = []
def subdivide(poly, target):
    if poly.area < target or poly.area < 2500:
        fields.append(poly); return
    rr = poly.minimum_rotated_rectangle
    c = list(rr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    L1, L2 = math.hypot(*e1), math.hypot(*e2)
    ax = e1 if L1 > L2 else e2; La = max(L1, L2)
    ang = math.atan2(ax[1], ax[0]) + math.pi / 2 + random.uniform(-0.22, 0.22)
    cx, cy = poly.centroid.x, poly.centroid.y
    off = random.uniform(-0.18, 0.18) * La
    cx += ax[0] / La * off; cy += ax[1] / La * off
    ln = LineString([(cx - math.cos(ang) * 3000, cy - math.sin(ang) * 3000), (cx + math.cos(ang) * 3000, cy + math.sin(ang) * 3000)])
    parts = ssplit(poly, ln)
    if len(parts.geoms) < 2: fields.append(poly); return
    for p in parts.geoms:
        if p.geom_type == 'Polygon': subdivide(p, target * random.uniform(0.85, 1.15))
for reg_i, reg in enumerate(bvor.point_region):
    poly = bvor.regions[reg]
    if -1 in poly or not poly: continue
    P = Polygon([bvor.vertices[v] for v in poly]).intersection(frame)
    if P.is_empty or P.geom_type != 'Polygon': continue
    fn_ = random.random()
    subdivide(P, random.uniform(7000, 19000) if fn_ < 0.75 else random.uniform(16000, 32000))
# field type: 0 pasture 1 hay (cut) 2 wheat 3 orchard 4 wood 5 town garden
ftype = []
farms = np.array([(b[0], b[1]) for b in buildings]); ftree = cKDTree(farms)
for f in fields:
    x, z = f.centroid.x, f.centroid.y
    s = slope_at(x, z)
    if s > 0.15 or (rivd(x, z) < 130 and random.random() < 0.6): t = 4
    elif in_town(x, z): t = 5 if math.hypot(x - town_c[0], z - town_c[1]) < 300 else 0
    else:
        v = random.random(); near_farm = ftree.query((x, z))[0] < 170
        t = 3 if (near_farm and v < 0.22) else (0 if v < 0.76 else (1 if v < 0.86 else (2 if v < 0.95 else 4)))
    ftype.append(t)
seeds = np.array([(f.centroid.x, f.centroid.y) for f in fields])
hedges = []   # x, z, ang
trees = []    # x, z, scale, kind (0 oak 1 apple 2 poplar 3 wood)
gates = []
def ok_point(x, z):
    if abs(x) > SX / 2 - 5 or abs(z) > SY / 2 - 5: return False
    if rivd(x, z) < RIVER_W / 2 + 6: return False
    if in_town(x, z) and math.hypot(x - town_c[0], z - town_c[1]) < 330: return False
    d, _ = rt.query((x, z))
    if d < 5.0: return False
    return True
for f, t in zip(fields, ftype):
    if t in (4, 5): continue
    co = list(f.exterior.coords)
    per = f.exterior.length
    gate_s = random.uniform(0, per)
    s_acc = 0
    for A, B in zip(co[:-1], co[1:]):
        L = math.hypot(B[0] - A[0], B[1] - A[1])
        if L < 1: continue
        ang = math.atan2(B[1] - A[1], B[0] - A[0])
        n = max(1, int(L / 7.5)); wob = random.uniform(0, 6.28)
        for k in range(n):
            tt = (k + 0.5) / n; sp = s_acc + tt * L
            if abs(sp - gate_s) < 5:
                gates.append(((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)); continue
            w = math.sin(wob + tt * 3.1) * 1.2
            x = A[0] + (B[0] - A[0]) * tt - math.sin(ang) * w; z = A[1] + (B[1] - A[1]) * tt + math.cos(ang) * w
            if not ok_point(x, z): continue
            hedges.append((x, z, ang))
            if random.random() < 0.15:
                trees.append((x + random.uniform(-1, 1), z + random.uniform(-1, 1), random.uniform(0.8, 1.35), 0))
        s_acc += L
# hedges along roads, both sides (sunken lanes)
for rd in roads:
    pts = resample(rd['pts'], 7.5)
    for i in range(1, len(pts) - 1):
        x0, z0 = pts[i - 1]; x1, z1 = pts[i + 1]
        ang = math.atan2(z1 - z0, x1 - x0); nx, nz = -math.sin(ang), math.cos(ang)
        for side in (-1, 1):
            off = 6.5 if rd['kind'] != 'lane' else 5.0
            x, z = pts[i][0] + nx * off * side, pts[i][1] + nz * off * side
            if not ok_point(x, z): continue
            if any(math.hypot(x - b[0], z - b[1]) < max(b[3], b[4]) * 0.8 + 6 for b in buildings if abs(x - b[0]) < 40 and abs(z - b[1]) < 40): continue
            if any(math.hypot(x - n['pos'][0], z - n['pos'][1]) < 22 for n in NODES): continue
            hedges.append((x, z, ang))
            if random.random() < 0.22: trees.append((x, z, random.uniform(0.8, 1.3), 0))
# thin hedges that overlap
ht = cKDTree(np.array([(h[0], h[1]) for h in hedges]))
keep = np.ones(len(hedges), bool)
for i, (x, z, a) in enumerate(hedges):
    if not keep[i]: continue
    for j in ht.query_ball_point((x, z), 4.5):
        if j > i: keep[j] = False
hedges = [h for h, k in zip(hedges, keep) if k]
# woods and orchards
from shapely.geometry import Point
from shapely.prepared import prep
for f, t in zip(fields, ftype):
    if t not in (3, 4): continue
    pf = prep(f.buffer(-5 if t == 3 else -2)); x0, z0, x1, z1 = f.bounds
    if t == 4:
        for _ in range(int(f.area / 420)):
            px, pz = random.uniform(x0, x1), random.uniform(z0, z1)
            if pf.contains(Point(px, pz)) and ok_point(px, pz): trees.append((px, pz, random.uniform(1.1, 1.7), 3))
    else:
        a = random.uniform(0, 3.14); cx, cz = f.centroid.x, f.centroid.y
        for i in range(-12, 13, 1):
            for j in range(-12, 13, 1):
                px = cx + (i * math.cos(a) - j * math.sin(a)) * 10; pz = cz + (i * math.sin(a) + j * math.cos(a)) * 10
                if random.random() < 0.85 and pf.contains(Point(px, pz)) and ok_point(px, pz): trees.append((px + random.uniform(-1.6, 1.6), pz + random.uniform(-1.6, 1.6), random.uniform(0.65, 1.05), 1))
# poplars along the Vire
for i, (x, z) in enumerate(river):
    if i % 3: continue
    ang = math.atan2(river[min(i + 1, len(river) - 1)][1] - z, river[min(i + 1, len(river) - 1)][0] - x)
    for side in (-1, 1):
        px, pz = x - math.sin(ang) * (RIVER_W / 2 + 7) * side, z + math.cos(ang) * (RIVER_W / 2 + 7) * side
        if random.random() < 0.5 and not in_town(px, pz): trees.append((px, pz, random.uniform(0.9, 1.2), 2))
# trees shredded by shellfire around the town and along the front
for i, (x, z, sc, kind) in enumerate(trees):
    dtc = math.hypot(x - town_c[0], z - town_c[1])
    if (dtc < 650 and random.random() < 0.55) or (dtc < 1100 and random.random() < 0.15):
        trees[i] = (x, z, sc, 4)
# craters: the June bombing of Saint-Lô, and the artillery along the front north of it
craters = []
for _ in range(420):
    a = random.uniform(0, 6.28); r = random.uniform(120, 900) * random.uniform(0.6, 1.0)
    x, z = town_c[0] + math.cos(a) * r, town_c[1] + math.sin(a) * r * 0.8
    if abs(x) < SX / 2 - 20 and abs(z) < SY / 2 - 20 and rivd(x, z) > RIVER_W: craters.append((round(x, 1), round(z, 1), round(random.uniform(3.5, 8.5), 1)))
front = [e for e in edges if (e['a'], e['b']) in (('sgm', 'h122'), ('h122', 'madeleine'), ('sgm', 'stlo'), ('rampan', 'bridge'), ('h122', 'mesnil'), ('sgm', 'rampan'))]
for e in front:
    for _ in range(140):
        px, pz = random.choice(e['path'])
        x, z = px + random.gauss(0, 120), pz + random.gauss(0, 120)
        if abs(x) < SX / 2 - 20 and abs(z) < SY / 2 - 20 and rivd(x, z) > RIVER_W: craters.append((round(x, 1), round(z, 1), round(random.uniform(1.8, 4.5), 1)))
# burnt-out vehicles left along the roads by earlier fighting
wrecks = []
for e, frac, kind in [(e, f, k) for e in front for f, k in [(0.35, random.randint(0, 3)), (0.7, random.randint(0, 3))]]:
    i = int(len(e['path']) * frac); (x0, z0), (x1, z1) = e['path'][i], e['path'][min(i + 1, len(e['path']) - 1)]
    ang = math.atan2(z1 - z0, x1 - x0) + random.uniform(-0.6, 0.6)
    off = random.choice((-1, 1)) * random.uniform(7, 12)
    wrecks.append([round(x0 - math.sin(ang) * off, 1), round(z0 + math.cos(ang) * off, 1), round(ang, 2), kind])
print('hedges', len(hedges), 'trees', len(trees), 'buildings', len(buildings), 'craters', len(craters), file=sys.stderr)

# ---------------------------------------------------------------- textures: colour + mask at 2048
T = 2048
def w2t(x, z): return (x + SX / 2) / SX * T, (z + SY / 2) / SY * T
col = Image.new('RGB', (T, T), (74, 92, 44)); dr = ImageDraw.Draw(col)
mask = Image.new('RGB', (T, T), (0, 0, 0)); dm = ImageDraw.Draw(mask)
palette = {0: [(84, 112, 46), (92, 118, 50), (78, 106, 44), (98, 120, 54), (88, 110, 42)],
           1: [(132, 128, 84), (124, 122, 78), (140, 132, 88)],
           2: [(170, 148, 86), (176, 152, 90), (160, 140, 80)],
           3: [(84, 104, 50), (80, 100, 46)],
           4: [(52, 62, 34)], 5: [(92, 98, 64)]}
for f, t in zip(fields, ftype):
    pts = [w2t(*p) for p in f.exterior.coords]
    c = random.choice(palette[t]); jit = random.uniform(-6, 6)
    c = tuple(int(min(255, max(0, v + jit))) for v in c)
    if t in (1, 2):
        # mowing swaths / crop rows along the field's long axis, clipped to the parcel
        xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
        bx0, bz0 = int(min(xs)) - 1, int(min(zs)) - 1; bx1, bz1 = int(max(xs)) + 2, int(max(zs)) + 2
        wpx, hpx = max(1, bx1 - bx0), max(1, bz1 - bz0)
        lay = Image.new('RGB', (wpx, hpx), c); dl = ImageDraw.Draw(lay)
        rr = f.minimum_rotated_rectangle; cc = list(rr.exterior.coords)
        e1 = (cc[1][0] - cc[0][0], cc[1][1] - cc[0][1]); e2 = (cc[2][0] - cc[1][0], cc[2][1] - cc[1][1])
        ax = e1 if math.hypot(*e1) > math.hypot(*e2) else e2; La = math.hypot(*ax); ux, uz = ax[0] / La, ax[1] / La
        R = max(wpx, hpx) * 1.5; step = (7.0 if t == 1 else 4.0) / SX * T
        tone = tuple(int(v * (1.1 if t == 1 else 0.9)) for v in c)
        k = -R; cxp, czp = wpx / 2, hpx / 2
        while k < R:
            px, pz = cxp - uz * k, czp + ux * k
            dl.line([(px - ux * R, pz - uz * R), (px + ux * R, pz + uz * R)], fill=tone, width=1)
            k += step * 2
        m = Image.new('L', (wpx, hpx), 0); ImageDraw.Draw(m).polygon([(p[0] - bx0, p[1] - bz0) for p in pts], fill=255)
        col.paste(lay, (bx0, bz0), m)
        dm.polygon(pts, fill=(0, 90 if t == 1 else 150, 0))
    else:
        dr.polygon(pts, fill=c)
    if t == 4: dm.polygon(pts, fill=(0, 200, 0))
# the darker, lusher margin that grows under each hedge
for f, t in zip(fields, ftype):
    if t in (4, 5): continue
    dr.line([w2t(*p) for p in f.exterior.coords], fill=(60, 76, 36), width=4)
# worn earth at field gates
for x, z in gates:
    px, pz = w2t(x, z); dr.ellipse([px - 3, pz - 3, px + 3, pz + 3], fill=(104, 96, 66))
# town ground
tx, tz = w2t(*town_c); rr = 470 / SX * T
def blob(cx, cz, r, n=9, jag=0.45):
    pts = []
    a0 = random.uniform(0, 6.28)
    for k in range(n):
        a = a0 + k / n * 6.283; rr = r * random.uniform(1 - jag, 1 + jag * 0.6)
        pts.append(w2t(cx + math.cos(a) * rr, cz + math.sin(a) * rr))
    return pts
for b in buildings:
    if b[6] in (3, 4) or math.hypot(b[0] - town_c[0], b[1] - town_c[1]) < 480:
        ruined = b[6] in (3, 4)
        size = max(b[3], b[4])
        for _ in range(3 if ruined else 1):
            ox, oz = random.uniform(-0.3, 0.3) * size, random.uniform(-0.3, 0.3) * size
            tone = random.randint(-10, 10)
            dr.polygon(blob(b[0] + ox, b[1] + oz, size * (0.75 if ruined else 0.55) + random.uniform(2, 6)), fill=(92 + tone, 88 + tone, 82 + tone) if ruined else (90, 86, 76))
            if ruined: dm.polygon(blob(b[0] + ox, b[1] + oz, size * 0.75 + 3), fill=(0, 0, 235))
# river banks
for k in range(len(river) - 1):
    a = w2t(*river[k]); b = w2t(*river[k + 1])
    dr.line([a, b], fill=(58, 70, 40), width=int((RIVER_W + 16) / SX * T))
    dr.line([a, b], fill=(40, 52, 44), width=int(RIVER_W / SX * T))
    dm.line([a, b], fill=(0, 220, 0), width=int((RIVER_W + 10) / SX * T))
# hedge bases
for x, z, a in hedges:
    px, pz = w2t(x, z); dr.ellipse([px - 1.6, pz - 1.6, px + 1.6, pz + 1.6], fill=(44, 54, 30))
# roads
for rd in roads:
    wpx = (8.0 if rd['kind'] != 'lane' else 5.5) / SX * T
    pts = [w2t(x, z) for x, z in rd['pts']]
    dr.line(pts, fill=(118, 112, 92), width=max(2, int(wpx + 2.5)), joint='curve')
    dr.line(pts, fill=(150, 140, 112), width=max(2, int(wpx)), joint='curve')
    dm.line(pts, fill=(255, 0, 0), width=max(2, int(wpx + 1)), joint='curve')
# building footprints darken the ground
for b in buildings:
    px, pz = w2t(b[0], b[1]); r = max(b[3], b[4]) / SX * T
    dr.ellipse([px - r, pz - r, px + r, pz + r], fill=(96, 90, 78))
# Saint-Lô's streets half-buried in fallen masonry, with dark scorch where houses burned
for rd in roads:
    for (x, z) in resample(rd['pts'], 7):
        dtc = math.hypot(x - town_c[0], z - town_c[1])
        if dtc > 430 or random.random() < dtc / 600: continue
        side = random.choice((-1, 1)); x2, z2 = x + random.uniform(-4, 4), z + random.uniform(-4, 4)
        dr.polygon(blob(x2, z2, random.uniform(2.5, 6.5), 7, 0.55), fill=(96 + random.randint(-12, 8), 92 + random.randint(-12, 8), 86 + random.randint(-12, 8)))
        dm.polygon(blob(x2, z2, random.uniform(2.5, 5.5), 7, 0.55), fill=(0, 0, 220))
for b in buildings:
    if b[6] == 3 and random.random() < 0.5:
        dr.polygon(blob(b[0], b[1], max(b[3], b[4]) * 0.45, 8, 0.5), fill=(52, 48, 44))
col = col.filter(ImageFilter.GaussianBlur(0.7))
# large-scale noise for variety
nz = ndimage.zoom(np.random.rand(64, 64), T / 64, order=3)[:T, :T]
nz2 = ndimage.zoom(np.random.rand(256, 256), T / 256, order=3)[:T, :T]
arr = np.asarray(col).astype(float) * (0.86 + 0.22 * nz[..., None] + 0.08 * (nz2[..., None] - 0.5))
col = Image.fromarray(np.clip(arr, 0, 255).astype('uint8'))
mask = mask.filter(ImageFilter.GaussianBlur(1.0))

def data_uri(img, fmt, q=88):
    b = io.BytesIO()
    if fmt == 'jpeg': img.save(b, 'JPEG', quality=q)
    else: img.save(b, 'PNG', optimize=True)
    return f'data:image/{fmt};base64,' + base64.b64encode(b.getvalue()).decode()

# ---------------------------------------------------------------- cover points per node
cover = {}
hp = np.array([(h[0], h[1]) for h in hedges]); htree = cKDTree(hp)
for n in NODES:
    x, z = n['pos']; pts = []
    for b in buildings:
        if math.hypot(b[0] - x, b[1] - z) < 170: pts.append([round(b[0], 1), round(b[1], 1), 2])
    idxs = htree.query_ball_point((x, z), 190)
    random.shuffle(idxs)
    for j in idxs[:60]: pts.append([round(hp[j][0], 1), round(hp[j][1], 1), 1])
    cover[n['id']] = pts

# ---------------------------------------------------------------- write
hq = np.clip(np.round((H + 10) * 20), 0, 65535).astype('<u2')   # 5 cm steps, +10 m offset
bridges = []
for rd in roads:
    for (x, z) in rd['pts']:
        if rivd(x, z) < RIVER_W / 2:
            if all(math.hypot(x - b[0], z - b[1]) > 40 for b in bridges):
                i = min(range(len(river)), key=lambda k: math.hypot(river[k][0] - x, river[k][1] - z))
                j = min(i + 1, len(river) - 1); ang = math.atan2(river[j][1] - river[i][1], river[j][0] - river[i][0])
                bridges.append([round(x, 1), round(z, 1), round(ang + math.pi / 2, 3), round(float(lv[i]), 2)])
data = dict(
    G=G, SX=round(SX, 2), SY=round(SY, 2),
    heights=base64.b64encode(hq.tobytes()).decode(),
    river=[[round(x, 1), round(z, 1), round(float(l), 2)] for (x, z), l in zip(river, lv)], riverW=RIVER_W,
    roads=[dict(kind=r['kind'], pts=[[round(x, 1), round(z, 1)] for x, z in r['pts']]) for r in roads],
    nodes=NODES, edges=edges, cover=cover, bridges=bridges,
    buildings=buildings, craters=[v for c in craters for v in c], wrecks=wrecks,
    hedges=[v for h in hedges for v in (round(h[0], 1), round(h[1], 1), round(h[2], 2))],
    trees=[v for t in trees for v in (round(t[0], 1), round(t[1], 1), round(t[2], 2), t[3])],
    source='Höhen: AWS Terrain Tiles (Terrarium, EU-DEM/SRTM). Straßen, Felder und Orte: nachgebildet nach der Lage 1944, nicht aus OpenStreetMap.',
)
with open(OUT + 'map-data.js', 'w') as f:
    f.write('// PROTOTYPE - NOT FOR PRODUCTION\n// Generated by data/tools/build_map.py\n// Date: 2026-11-25\nwindow.MAPDATA = ' + json.dumps(data, separators=(',', ':')) + ';\n')
tex = dict(color=data_uri(col, 'jpeg', 90), mask=data_uri(mask, 'png'))
TEXDIR = ROOT + 'data/raw/tex/'
for name, key, d in [('sparse_grass', 'grass', TEXDIR), ('brown_mud_leaves_01', 'dirt', TEXDIR), ('gravel_road', 'gravel', TEXDIR), ('rubble', 'rubble', ROOT + 'data/raw/tex3/'), ('broken_wall', 'ruinwall', ROOT + 'data/raw/tex3/')]:
    tex[key + '_d'] = data_uri(Image.open(d + name + '_Diffuse.jpg').resize((512, 512), Image.LANCZOS), 'jpeg', 85)
    tex[key + '_n'] = data_uri(Image.open(d + name + '_nor_gl.jpg').resize((512, 512), Image.LANCZOS), 'jpeg', 90)
with open(OUT + 'textures.js', 'w') as f:
    f.write('// PROTOTYPE - NOT FOR PRODUCTION\n// Ground textures: Poly Haven (CC0), downscaled; colour map generated\n// Date: 2026-11-25\nwindow.TEX = ' + json.dumps(tex) + ';\n')
col.resize((1024, 1024)).save(ROOT + 'data/raw/color_preview.png')
print('ok', file=sys.stderr)
