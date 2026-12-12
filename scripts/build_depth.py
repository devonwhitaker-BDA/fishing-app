#!/usr/bin/env python3
"""Build bundled lake depth charts for the app (run by .github/workflows/build-depth.yml).

Sources (both open data):
  Ontario: Land Information Ontario, Bathymetry Index (layer 31) + Bathymetry Line (layer 30).
           Open Government Licence - Ontario.
  Quebec:  Géobase des bathymétries de lac du Québec (GBLQ), MELCCFP. CC-BY 4.0.

Output (data/depth/):
  index.json       [[id, name, prov, west, south, east, north, year], ...]
  lakes/<id>.json  {"n": name, "p": prov, "y": year, "o": GeoJSON outline or null,
                    "c": [[depth_m, [[lon, lat], ...]], ...]}

  pdfs.json        [[id, name, west, south, east, north, pdf_url, year], ...]  Quebec lakes whose chart
                   is a scanned PDF (GBLQ download index), shown as a link in the app.

Usage: build_depth.py ontario | quebec <isobaths.geojsonseq> | zones | index | pdfs <index.geojsonseq>
"""
import json, math, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'depth')
LAKES = os.path.join(OUT, 'lakes')
LIO = 'https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open01/MapServer'
TOL = 0.0001        # ~8-11 m simplification for contour lines
OUTLINE_TOL = 0.0002
MAX_FILE = 4_000_000  # bytes; very large lakes get simplified harder


def post(url, params, tries=6):
    data = urllib.parse.urlencode(params).encode()
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers={'User-Agent': 'fish-helper-build'}), timeout=180) as r:
                j = json.load(r)
            if 'error' in j:
                raise RuntimeError(j['error'])
            return j
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print(f'  retry {i + 1}: {e}', flush=True)
            time.sleep(3 * (i + 1))


def r5(pt):
    return [round(pt[0], 5), round(pt[1], 5)]


def dp(pts, tol):
    """Douglas-Peucker on [[x, y], ...] in degrees (longitude scaled by cos(lat))."""
    if len(pts) < 3:
        return pts
    k = math.cos(math.radians(pts[0][1]))
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a][0] * k, pts[a][1]
        bx, by = pts[b][0] * k, pts[b][1]
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            px, py = pts[i][0] * k, pts[i][1]
            if L == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > best:
                best, bi = d, i
        if bi > 0 and best > tol * tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, f in zip(pts, keep) if f]


def lines_of(geom):
    if not geom:
        return []
    if geom['type'] == 'LineString':
        return [geom['coordinates']]
    if geom['type'] == 'MultiLineString':
        return geom['coordinates']
    if geom['type'] == 'Polygon':
        return geom['coordinates']
    if geom['type'] == 'MultiPolygon':
        return [r for p in geom['coordinates'] for r in p]
    return []


def simplify_geom(g, tol):
    if not g:
        return None
    if g['type'] == 'Polygon':
        rings = [[r5(p) for p in dp(r, tol)] for r in g['coordinates']]
        rings = [r for r in rings if len(r) >= 4]
        return {'type': 'Polygon', 'coordinates': rings} if rings else None
    if g['type'] == 'MultiPolygon':
        polys = []
        for poly in g['coordinates']:
            rings = [[r5(p) for p in dp(r, tol)] for r in poly]
            rings = [r for r in rings if len(r) >= 4]
            if rings:
                polys.append(rings)
        return {'type': 'MultiPolygon', 'coordinates': polys} if polys else None
    return None


def bbox_of(lines):
    xs = [p[0] for ln in lines for p in ln]
    ys = [p[1] for ln in lines for p in ln]
    return [min(xs), min(ys), max(xs), max(ys)]


def write_lake(lid, name, prov, year, outline, contours):
    """contours: [(depth_m, [[x, y], ...]), ...] (unsimplified)"""
    tol = TOL
    while True:
        cs = []
        for d, ln in contours:
            s = dp(ln, tol)
            if len(s) >= 2:
                cs.append([round(d, 1), [r5(p) for p in s]])
        o = simplify_geom(outline, max(OUTLINE_TOL, tol)) if outline else None
        body = json.dumps({'n': name, 'p': prov, 'y': year, 'o': o, 'c': cs}, separators=(',', ':'))
        if len(body) <= MAX_FILE or tol > 0.002:
            break
        tol *= 2
    if not cs:
        return None
    with open(os.path.join(LAKES, f'{lid}.json'), 'w') as f:
        f.write(body)
    box = bbox_of([c[1] for c in cs] + (lines_of(o) if o else []))
    return [lid, name, prov, *[round(v, 4) for v in box], year]


