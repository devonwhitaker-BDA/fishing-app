#!/usr/bin/env python3
"""Add more depth data to data/depth/ after build_depth.py has run (see .github/workflows/build-depth.yml).

  qc <GBLQ.gpkg>   Quebec (GBLQ, CC-BY 4.0):
                     - lake outlines (layer index_s) and deepest points (fosses_p) added to every Quebec lake file
                     - depth lines computed from survey soundings (pts_de_leve_p) for lakes that have soundings
                       but no drawn depth lines, or only very coarse ones
                     - lakes whose only chart is a scanned PDF get a lake file with the outline, deepest point
                       and the PDF link; their chart image is made by the `images` step
                     writes data/depth/index-extra.json and data/depth/need-images.txt (id url per line)
  on               Ontario (LIO Bathymetry Point, layer 27): depth lines computed from soundings for lakes that
                   have soundings but no depth lines
  merge            merge index-extra*.json into index.json

Lake file keys added: "f": [[lon, lat, depth_m], ...] deepest points, "k": "pts" when the lines were computed
from soundings, "pdf": URL of the scanned chart, "img": path of its image in the app (data/depth/charts/<id>.jpg).
Index rows get a 9th column: "img" for lakes that only have a chart image (no depth lines).
"""
import csv, json, math, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(__file__))
import build_depth as bd  # noqa: E402

OUT, LAKES = bd.OUT, bd.LAKES
csv.field_size_limit(1 << 30)
NUM = re.compile(r'-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?')


# ---------------- contouring ----------------
def interval_for(maxd):
    if maxd <= 6: return 1.0
    if maxd <= 15: return 1.5
    if maxd <= 30: return 3.0
    if maxd <= 60: return 5.0
    return 10.0


def compute_contours(outline, pts):
    """outline: GeoJSON (Multi)Polygon in lon/lat. pts: [(lon, lat, depth_m>0)].
    Returns [(depth, [[lon, lat], ...]), ...] or [] when there isn't enough to go on."""
    import numpy as np
    from scipy.interpolate import griddata
    from matplotlib.path import Path
    import contourpy

    rings = bd.lines_of(outline)
    if not rings or len(pts) < 15:
        return []
    allx = [p[0] for r in rings for p in r]
    ally = [p[1] for r in rings for p in r]
    lon0, lat0 = (min(allx) + max(allx)) / 2, (min(ally) + max(ally)) / 2
    kx, ky = 111320 * math.cos(math.radians(lat0)), 110540.0
    to_xy = lambda lon, lat: ((lon - lon0) * kx, (lat - lat0) * ky)

    xy_rings = [np.array([to_xy(*p[:2]) for p in r]) for r in rings]
    w, s = min(r[:, 0].min() for r in xy_rings), min(r[:, 1].min() for r in xy_rings)
    e, n = max(r[:, 0].max() for r in xy_rings), max(r[:, 1].max() for r in xy_rings)
    span = max(e - w, n - s)
    if span < 50:
        return []
    res = max(5.0, span / 350)

    # shore = depth 0, densified to about one point per grid cell
    shore = []
    for r in xy_rings:
        for a, b in zip(r[:-1], r[1:]):
            k = max(1, int(math.hypot(*(b - a)) / res))
            for t in range(k):
                shore.append(a + (b - a) * t / k)
    shore = np.array(shore)

    P = np.array([to_xy(p[0], p[1]) for p in pts])
    D = np.array([abs(p[2]) for p in pts])
    inside = np.zeros(len(P), bool)
    for r in xy_rings:
        inside ^= Path(r).contains_points(P)
    P, D = P[inside], D[inside]
    if len(P) < 15 or D.max() < 1.5:
        return []

    gx = np.arange(w, e + res, res)
    gy = np.arange(s, n + res, res)
    X, Y = np.meshgrid(gx, gy)
    src = np.vstack([P, shore])
    val = np.concatenate([D, np.zeros(len(shore))])
    Z = griddata(src, val, (X, Y), method='linear')
    flat = np.column_stack([X.ravel(), Y.ravel()])
    mask = np.zeros(len(flat), bool)
    for r in xy_rings:
        mask ^= Path(r).contains_points(flat)
    Z[~mask.reshape(Z.shape)] = np.nan
    if np.all(np.isnan(Z)):
        return []
    Z = np.where(np.isnan(Z), -1.0, Z)  # outside / unknown: above water, closes the lines at the shore

    step = interval_for(float(D.max()))
    levels = np.arange(step, float(D.max()), step)
    gen = contourpy.contour_generator(gx, gy, Z, line_type=contourpy.LineType.Separate)
    out = []
    min_len = res * 6
    for lev in levels:
        for ln in gen.lines(float(lev)):
            if len(ln) < 3:
                continue
            if np.sum(np.hypot(*np.diff(ln, axis=0).T)) < min_len:
                continue
            out.append((round(float(lev), 1), [[x / kx + lon0, y / ky + lat0] for x, y in ln]))
    return out


