"""Fit log-craft's film model to black-box measurements: a 3D LUT baked by *running* a film simulator
(spektrafilm, GPL-3; its source is never read, only its output is measured).

Our model (written for log-craft, MIT):
    t   = clamp(M @ rgb)                 M: 3x3 camera-side crosstalk
    c_i = curve_i(t_i)                    33 monotone points per channel on 0-1
    out = Y + sat(Y) * (c - Y)            sat: 9 points over luma Y of c (film's saturation roll-off)
The fit weights natural colours (low to mid saturation) over the cube's extreme corners, which real
footage rarely reaches. Writes fx/film/data/<stock>.json.
Usage: tools/python/Scripts/python fx/film/fit.py <lut.cube> <stockName>
"""
import json
import sys

import numpy as np

K, S = 33, 9
knots, sknots = np.linspace(0, 1, K), np.linspace(0, 1, S)
LUMA = np.array([0.2126, 0.7152, 0.0722])


def read_cube(p):
    n, rows = 0, []
    for ln in open(p, encoding="utf-8"):
        s = ln.strip()
        if s.startswith("LUT_3D_SIZE"):
            n = int(s.split()[1])
        elif s and (s[0].isdigit() or s[0] in "-."):
            rows.append([float(v) for v in s.split()[:3]])
    out = np.array(rows).reshape(n, n, n, 3)  # .cube: red changes fastest -> index [b][g][r]
    g = np.linspace(0, 1, n)
    b_, g_, r_ = np.meshgrid(g, g, g, indexing="ij")
    return np.stack([r_, g_, b_], -1).reshape(-1, 3), out.reshape(-1, 3)


def wmean(v, w):
    return (v * w).sum() / max(w.sum(), 1e-9)


def fit_curve(x, y, w):
    idx = np.clip(np.round(np.clip(x, 0, 1) * (K - 1)).astype(int), 0, K - 1)
    c = np.full(K, np.nan)
    for k in range(K):
        m = idx == k
        if m.any():
            c[k] = wmean(y[m], w[m])
    ok = ~np.isnan(c)
    return np.maximum.accumulate(np.interp(knots, knots[ok], c[ok]))


def curved(rgb, M, curves):
    t = np.clip(rgb @ M.T, 0, 1)
    return np.stack([np.interp(t[:, i], knots, curves[i]) for i in range(3)], -1)


def saturate(c, sat):
    Y = c @ LUMA
    return Y[:, None] + np.interp(Y, sknots, sat)[:, None] * (c - Y[:, None])


def fit_sat(c, out, w):
    Y = c @ LUMA
    d, o = c - Y[:, None], out - Y[:, None]
    idx = np.clip(np.round(Y * (S - 1)).astype(int), 0, S - 1)
    sat = np.ones(S)
    for k in range(S):
        m = idx == k
        num = ((d[m] * o[m]).sum(1) * w[m]).sum()
        den = ((d[m] * d[m]).sum(1) * w[m]).sum()
        if den > 1e-9:
            sat[k] = num / den
    return np.clip(sat, 0.2, 2.5)


def main():
    rgb, out = read_cube(sys.argv[1])
    chroma = rgb.max(1) - rgb.min(1)
    w = np.exp(-4.0 * chroma)  # natural colours count, saturated corners barely
    M, sat = np.eye(3), np.ones(S)
    best = None
    for _ in range(12):
        # curves fit against the output with this saturation undone (approximately, through luma)
        c0 = curved(rgb, M, [knots] * 3)
        t = np.clip(rgb @ M.T, 0, 1)
        Yo = out @ LUMA
        unsat = Yo[:, None] + (out - Yo[:, None]) / np.interp(Yo, sknots, sat)[:, None]
        curves = [fit_curve(t[:, i], unsat[:, i], w) for i in range(3)]
        pre = np.stack([np.interp(unsat[:, i], curves[i] + np.arange(K) * 1e-7, knots) for i in range(3)], -1)
        W = np.sqrt(w)[:, None]
        M = np.linalg.lstsq(rgb * W, pre * W, rcond=None)[0].T
        c = curved(rgb, M, curves)
        sat = fit_sat(c, out, w)
        e = wmean(np.abs(saturate(c, sat) - out).mean(1), w)
        if best is None or e < best[0]:
            best = (e, M.copy(), [x.copy() for x in curves], sat.copy())
        del c0
    _, M, curves, sat = best
    err = np.abs(saturate(curved(rgb, M, curves), sat) - out).mean(1) * 255
    natural = chroma < 0.35
    res = {
        "stock": sys.argv[2],
        "matrix": np.round(M, 5).tolist(),
        "curves": [np.round(c, 5).tolist() for c in curves],
        "saturation": np.round(sat, 4).tolist(),
        "fitErrorNatural255": round(float(err[natural].mean()), 2),
        "fitErrorAll255": round(float(err.mean()), 2),
        "provenance": "log-craft fit to black-box measurements of spektrafilm's LUT output (source never read)",
    }
    json.dump(res, open(f"fx/film/data/{sys.argv[2]}.json", "w"), indent=1)
    print(sys.argv[2], "natural colours", res["fitErrorNatural255"], "/255 | all", res["fitErrorAll255"])


main()