# ---------------- Ontario ----------------
def ontario():
    os.makedirs(LAKES, exist_ok=True)
    lakes, off = [], 0
    while True:
        j = post(f'{LIO}/31/query', {
            'where': "BATHYMETRY_LINE_IND='Yes'", 'outFields': 'OBJECTID,PROJECT_NAME,SURVEY_YEAR',
            'returnGeometry': 'true', 'outSR': '4326', 'geometryPrecision': '5', 'maxAllowableOffset': str(OUTLINE_TOL / 2),
            'orderByFields': 'OBJECTID', 'resultOffset': str(off), 'resultRecordCount': '500', 'f': 'geojson'})
        feats = j.get('features', [])
        lakes += feats
        print(f'ontario index: {len(lakes)}', flush=True)
        if len(feats) < 500:
            break
        off += 500

    def one(f):
        p = f['properties']
        lid = f"on-{p['OBJECTID']}"
        if not f.get('geometry'):
            return None
        rings = lines_of(f['geometry'])
        w, s, e, n = bbox_of(rings)
        contours, off = [], 0
        while True:
            j = post(f'{LIO}/30/query', {
                'geometry': json.dumps({'xmin': w, 'ymin': s, 'xmax': e, 'ymax': n, 'spatialReference': {'wkid': 4326}}),
                'geometryType': 'esriGeometryEnvelope', 'inSR': '4326', 'spatialRel': 'esriSpatialRelIntersects',
                'where': 'DEPTH < 0', 'outFields': 'DEPTH', 'returnGeometry': 'true', 'outSR': '4326',
                'geometryPrecision': '6', 'maxAllowableOffset': str(TOL / 3),
                'orderByFields': 'OBJECTID', 'resultOffset': str(off), 'resultRecordCount': '2000', 'f': 'geojson'})
            feats = j.get('features', [])
            for c in feats:
                d = -(c['properties'].get('DEPTH') or 0)
                for ln in lines_of(c.get('geometry')):
                    if d > 0 and len(ln) >= 2 and inside(ln[len(ln) // 2], f['geometry']):
                        contours.append((d, ln))
            if len(feats) < 2000:
                break
            off += 2000
        return write_lake(lid, (p.get('PROJECT_NAME') or '').strip(), 'ON', p.get('SURVEY_YEAR'), f['geometry'], contours)

    rows, done = [], 0
    with ThreadPoolExecutor(6) as ex:
        for row in ex.map(one, lakes):
            done += 1
            if row:
                rows.append(row)
            if done % 100 == 0:
                print(f'ontario lakes: {done}/{len(lakes)} ({len(rows)} with depth lines)', flush=True)
    with open(os.path.join(OUT, 'index-on.json'), 'w') as f:
        json.dump(rows, f, separators=(',', ':'))
    print(f'ontario done: {len(rows)} lakes', flush=True)


def inside(pt, geom):
    """Point in (Multi)Polygon, even-odd over all rings."""
    x, y = pt[0], pt[1]
    c = False
    for ring in lines_of(geom):
        j = len(ring) - 1
        for i in range(len(ring)):
            xi, yi = ring[i][0], ring[i][1]
            xj, yj = ring[j][0], ring[j][1]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi:
                c = not c
            j = i
    return c


# ---------------- Quebec ----------------
def quebec(path):
    """path: GeoJSONSeq (one feature per line) of the GBLQ isobaths layer, already in EPSG:4326."""
    os.makedirs(LAKES, exist_ok=True)
    groups = {}
    depth_key = name_key = year_key = None
    with open(path) as f:
        for line in f:
            line = line.strip().lstrip('\x1e')
            if not line:
                continue
            ft = json.loads(line)
            p = ft.get('properties') or {}
            if depth_key is None:
                keys = list(p.keys())
                print('quebec fields:', keys, flush=True)
                depth_key = next((k for k in keys if 'PROF' in k.upper()), None)
                name_key = next((k for k in keys if k.upper() == 'HYDRONYME'), None)
                year_key = next((k for k in keys if k.upper() == 'ANNEE'), None)
            lce = p.get('NO_LCE_L') or p.get('no_lce_l')
            d = p.get(depth_key) if depth_key else None
            if not lce or d is None:
                continue
            try:
                d = abs(float(d))
            except ValueError:
                continue
            if d <= 0:
                continue
            g = groups.setdefault(lce, {'n': p.get(name_key) or '', 'y': p.get(year_key), 'c': []})
            for ln in lines_of(ft.get('geometry')):
                if len(ln) >= 2:
                    g['c'].append((d, ln))
    rows = []
    for i, (lce, g) in enumerate(groups.items()):
        name = flip_name(str(g['n']))
        year = g['y']
        try:
            year = int(str(year)[:4]) if year else None
        except ValueError:
            year = None
        row = write_lake(f'qc-{lce}', name, 'QC', year, None, g['c'])
        if row:
            rows.append(row)
        if i % 200 == 0:
            print(f'quebec lakes: {i}/{len(groups)}', flush=True)
    with open(os.path.join(OUT, 'index-qc.json'), 'w') as f:
        json.dump(rows, f, separators=(',', ':'))
    print(f'quebec done: {len(rows)} lakes', flush=True)


def pdfs(path):
    """path: GeoJSONSeq of the GBLQ download index (EPSG:4326). Field names are found by looking at values."""
    rows, shown = [], False
    with open(path) as f:
        for line in f:
            line = line.strip().lstrip('\x1e')
            if not line:
                continue
            ft = json.loads(line)
            p = ft.get('properties') or {}
            if not shown:
                print('index fields:', {k: (str(v)[:60] if v is not None else None) for k, v in p.items()}, flush=True)
                shown = True
            url = next((str(v) for v in p.values() if isinstance(v, str) and v.lower().startswith('http') and v.lower().endswith('.pdf')), None)
            if not url:
                continue
            lce = p.get('NO_LCE_L') or p.get('no_lce_l') or next((v for k, v in p.items() if 'LCE' in k.upper()), None)
            if not lce:
                lce = os.path.basename(url).split('_')[0]
            name = next((p[k] for k in p if k.upper() in ('HYDRONYME', 'NOM', 'TOPONYME', 'NOM_LAC')), '') or ''
            year = next((p[k] for k in p if 'ANNEE' in k.upper() or 'YEAR' in k.upper()), None)
            try:
                year = int(str(year)[:4]) if year else None
            except ValueError:
                year = None
            g = ft.get('geometry')
            pts = [pt for ln in lines_of(g) for pt in ln] if g else []
            if not pts and g and g.get('type') == 'Point':
                pts = [g['coordinates']]
            if not pts:
                continue
            xs, ys = [q[0] for q in pts], [q[1] for q in pts]
            rows.append([f'qc-{lce}', flip_name(str(name)), round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4), url, year])
    rows.sort(key=lambda r: r[0])
    with open(os.path.join(OUT, 'pdfs.json'), 'w') as f:
        json.dump(rows, f, separators=(',', ':'), ensure_ascii=False)
    print(f'pdf charts: {len(rows)}', flush=True)


def flip_name(n):
    """'Saint-Jean, Lac' -> 'Lac Saint-Jean'"""
    if ', ' in n:
        a, b = n.rsplit(', ', 1)
        if len(b.split()) <= 3:
            return f'{b} {a}'
    return n


def zones():
    """Ontario Fisheries Management Zone boundaries -> data/ontario/fmz-zones.json (GeoJSON, simplified)."""
    j = post('https://ws.lioservices.lrc.gov.on.ca/arcgis2/rest/services/LIO_OPEN_DATA/LIO_Open07/MapServer/14/query', {
        'where': '1=1', 'outFields': 'FISHERIES_MANAGEMENT_ZONE_ID', 'returnGeometry': 'true', 'outSR': '4326',
        'maxAllowableOffset': '0.002', 'geometryPrecision': '4', 'f': 'geojson'})
    feats = []
    for f in j.get('features', []):
        g = simplify_geom(f.get('geometry'), 0.002)
        if g:
            feats.append({'type': 'Feature', 'properties': {'zone': f['properties']['FISHERIES_MANAGEMENT_ZONE_ID']}, 'geometry': g})
    path = os.path.join(os.path.dirname(__file__), '..', 'data', 'ontario', 'fmz-zones.json')
    with open(path, 'w') as f:
        json.dump({'type': 'FeatureCollection', 'features': feats}, f, separators=(',', ':'))
    print(f'zones: {len(feats)} features, {os.path.getsize(path)} bytes', flush=True)


def index():
    rows = []
    for part in ('index-on.json', 'index-qc.json'):
        p = os.path.join(OUT, part)
        if os.path.exists(p):
            rows += json.load(open(p))
    with open(os.path.join(OUT, 'index.json'), 'w') as f:
        json.dump(rows, f, separators=(',', ':'))
    print(f'index: {len(rows)} lakes', flush=True)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'ontario':
        ontario()
    elif cmd == 'quebec':
        quebec(sys.argv[2])
    elif cmd == 'pdfs':
        pdfs(sys.argv[2])
    elif cmd == 'zones':
        zones()
    elif cmd == 'index':
        index()
    else:
        sys.exit(__doc__)
