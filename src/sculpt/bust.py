# A lit, turning bust from one cut-out photo and its depth map, rendered by Blender with a transparent background.
# Usage: blender -b -P bust.py -- <cutout.png> <depth.png> <outDir> <seconds> <fps> <turnDegrees> <relief> <eyeX> <eyeY> <longSide>
#
# The photo becomes a surface: a grid displaced by the depth (near is forward), textured with the photo, cut to the
# photo's alpha. It is lit like the red announcement busts (a hard warm key from the side, a strong red rim from
# behind, almost no fill) and turns slowly about its vertical axis. The camera is orthographic and frames the photo
# exactly, so a pixel in the first frame is the same pixel in the photo (the eyes found on the photo still hold).
import math
import os
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
cutout, depthFile, outDir = args[0], args[1], args[2]
seconds, fps, turn = float(args[3]), int(args[4]), float(args[5])
relief = float(args[6])
eyeX, eyeY = int(float(args[7])), int(float(args[8]))
longSide = int(args[9])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

photo = bpy.data.images.load(cutout)
w, h = photo.size
depthImg = bpy.data.images.load(depthFile)
depthImg.colorspace_settings.name = "Non-Color"
dw, dh = depthImg.size
depth = np.array(depthImg.pixels[:], dtype=np.float32).reshape(dh, dw, -1)[:, :, 0]
rgba = np.array(photo.pixels[:], dtype=np.float32).reshape(h, w, 4)
if (dw, dh) != (w, h):
    raise SystemExit(f"depth is {dw}x{dh} but the photo is {w}x{h}")


def shifted(a, op):
    out = a.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        out = op(out, np.roll(a, (dy, dx), (0, 1)))
    return out


