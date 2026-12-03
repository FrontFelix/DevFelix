#!/usr/bin/env python3
"""Fristående generator för laddarkragens passformstest (bara numpy).

Bygger samma krage som FreeCAD-makrot (echo_dot_holder.FCMacro) gör,
men utan FreeCAD, så att STL:er kan tas fram var som helst.

Kragen: en rundad rektangel (eller cirkel, om corner_r = halva bredden)
som träs över laddaren. Utsidan har 1/2/3 små ID-spår som visar vilken
tolerans biten har (fler spår = mer spel).

Exempel:
    python3 gen_fit_test_stl.py --width 42 --height 42 --corner 6 \
        --tol 0.2 0.3 0.4 --out stl/
"""
import argparse
import math
import os
import struct

import numpy as np


def rounded_rect_outline(a, b, r, d, n_arc=24, seg_len=0.3):
    """Punkter längs en rundad rektangel, offsettad med d.

    a, b = halva innerbredden/-höjden, r = innerhörnradie. Punkterna för
    olika d motsvarar varandra längs samma normal (offsetkurvor), så två
    konturer kan sys ihop direkt till en ring.
    Returnerar (punkter Nx2, normaler Nx2)."""
    cx, cy = a - r, b - r
    pts, nrm = [], []

    def line(p0, p1, n):
        L = math.dist(p0, p1)
        k = max(1, int(math.ceil(L / seg_len)))
        for i in range(k):
            t = i / k
            pts.append((p0[0] + (p1[0] - p0[0]) * t + n[0] * d,
                        p0[1] + (p1[1] - p0[1]) * t + n[1] * d))
            nrm.append(n)

    def arc(c, a0):
        for i in range(n_arc):
            ang = a0 + (math.pi / 2) * i / n_arc
            n = (math.cos(ang), math.sin(ang))
            pts.append((c[0] + (r + d) * n[0], c[1] + (r + d) * n[1]))
            nrm.append(n)

    # moturs, start på höger sida nedtill
    if cy > 1e-9:
        line((a, -cy), (a, cy), (1, 0))
    arc((cx, cy), 0)
    if cx > 1e-9:
        line((cx, b), (-cx, b), (0, 1))
    arc((-cx, cy), math.pi / 2)
    if cy > 1e-9:
        line((-a, cy), (-a, -cy), (-1, 0))
    arc((-cx, -cy), math.pi)
    if cx > 1e-9:
        line((-cx, -b), (cx, -b), (0, -1))
    arc((cx, -cy), 3 * math.pi / 2)
    return np.array(pts, float), np.array(nrm, float)


def collar_mesh(inner_w, inner_h, inner_r, wall, depth, notches=0,
                notch_w=1.5, notch_d=0.8):
    a, b = inner_w / 2, inner_h / 2
    pin, nrm = rounded_rect_outline(a, b, inner_r, 0.0)
    pout = pin + nrm * wall

    # ID-spår: tryck in ytterkonturen på ovansidan (y = +b), centrerat
    if notches:
        pitch = notch_w * 2.2
        xs = [(i - (notches - 1) / 2) * pitch for i in range(notches)]
        top = nrm[:, 1] > 0.99
        for x0 in xs:
            hit = top & (np.abs(pout[:, 0] - x0) <= notch_w / 2)
            pout[hit] -= nrm[hit] * notch_d
        # säkerställ att spåren fångar minst en punkt: förtäta vid behov
    n = len(pin)
    V = []
    for z in (0.0, depth):
        for p in pin:
            V.append((p[0], p[1], z))
        for p in pout:
            V.append((p[0], p[1], z))
    V = np.array(V)
    i0, o0, i1, o1 = 0, n, 2 * n, 3 * n
    F = []
    for k in range(n):
        j = (k + 1) % n
        # yttervägg (normal utåt)
        F += [(o0 + k, o0 + j, o1 + j), (o0 + k, o1 + j, o1 + k)]
        # innervägg (normal inåt mot hålet)
        F += [(i0 + k, i1 + j, i0 + j), (i0 + k, i1 + k, i1 + j)]
        # ovansida z = depth (normal +z)
        F += [(i1 + k, o1 + k, o1 + j), (i1 + k, o1 + j, i1 + j)]
        # undersida z = 0 (normal -z)
        F += [(i0 + k, o0 + j, o0 + k), (i0 + k, i0 + j, o0 + j)]
    return V, np.array(F)


def check_watertight(F):
    from collections import Counter
    edges = Counter()
    for t in F:
        for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            edges[e] += 1
    bad = [e for e, c in edges.items() if c != 1 or edges.get((e[1], e[0]), 0) != 1]
    return len(bad) == 0


def signed_volume(V, F):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6)


def write_stl(path, V, F, name="part"):
    with open(path, "wb") as fh:
        fh.write(name.encode()[:80].ljust(80, b"\0"))
        fh.write(struct.pack("<I", len(F)))
        for t in F:
            a, b, c = V[t[0]], V[t[1]], V[t[2]]
            nv = np.cross(b - a, c - a)
            ln = np.linalg.norm(nv)
            nv = nv / ln if ln else nv
            fh.write(struct.pack("<12fH", *nv, *a, *b, *c, 0))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=float, default=42.0, help="charger_width")
    ap.add_argument("--height", type=float, default=42.0, help="charger_height")
    ap.add_argument("--corner", type=float, default=6.0, help="charger_corner_r")
    ap.add_argument("--wall", type=float, default=2.0)
    ap.add_argument("--depth", type=float, default=12.0, help="collar_depth")
    ap.add_argument("--tol", type=float, nargs="+", default=[0.2, 0.3, 0.4])
    ap.add_argument("--out", default="stl")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for i, tol in enumerate(sorted(args.tol)):
        V, F = collar_mesh(args.width + 2 * tol, args.height + 2 * tol,
                           args.corner + tol, args.wall, args.depth,
                           notches=i + 1 if len(args.tol) > 1 else 0)
        ok = check_watertight(F)
        vol = signed_volume(V, F)
        fn = os.path.join(args.out, f"charger_fit_test_tol{tol:.2f}.stl")
        write_stl(fn, V, F, f"charger_fit_test tol={tol}")
        print(f"{fn}: {len(F)} tri, tät={ok}, volym={vol/1000:.2f} cm3, "
              f"PETG ~{vol/1000*1.27:.1f} g (100% fyllnad)")


if __name__ == "__main__":
    main()