# ---------------- writing ----------------
def write_lake(lid, name, prov, year, outline, contours, extra):
    """Like build_depth.write_lake, but also writes lakes with no depth lines when extra has a chart image or PDF."""
    tol = bd.TOL
    while True:
        cs = []
        for d, ln in contours:
            s = bd.dp(ln, tol)
            if len(s) >= 2:
                cs.append([round(d, 1), [bd.r5(p) for p in s]])
        o = bd.simplify_geom(outline, max(bd.OUTLINE_TOL, tol)) if outline else None
        body = {'n': name, 'p': prov, 'y': year, 'o': o, 'c': cs, **extra}
        txt = json.dumps(body, separators=(',', ':'), ensure_ascii=False)
        if len(txt) <= bd.MAX_FILE or tol > 0.002:
            break
        tol *= 2
    if not cs and not o:
        return None
    if not cs and not (extra.get('pdf') or extra.get('f')):
        return None
    with open(os.path.join(LAKES, f'{lid}.json'), 'w') as f:
        f.write(txt)
    box = bd.bbox_of([c[1] for c in cs] + (bd.lines_of(o) if o else []))
    return [lid, name, prov, *[round(v, 4) for v in box], year] + ([] if cs else ['img'])


def wkt_points(wkt):
    """'MULTIPOINT ((x y),(x y))', 'MULTIPOINT Z (x y z, ...)', 'POINT (x y)' -> [(x, y, z|None)]"""
    if not wkt:
        return []
    nums = [float(v) for v in NUM.findall(wkt.split('(', 1)[1] if '(' in wkt else '')]
    dim = 3 if re.search(r'\b(Z|ZM)\b', wkt.split('(')[0]) else 4 if ' M ' in wkt.split('(')[0] else 2
    if dim == 4:
        dim = 3
    return [tuple(nums[i:i + dim]) + ((None,) if dim == 2 else ()) for i in range(0, len(nums) - dim + 1, dim)]


def fields_of(gpkg, layer):
    txt = subprocess.run(['ogrinfo', '-so', '-nomd', gpkg, layer], capture_output=True, text=True).stdout
    return [m.group(1) for m in re.finditer(r'^(\w+): (?:String|Real|Integer|Integer64|Date|DateTime)', txt, re.M)]


def export_csv(gpkg, layer, cols, path, order=None):
    """Attributes only (the point layers carry LATITUDE / LONGITUDE in decimal degrees)."""
    sql = f'SELECT {", ".join(cols)} FROM {layer}' + (f' ORDER BY {order}' if order else '')
    r = subprocess.run(['ogr2ogr', '-skipfailures', '-f', 'CSV', '-dialect', 'SQLite', '-sql', sql, path, gpkg],
                       capture_output=True, text=True)
    print(f'export {layer}: exit {r.returncode} {r.stderr[-300:]}', flush=True)
    with open(path) as f:
        print(f'{layer} csv head:', [next(f, '') for _ in range(3)], flush=True)