# Keep only the part of the cut-out joined to the face (drops stray hands, mics, bits of other people),
# found by flooding out from the eyes at a quarter of the size.
q = 4
small = rgba[::q, ::q, 3] > 0.5
region = np.zeros_like(small)
sy, sx = min(small.shape[0] - 1, (h - 1 - eyeY) // q), min(small.shape[1] - 1, eyeX // q)
region[sy, sx] = True
for _ in range(small.shape[0] + small.shape[1]):
    grown = shifted(region, np.logical_or) & small
    if (grown == region).all():
        break
    region = grown
keep = np.repeat(np.repeat(region, q, 0), q, 1)[:h, :w]
# Grow the kept region back by a few pixels so the downsampled flood does not nibble the true edge.
for _ in range(q):
    keep = shifted(keep, np.logical_or)
# The matte is hair-level (BiRefNet) with clean edge colours, so it is used as it is: no trimming or feathering.
alpha = rgba[:, :, 3] * keep
rgba[:, :, 3] = alpha
photo.pixels.foreach_set(rgba.ravel())
photo.update()

# Depth only inside the person, stretched to 0..1 there; outside sits at the back.
inside = alpha > 0.5
lo, hi = np.percentile(depth[inside], 2), np.percentile(depth[inside], 99.5)
d = np.clip((depth - lo) / max(1e-6, hi - lo), 0, 1)
d[~inside] = 0

# The grid: one vertex per few pixels, plane width 1, height h/w.
cols = min(480, w // 2)
rows = round(cols * h / w)
xs = np.linspace(0, 1, cols)
ys = np.linspace(0, 1, rows)
px = np.clip((xs * (w - 1)).astype(int), 0, w - 1)
py = np.clip((ys * (h - 1)).astype(int), 0, h - 1)
aspect = h / w
# Sample the depth onto the grid. Outside the person, carry the edge's depth outward (a dilation), so the surface
# has no steep wall at the silhouette for the photo's edge pixels to stretch across when it turns.
g = d[np.ix_(py, px)].copy()
gin = inside[np.ix_(py, px)]
# Smooth the surface inside the person only (a masked blur), so no ridge forms at the outline for the rim light
# to draw a line along: the depth model's fine noise otherwise shows as streaks once lit from the side.
m = gin.astype(np.float32)
num, den = g * m, m.copy()
for _ in range(60):
    num = (num + np.roll(num, 1, 0) + np.roll(num, -1, 0) + np.roll(num, 1, 1) + np.roll(num, -1, 1)) / 5
    den = (den + np.roll(den, 1, 0) + np.roll(den, -1, 0) + np.roll(den, 1, 1) + np.roll(den, -1, 1)) / 5
g = np.where(gin, num / np.maximum(den, 1e-4), 0)
filled = gin.copy()
for _ in range(max(rows, cols)):
    if filled.all():
        break
    acc = np.zeros_like(g)
    cnt = np.zeros_like(g)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        sg = np.roll(g, (dy, dx), (0, 1))
        sf = np.roll(filled, (dy, dx), (0, 1))
        acc += np.where(sf, sg, 0)
        cnt += sf
    grow = ~filled & (cnt > 0)
    g[grow] = acc[grow] / cnt[grow]
    filled |= grow
verts = []
for j, y in enumerate(ys):
    for i, x in enumerate(xs):
        # Blender images start at the bottom row.
        verts.append(((x - 0.5), (y - 0.5) * aspect, float(g[j, i]) * relief))
faces = [(j * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i) for j in range(rows - 1) for i in range(cols - 1)]
mesh = bpy.data.meshes.new("bust")
mesh.from_pydata(verts, [], faces)
uv = mesh.uv_layers.new(name="uv")
for poly in mesh.polygons:
    poly.use_smooth = True
    for li in poly.loop_indices:
        v = mesh.vertices[mesh.loops[li].vertex_index].co
        uv.data[li].uv = (v.x + 0.5, v.y / aspect + 0.5)
bust = bpy.data.objects.new("bust", mesh)
scene.collection.objects.link(bust)
# Lie the grid upright, facing the camera (-Y), and pivot it about the head, a little behind the face.
bust.rotation_euler = (math.radians(90), 0, 0)

mat = bpy.data.materials.new("skin")
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = nodes["Principled BSDF"]
tex = nodes.new("ShaderNodeTexImage")
tex.image = photo
tex.interpolation = "Cubic"
links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
bsdf.inputs["Roughness"].default_value = 0.6
# A little skin sheen and subsurface, so the light wraps rather than sitting on a print.
if "Subsurface Weight" in bsdf.inputs:
    bsdf.inputs["Subsurface Weight"].default_value = 0.08
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.25, 0.12)
if hasattr(mat, "blend_method"):
    mat.blend_method = "CLIP" if bpy.app.version < (4, 2, 0) else mat.blend_method
if hasattr(mat, "surface_render_method"):
    # Blended keeps the feathered edge soft; dithered breaks it into a jagged line.
    mat.surface_render_method = "BLENDED"
bust.data.materials.append(mat)

# A turn: an empty at the head's centre carries the bust.
pivot = bpy.data.objects.new("pivot", None)
scene.collection.objects.link(pivot)
pivot.location = (0, -relief * 0.5, 0)
bust.parent = pivot
bust.location = (0, relief * 0.5, 0)
frames = max(1, round(seconds * fps))
scene.frame_start, scene.frame_end = 1, frames
scene.render.fps = fps
pivot.rotation_euler = (0, 0, math.radians(-turn / 2))
pivot.keyframe_insert("rotation_euler", frame=1)
pivot.rotation_euler = (0, 0, math.radians(turn / 2))
pivot.keyframe_insert("rotation_euler", frame=frames)
for fc in pivot.animation_data.action.fcurves if hasattr(pivot.animation_data.action, "fcurves") else []:
    for k in fc.keyframe_points:
        k.interpolation = "SINE"

# Light: a hard warm key from camera left, a strong red rim from behind right, a faint red fill.
def light(name, kind, color, energy, loc, size=0.2):
    data = bpy.data.lights.new(name, kind)
    data.color = color
    data.energy = energy
    if kind == "AREA":
        data.size = size
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    scene.collection.objects.link(obj)
    direction = -np.array(loc, dtype=float)
    obj.rotation_euler = direction_to_euler(direction)
    return obj

def direction_to_euler(v):
    from mathutils import Vector
    return Vector(v).to_track_quat("-Z", "Y").to_euler()

key = light("key", "AREA", (1.0, 0.5, 0.42), 14, (-1.4, -1.2, 0.6), 0.35)
# The key drifts across the subject over the shot, so light moves on them even when they do not turn.
for frame, x in ((1, -1.7), (frames, -1.0)):
    key.location = (x, -1.2, 0.6)
    key.rotation_euler = direction_to_euler(-np.array(key.location, dtype=float))
    key.keyframe_insert("location", frame=frame)
    key.keyframe_insert("rotation_euler", frame=frame)
light("rim", "AREA", (1.0, 0.06, 0.04), 130, (0.75, 2.2, 0.35), 0.5)
light("rimLeft", "AREA", (1.0, 0.08, 0.05), 55, (-0.75, 2.2, 0.5), 0.5)
light("fill", "AREA", (1.0, 0.25, 0.2), 2, (0.4, -2.0, -0.2), 2.0)

world = bpy.data.worlds.new("world")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
scene.world = world

cam = bpy.data.cameras.new("cam")
cam.type = "ORTHO"
cam.ortho_scale = max(1.0, aspect)
camObj = bpy.data.objects.new("cam", cam)
camObj.location = (0, -5, 0)
camObj.rotation_euler = (math.radians(90), 0, 0)
scene.collection.objects.link(camObj)
scene.camera = camObj

long = longSide
scale = min(1.0, long / max(w, h))
scene.render.resolution_x = round(w * scale / 2) * 2
scene.render.resolution_y = round(h * scale / 2) * 2
scene.render.film_transparent = True
engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
# Filmic tone curve, a little under: shadows go deep and the highlights roll off like a camera's.
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    scene.view_settings.view_transform = "Filmic"
scene.view_settings.exposure = -0.35
if hasattr(scene, "eevee"):
    scene.eevee.taa_render_samples = 64
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
os.makedirs(outDir, exist_ok=True)
scene.render.filepath = os.path.join(outDir, "f")
bpy.ops.render.render(animation=True)
print(f"bust: {frames} frames, {scene.render.resolution_x}x{scene.render.resolution_y} -> {outDir}")
