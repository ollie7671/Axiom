"""Right-handed indexed meshes with analytic normals, in Z-up coordinates."""

import math
from dataclasses import dataclass, field

from ..common import require

Vec = tuple[float, float, float]
Face = tuple[int, int, int]
Profile = list[tuple[float, float]]


@dataclass
class Mesh:
    points: list[Vec] = field(default_factory=list)
    normals: list[Vec] = field(default_factory=list)
    faces: list[Face] = field(default_factory=list)

    def vertex(self, point: Vec, normal: Vec) -> int:
        self.points.append(point)
        self.normals.append(normal)
        return len(self.points) - 1

    def quad(self, a: int, b: int, c: int, d: int) -> None:
        self.faces.extend([(a, b, c), (a, c, d)])


def lathe(profile: Profile, segments: int, smooth: bool = False) -> Mesh:
    """Sweep an ordered meridian. Each hard segment gets independent normals."""
    mesh = Mesh()
    angles = [
        (math.cos(math.tau * i / segments), math.sin(math.tau * i / segments))
        for i in range(segments)
    ]
    slopes = []
    for (r, z), (s, w) in zip(profile, profile[1:], strict=False):
        length = math.hypot(s - r, w - z)
        require(length > 1e-8 and r >= 0 and s >= 0 and (r or s), "profile")
        slopes.append(((w - z) / length, (r - s) / length))

    def ring(index: int, k: int) -> list[int]:
        r, z = profile[index]
        a, b = slopes[k]
        if smooth:
            if profile[0] == profile[-1]:
                other = (index - 1 if index == k else index) % len(slopes)
                a += slopes[other][0]
                b += slopes[other][1]
                length = math.hypot(a, b)
                a, b = a / length, b / length
            else:  # a sphere
                a, b = r / profile[-1][1], z / profile[-1][1]
        return [mesh.vertex((r * x, r * y, z), (a * x, a * y, b)) for x, y in angles]

    previous: list[int] = []
    for k in range(len(slopes)):
        lo = previous if smooth and previous else ring(k, k)
        hi = ring(k + 1, k)
        previous = hi
        for i in range(segments):
            j = (i + 1) % segments
            if profile[k][0] > 0:
                mesh.faces.append((lo[i], lo[j], hi[j]))
            if profile[k + 1][0] > 0:
                mesh.faces.append((lo[i], hi[j], hi[i]))
    return mesh


def sphere(radius: float, n: int) -> Mesh:
    m = n // 2
    angles = [math.pi * (i / m - 0.5) for i in range(m + 1)]
    profile = [(radius * math.cos(a), radius * math.sin(a)) for a in angles]
    profile[0] = (0.0, -radius)
    profile[-1] = (0.0, radius)
    return lathe(profile, n, True)


def torus(major: float, minor: float, n: int, sides: int) -> Mesh:
    require(major > minor, "torus")
    angles = [math.tau * i / sides for i in range(sides)]
    profile = [(major + minor * math.cos(a), minor * math.sin(a)) for a in angles]
    return lathe(profile + [profile[0]], n, True)


def cylinder(r: float, h: float, bevel: float, n: int) -> Mesh:
    z = h / 2
    require(0 <= bevel < min(r, z), "bevel")
    profile = [(0.0, -z), (r, -z), (r, z), (0.0, z)]
    if bevel:
        profile[1:3] = [(r - bevel, -z), (r, -z + bevel), (r, z - bevel), (r - bevel, z)]
    return lathe(profile, n)


def box(x: float, y: float, z: float, bevel: float) -> Mesh:
    mesh = Mesh()
    extents = [x / 2, y / 2, z / 2]
    require(0 <= bevel < min(extents), "bevel")
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for sign in [-1, 1]:

            def grid(k: int) -> list[float]:
                side = extents[k]
                return [-side, -side + bevel, side - bevel, side] if bevel else [-side, side]

            rows = []
            for a in grid(u):
                row = []
                for b in grid(v):
                    p = [0.0] * 3
                    p[axis], p[u], p[v] = sign * extents[axis], a, b
                    normal = [0.0] * 3
                    normal[axis] = float(sign)
                    if bevel:
                        delta = [
                            q - min(t - bevel, max(bevel - t, q))
                            for q, t in zip(p, extents, strict=True)
                        ]
                        normal = [d / math.hypot(*delta) for d in delta]
                        p = [
                            q + bevel * n - d for q, n, d in zip(p, normal, delta, strict=True)
                        ]
                    row.append(
                        mesh.vertex((p[0], p[1], p[2]), (normal[0], normal[1], normal[2]))
                    )
                rows.append(row)
            for i in range(1, len(rows)):
                for j in range(1, len(rows[i])):
                    a0, b0, c0, d0 = (
                        rows[i - 1][j - 1],
                        rows[i][j - 1],
                        rows[i][j],
                        rows[i - 1][j],
                    )
                    if sign == 1:
                        mesh.quad(a0, b0, c0, d0)
                    else:
                        mesh.quad(a0, d0, c0, b0)
    return mesh


def gear(inner: float, root: float, tip: float, h: float, teeth: int) -> Mesh:
    """Extrude an annular toothed profile with a bevel along both outer edges."""
    require(0 < inner < root < tip, "gear")
    mesh = Mesh()
    lip = min(h * 0.16, (root - inner) * 0.2, (tip - root) * 0.2)
    polar = [
        (math.tau * (i + s) / teeth, r)
        for i in range(teeth)
        for s, r in [(0, root), (0.26, root), (0.41, tip), (0.72, tip), (0.87, root)]
    ]
    rings = []
    for a, r in polar:
        c, s = math.cos(a), math.sin(a)
        rings.append(
            [
                (d * c, d * s, z)
                for d, z in [
                    (inner, -h / 2),
                    (r - lip, -h / 2),
                    (r, -h / 2 + lip),
                    (r, h / 2 - lip),
                    (r - lip, h / 2),
                    (inner, h / 2),
                ]
            ]
        )
    for i, ring in enumerate(rings):
        nxt = rings[(i + 1) % len(rings)]
        for j, a0 in enumerate(ring):
            k = (j + 1) % len(ring)
            b0, c0, d0 = nxt[j], nxt[k], ring[k]
            x, y, z = (b0[axis] - a0[axis] for axis in range(3))
            u, v, w = (d0[axis] - a0[axis] for axis in range(3))
            nx, ny, nz = y * w - z * v, z * u - x * w, x * v - y * u
            mag = math.hypot(nx, ny, nz)
            normal = (nx / mag, ny / mag, nz / mag)
            a, b, c, d = [mesh.vertex(p, normal) for p in (a0, b0, c0, d0)]
            mesh.quad(a, b, c, d)
    return mesh