def latlon(row):
    try:
        lat, lon = float(row['LATITUDE']), float(row['LONGITUDE'])
    except (KeyError, TypeError, ValueError):
        return None
    if abs(lat) > 90 and abs(lon) <= 90:
        lat, lon = lon, lat
    if not (40 <= lat <= 63):
        return None
    return -abs(lon), lat


def pick(cols, *keys):
    for k in keys:
        for c in cols:
            if k in c.upper():
                return c
    return None


# ---------------- Quebec ----------------
def contour_job(args):
    lid, outline, pts = args
    try:
        return lid, compute_contours(outline, pts)
    except Exception as e:  # one bad lake must not stop the build
        print(f'contour failed {lid}: {e}', flush=True)
        return lid, []


def qc(gpkg):
    os.makedirs(LAKES, exist_ok=True)
    tmp = '/tmp/gblq-extra'
    os.makedirs(tmp, exist_ok=True)

    # 1. index_s: outlines, names, PDF links, what each lake has
    ix = os.path.join(tmp, 'index.geojsons')
    if not os.path.exists(ix):
        subprocess.run(['ogr2ogr', '-skipfailures', '-f', 'GeoJSONSeq', '-t_srs', 'EPSG:4326', '-lco', 'COORDINATE_PRECISION=6', ix, gpkg, 'index_s'])
    lakes = {}
    with open(ix) as f:
        for line in f:
            line = line.strip().lstrip('\x1e')
            if not line:
                continue
            ft = json.loads(line)
            p = ft.get('properties') or {}
            lce = p.get('NO_LCE_L')
            if not lce:
                continue
            url_pdf = next((v for v in p.values() if isinstance(v, str) and v.lower().endswith('.pdf')), None)
            lakes[lce] = {'name': bd.flip_name(str(p.get('HYDRONYME') or '')), 'geom': ft.get('geometry'),
                          'pdf': url_pdf, 'props': p}
    print(f'quebec index lakes: {len(lakes)}; sample props: {next(iter(lakes.values()))["props"] if lakes else None}', flush=True)

    # PDF links come from the download index when the gpkg's index layer doesn't carry them
    pdfs_path = os.path.join(OUT, 'pdfs.json')
    if os.path.exists(pdfs_path):
        for r in json.load(open(pdfs_path)):
            lce = r[0][3:]
            if lce in lakes and not lakes[lce]['pdf']:
                lakes[lce]['pdf'] = r[6]

    # 2. deepest points
    fos_cols = fields_of(gpkg, 'fosses_p')
    print('fosses fields:', fos_cols, flush=True)
    fcsv = os.path.join(tmp, 'fosses.csv')
    fdepth = pick(fos_cols, 'PROF')
    export_csv(gpkg, 'fosses_p', ['NO_LCE_L', fdepth or 'PROFONDEUR_M', 'LATITUDE', 'LONGITUDE'], fcsv)
    fosses = {}
    with open(fcsv) as f:
        for row in csv.DictReader(f):
            ll = latlon(row)
            try:
                d = abs(float(row.get(fdepth or 'PROFONDEUR_M')))
            except (TypeError, ValueError):
                continue
            if ll and d > 0:
                fosses.setdefault(row['NO_LCE_L'], []).append([round(ll[0], 5), round(ll[1], 5), round(d, 1)])
    print(f'deepest points for {len(fosses)} lakes', flush=True)

    # 3. existing lake files: add outline + deepest points; find which lakes need computed lines
    have = {}
    for lce in lakes:
        path = os.path.join(LAKES, f'qc-{lce}.json')
        if os.path.exists(path):
            have[lce] = json.load(open(path))
    print(f'quebec lakes with drawn depth lines: {len(have)}', flush=True)

    # 4. soundings, grouped by lake
    pts_cols = fields_of(gpkg, 'pts_de_leve_p')
    print('soundings fields:', pts_cols, flush=True)
    pdepth = pick(pts_cols, 'PROF')
    pcsv = os.path.join(tmp, 'pts.csv')
    if not os.path.exists(pcsv):
        export_csv(gpkg, 'pts_de_leve_p', ['NO_LCE_L', pdepth or 'PROFONDEUR_M', 'LATITUDE', 'LONGITUDE'], pcsv, order='NO_LCE_L')

    def coarse(f):
        return len({c[0] for c in f['c']}) < 4

    def jobs():
        cur, pts = None, []
        with open(pcsv) as f:
            for row in csv.DictReader(f):
                lce = row['NO_LCE_L']
                if lce != cur:
                    if cur and pts:
                        yield cur, pts
                    cur, pts = lce, []
                if lce not in lakes or not lakes[lce]['geom'] or (lce in have and not coarse(have[lce])):
                    continue
                ll = latlon(row)
                try:
                    d = abs(float(row.get(pdepth or 'PROFONDEUR_M')))
                except (TypeError, ValueError):
                    continue
                if ll:
                    pts.append((ll[0], ll[1], d))
            if cur and pts:
                yield cur, pts

    computed, tried, batch = {}, 0, []
    with ProcessPoolExecutor(os.cpu_count() or 2) as ex:
        def run(b):
            nonlocal tried
            for lid, cs in ex.map(contour_job, b):
                tried += 1
                if cs:
                    computed[lid] = cs
            print(f'computed lines: {tried} lakes tried, {len(computed)} with lines', flush=True)
        for lce, pts in jobs():
            batch.append((lce, lakes[lce]['geom'], pts))
            if len(batch) >= 64:
                run(batch); batch = []
        if batch:
            run(batch)
    print(f'computed depth lines for {len(computed)} lakes', flush=True)

    # 5. write
    rows, need_img = [], []
    for lce, L in lakes.items():
        lid = f'qc-{lce}'
        old = have.get(lce)
        extra = {}
        if fosses.get(lce):
            extra['f'] = sorted(fosses[lce], key=lambda q: -q[2])[:3]
        if L['pdf']:
            extra['pdf'] = L['pdf']
        if lce in computed:
            contours, extra['k'] = computed[lce], 'pts'
            year = old.get('y') if old else None
            name = (old or {}).get('n') or L['name']
        elif old:
            # keep the drawn lines as they are (already simplified); just add outline + extras
            o = bd.simplify_geom(L['geom'], bd.OUTLINE_TOL) if L['geom'] else old.get('o')
            body = {**old, 'o': o, **extra}
            with open(os.path.join(LAKES, f'{lid}.json'), 'w') as f:
                json.dump(body, f, separators=(',', ':'), ensure_ascii=False)
            box = bd.bbox_of([c[1] for c in old['c']] + (bd.lines_of(o) if o else []))
            rows.append([lid, old['n'], 'QC', *[round(v, 4) for v in box], old.get('y')] + ([] if old['c'] else ['img']))
            continue
        else:
            contours, year, name = [], None, L['name']
            if not L['pdf']:
                continue
        if not contours and L['pdf']:
            extra['img'] = f'data/depth/charts/{lid}.jpg'
            if not os.path.exists(os.path.join(OUT, 'charts', f'{lid}.jpg')):
                need_img.append(f'{lid} {L["pdf"]}')
        row = write_lake(lid, name, 'QC', year, L['geom'], contours, extra)
        if row:
            rows.append(row)
    with open(os.path.join(OUT, 'index-extra-qc.json'), 'w') as f:
        json.dump(rows, f, separators=(',', ':'), ensure_ascii=False)
    with open(os.path.join(OUT, 'need-images.txt'), 'w') as f:
        f.write('\n'.join(need_img) + '\n')
    print(f'quebec extra done: {len(rows)} lakes in index, {len(computed)} computed, {len(need_img)} need chart images', flush=True)


# ---------------- Ontario ----------------
def on():
    os.makedirs(LAKES, exist_ok=True)
    lakes, off = [], 0
    while True:
        j = bd.post(f'{bd.LIO}/31/query', {
            'where': "BATHYMETRY_POINT_IND='Yes' AND (BATHYMETRY_LINE_IND IS NULL OR BATHYMETRY_LINE_IND<>'Yes')",
            'outFields': 'OBJECTID,PROJECT_NAME,SURVEY_YEAR', 'returnGeometry': 'true', 'outSR': '4326',
            'geometryPrecision': '6', 'orderByFields': 'OBJECTID', 'resultOffset': str(off), 'resultRecordCount': '500', 'f': 'geojson'})
        feats = j.get('features', [])
        lakes += feats
        if len(feats) < 500:
            break
        off += 500
    print(f'ontario lakes with soundings but no lines: {len(lakes)}', flush=True)
    first = [True]

    def one(f):
        p, g = f['properties'], f.get('geometry')
        if not g:
            return None
        w, s, e, n = bd.bbox_of(bd.lines_of(g))
        pts, off = [], 0
        while True:
            j = bd.post(f'{bd.LIO}/27/query', {
                'geometry': json.dumps({'xmin': w, 'ymin': s, 'xmax': e, 'ymax': n, 'spatialReference': {'wkid': 4326}}),
                'geometryType': 'esriGeometryEnvelope', 'inSR': '4326', 'spatialRel': 'esriSpatialRelIntersects',
                'outFields': '*', 'returnGeometry': 'true', 'outSR': '4326', 'geometryPrecision': '6',
                'orderByFields': 'OBJECTID', 'resultOffset': str(off), 'resultRecordCount': '2000', 'f': 'geojson'})
            feats = j.get('features', [])
            for c in feats:
                pr = c.get('properties') or {}
                if first[0]:
                    print('ontario point fields:', pr, flush=True)
                    first[0] = False
                d = next((pr[k] for k in pr if 'DEPTH' in k.upper() and isinstance(pr[k], (int, float))), None)
                geo = c.get('geometry') or {}
                if d is None or geo.get('type') != 'Point':
                    continue
                pts.append((geo['coordinates'][0], geo['coordinates'][1], abs(d)))
            if len(feats) < 2000:
                break
            off += 2000
        try:
            cs = compute_contours(g, pts)
        except Exception as ex:
            print(f'contour failed on-{p["OBJECTID"]}: {ex}', flush=True)
            return None
        if not cs:
            return None
        return write_lake(f"on-{p['OBJECTID']}", (p.get('PROJECT_NAME') or '').strip(), 'ON', p.get('SURVEY_YEAR'), g, cs, {'k': 'pts'})

    rows, done = [], 0
    with ThreadPoolExecutor(6) as ex:
        for row in ex.map(one, lakes):
            done += 1
            if row:
                rows.append(row)
            if done % 100 == 0:
                print(f'ontario soundings: {done}/{len(lakes)} ({len(rows)} with lines)', flush=True)
    with open(os.path.join(OUT, 'index-extra-on.json'), 'w') as f:
        json.dump(rows, f, separators=(',', ':'), ensure_ascii=False)
    print(f'ontario extra done: {len(rows)} lakes', flush=True)


def merge():
    path = os.path.join(OUT, 'index.json')
    rows = {r[0]: r for r in json.load(open(path))}
    for name in ('index-extra-qc.json', 'index-extra-on.json'):
        p = os.path.join(OUT, name)
        if os.path.exists(p):
            for r in json.load(open(p)):
                rows[r[0]] = r
    with open(path, 'w') as f:
        json.dump(sorted(rows.values(), key=lambda r: r[0]), f, separators=(',', ':'), ensure_ascii=False)
    print(f'index: {len(rows)} lakes ({sum(1 for r in rows.values() if len(r) > 8 and r[8] == "img")} chart-image only)', flush=True)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'qc':
        qc(sys.argv[2])
    elif cmd == 'on':
        on()
    elif cmd == 'merge':
        merge()
    else:
        sys.exit(__doc__)
