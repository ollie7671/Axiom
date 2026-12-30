// Axiom's CPU preview backend. The scene compiler supplies indexed meshes once,
// followed by per-frame camera and instance transforms. No graphics API needed.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <string>
#include <vector>
using namespace std;

struct V {
  float x = 0, y = 0, z = 0;
  V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; }
  V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
  V operator*(V b) const { return {x * b.x, y * b.y, z * b.z}; }
  V operator*(float a) const { return {x * a, y * a, z * a}; }
  V &operator+=(V b) { return *this = *this + b; }
};
constexpr V white = {1, 1, 1};
float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V cross(V a, V b) {
  return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
float sq(float x) { return x * x; }
float sat(float x) { return min(max(x, 0.f), 1.f); }
float smooth(float a, float b, float x) {
  float s = sat((x - a) / (b - a));
  return s * s * (3 - 2 * s);
}
V unit(V v) { return v * (1 / sqrtf(max(1e-20f, dot(v, v)))); }
V mix(V a, V b, float s) { return a + (b - a) * s; }
float mix(float a, float b, float s) { return a + (b - a) * s; }
struct Transform {
  float a[12];
  V rotate(V v) const {
    return {a[0] * v.x + a[1] * v.y + a[2] * v.z,
            a[4] * v.x + a[5] * v.y + a[6] * v.z,
            a[8] * v.x + a[9] * v.y + a[10] * v.z};
  }
  V pos() const { return {a[3], a[7], a[11]}; }
};
struct Material {
  V base;
  float metal, rough, glow;
  int pattern;
  V tint;
};
struct Vertex {
  V point, normal;
};
using Face = array<int, 3>;
struct Mesh {
  vector<Vertex> vs;
  vector<Face> fs;
};
struct Object {
  int mesh, mat;
};
static_assert(sizeof(Vertex) == 24 && sizeof(Material) == 40 &&
              sizeof(Face) == 12 && sizeof(Transform) == 48);
void check(bool cond) {
  if (!cond)
    throw runtime_error("invalid stream");
}
template <typename T> T take() {
  T v;
  check(fread(&v, sizeof(T), 1, stdin) == 1);
  return v;
}
template <typename T> vector<T> readArray(int n, int limit) {
  check(n >= 0 && n <= limit);
  vector<T> data(n);
  check(fread(data.data(), sizeof(T), n, stdin) == size_t(n));
  return data;
}
struct Scene {
  vector<Material> materials;
  vector<Mesh> meshes;
  vector<Object> objects;
  vector<Transform> world;
  V sky, light, bulb, bulbColor;
  float power, bulbStrength = 0;
  Scene() {
    sky = take<V>();
    light = unit(take<V>());
    power = take<float>();
    materials = readArray<Material>(take<int>(), 65536);
    int count = take<int>();
    check(count > 0 && count <= 30000);
    int total = 0;
    for (int i = 0; i < count; ++i) {
      Mesh m;
      m.vs = readArray<Vertex>(take<int>(), 300000);
      m.fs = readArray<Face>(take<int>(), 300000);
      total += m.fs.size();
      check(total <= 800000);
      for (auto f : m.fs)
        for (int k : f)
          check(unsigned(k) < m.vs.size());
      meshes.push_back(move(m));
    }
    objects = readArray<Object>(take<int>(), 30000);
    int instanced = 0;
    for (auto o : objects) {
      check(unsigned(o.mesh) < meshes.size() &&
            unsigned(o.mat) < materials.size());
      instanced += meshes[o.mesh].fs.size();
      check(instanced <= 3000000);
    }
  }
  void frame() {
    world = readArray<Transform>(objects.size(), 30000);
    bulbStrength = 0;
    for (size_t i = 0; i < objects.size(); ++i) {
      Material m = materials[objects[i].mat];
      if (m.glow > bulbStrength && m.glow > 1) {
        bulbStrength = m.glow;
        bulbColor = m.base;
        bulb = world[i].pos();
      }
    }
  }
};
struct View {
  V eye, forward, right, up;
  int w, h;
  float scale;
  bool ortho;
  View(V from, V at, int w, int h, float span, bool o = false)
      : eye(from), w(w), h(h), ortho(o) {
    forward = unit(at - from);
    right = unit(
        cross(forward, fabsf(forward.z) > .99999f ? V{0, 1, 0} : V{0, 0, 1}));
    up = cross(right, forward);
    scale = h / (2 * span);
  }
  V project(V point) const {
    V p = point - eye;
    float z = dot(p, forward), k = ortho ? scale : scale / max(z, 1e-5f);
    return {clamp(w * .5f + k * dot(p, right), -1e7f, 1e7f),
            clamp(h * .5f - k * dot(p, up), -1e7f, 1e7f), z};
  }
  V ray(float x, float y) const {
    return forward + (right * (x + .5f - .5f * w) + up * (.5f * h - y - .5f)) *
                         (1 / scale);
  }
};
struct Projected {
  V screen, n, local;
};
struct Pixel {
  V n, local;
  int mat = -1;
};
struct Surface {
  View view;
  vector<float> depth;
  vector<Pixel> pixels;
  Surface(View v) : view(v), depth(v.w * v.h, 1e10f) {
    if (!v.ortho)
      pixels.resize(v.w * v.h);
  }
};
struct Tri {
  int i, j, k, mat;
};
constexpr int TILE = 64;
void rasterize(const Scene &scene, Surface &out) {
  const View &v = out.view;
  int cols = (v.w + TILE - 1) / TILE, rows = (v.h + TILE - 1) / TILE;
  vector<vector<Tri>> bins(cols * rows);
  vector<Projected> verts;
  size_t capacity = 0;
  for (Object o : scene.objects)
    capacity += scene.meshes[o.mesh].vs.size();
  verts.reserve(capacity);
  for (size_t n = 0; n < scene.objects.size(); ++n) {
    Object o = scene.objects[n];
    const Mesh &m = scene.meshes[o.mesh];
    Transform tr = scene.world[n];
    int base = verts.size();
    for (auto p : m.vs)
      verts.push_back({v.project(tr.rotate(p.point) + tr.pos()),
                       tr.rotate(p.normal), p.point});
    for (auto f : m.fs) {
      Tri t = {base + f[0], base + f[1], base + f[2], o.mat};
      V a = verts[t.i].screen, b = verts[t.j].screen, c = verts[t.k].screen;
      if (min({a.z, b.z, c.z}) <= .0001f)
        continue;
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= -1e-9f)
        continue;
      float x0 = max(0.f, min({a.x, b.x, c.x})),
            x1 = min(v.w - 1.f, max({a.x, b.x, c.x}));
      float y0 = max(0.f, min({a.y, b.y, c.y})),
            y1 = min(v.h - 1.f, max({a.y, b.y, c.y}));
      if (x0 >= v.w || y0 >= v.h || x1 < 0 || y1 < 0)
        continue;
      for (int y = int(y0) / TILE; y <= int(y1) / TILE; y++)
        for (int x = int(x0) / TILE; x <= int(x1) / TILE; x++)
          bins[y * cols + x].push_back(t);
    }
  }
#pragma omp parallel for schedule(dynamic, 4)
  for (int cell = 0; cell < cols * rows; cell++) {
    int x0 = cell % cols * TILE, y0 = cell / cols * TILE;
    for (Tri t : bins[cell]) {
      const Projected &A = verts[t.i], &B = verts[t.j], &C = verts[t.k];
      V a = A.screen, b = B.screen, c = C.screen;
      int x1 = max(x0, int(floorf(min({a.x, b.x, c.x})))),
          x2 = min({v.w - 1, x0 + TILE - 1, int(floorf(max({a.x, b.x, c.x})))});
      int y1 = max(y0, int(floorf(min({a.y, b.y, c.y})))),
          y2 = min({v.h - 1, y0 + TILE - 1, int(floorf(max({a.y, b.y, c.y})))});
      float area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      float ux = (c.y - a.y) / area, uy = (a.x - c.x) / area;
      float vx = (a.y - b.y) / area, vy = (b.x - a.x) / area;
      for (int y = y1; y <= y2; ++y) {
        for (int x = x1; x <= x2; ++x) {
          float u = ux * (x + .5f - a.x) + uy * (y + .5f - a.y);
          float w = vx * (x + .5f - a.x) + vy * (y + .5f - a.y);
          float s = 1 - u - w;
          if (min({u, w, s}) < -.00001f)
            continue;
          int index = y * v.w + x;
          if (v.ortho) {
            float z = a.z * s + b.z * u + c.z * w;
            out.depth[index] = min(z, out.depth[index]);
          } else {
            u /= b.z;
            w /= c.z;
            s /= a.z;
            float z = 1 / (u + w + s);
            if (z >= out.depth[index])
              continue;
            out.depth[index] = z;
            out.pixels[index] = {(A.n * s + B.n * u + C.n * w) * z,
                                 (A.local * s + B.local * u + C.local * w) * z,
                                 t.mat};
          }
        }
      }
    }
  }
}

uint32_t scramble(uint32_t n) {
  n ^= n >> 16;
  n *= 0x7feb352dU;
  n ^= n >> 15;
  n *= 0x846ca68bU;
  return n ^ (n >> 16);
}
float random01(uint32_t n) {
  return float(scramble(n) >> 8) * (1.f / 16777216.f);
}
float noise(V p) {
  int x = floorf(p.x), y = floorf(p.y), z = floorf(p.z);
  float a = smooth(0, 1, p.x - x), b = smooth(0, 1, p.y - y),
        c = smooth(0, 1, p.z - z);
  uint32_t h = x * 1597334677U + y * 3812015801U + z * 2798796415U;
  auto row = [a](uint32_t n) {
    return mix(random01(n), random01(n + 1597334677U), a);
  };
  auto plane = [&](uint32_t n) { return mix(row(n), row(n + 3812015801U), b); };
  return mix(plane(h), plane(h + 2798796415U), c);
}
float turbulence(V p) {
  float sum = 0;
  for (float a : {.51f, .255f, .1275f, .064f, .032f, .016f}) {
    sum += noise(p) * a;
    p = V{p.y, p.z, p.x} * 2.04f + V{13.66f, 28.83f, 5.72f};
  }
  return sum;
}
V pigment(const Material &m, V p) {
  if (!m.pattern)
    return m.base;
  if (m.pattern == 4) {
    float band = sinf(hypotf(p.x, p.y) * 820 + p.z * 780);
    return m.base * (.92f + .08f * band);
  }
  if (m.pattern == 6) {
    float q = noise(p * 55);
    return mix(m.base, m.tint, smooth(.78, .98, q));
  }
  V u = unit(p);
  float n = turbulence(u * 4);
  if (m.pattern == 1) {
    float land =
        turbulence(u * 5 + V{1, .4f, 1} * (3 * n)) + .065f * noise(u * 65);
    V ocean = m.base * (.53f + 1.9f * n);
    V ground = m.tint * (.5f + n);
    float coast = smooth(.524f, .54f, land);
    V c = mix(ocean, ground, coast);
    float wisps = turbulence(u * 10 + V{n * 4, n * 3, 0});
    return mix(c, white, smooth(.58f, .8f, wisps) * .55f);
  }
  if (m.pattern == 2) {
    float y = u.z + 0.12f * (n - .5f) + .06f * noise(u * 11);
    float bands =
        .55f + .29f * sinf(y * 36) + .11f * sinf(y * 81) + .09f * sinf(y * 163);
    return mix(m.base, m.tint, sat(bands)) * (.68f + .47f * n);
  }
  if (m.pattern == 3) {
    float fire = turbulence(u * 9 + V{n, n, n} * 4);
    return mix(m.base, m.tint, smooth(.33f, .66f, fire)) *
           (.48f + fire * fire * 2.1f);
  }
  if (m.pattern == 5)
    return mix(m.base, m.tint, sat(n * .5f + .5f * noise(u * 35)));
  float r = hypotf(p.x, p.y);
  return mix(m.base, m.tint,
             sat(.52f + .25f * sinf(r * 140) + .14f * sinf(r * 219) +
                 .09f * sinf(r * 495)));
}
float shadow(const Surface &map, V p, V normal, V light) {
  V q = map.view.project(p + normal * (1.2f / map.view.scale));
  int ix = int(q.x), iy = int(q.y), w = map.view.w;
  if (ix < 3 || iy < 3 || ix >= w - 3 || iy >= w - 3)
    return 1;
  float bias = (1.4f + 3 * (1 - dot(light, normal))) / map.view.scale;
  float a = 0;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++)
      a += q.z - bias < map.depth[(iy + y) * w + (ix + x)];
  return a * .04f;
}
float accessibility(const Surface &buf, int x, int y, V p, V normal) {
  const View &v = buf.view;
  float sum = 0;
  constexpr int N = 16;
  static const array<V, N> offsets = []() {
    array<V, N> o;
    for (int i = 0; i < N; i++) {
      float r = .03f + .95f * sq((i + 1.f) / N), a = i * 2.399963f;
      o[i] = {cosf(a) * r, sinf(a) * r, 0};
    }
    return o;
  }();
  float radius = v.h * .075f;
  float extent = radius * buf.depth[y * v.w + x] / v.scale;
  for (auto d : offsets) {
    int i = x + int(d.x * radius), j = y + int(d.y * radius);
    if (i < 0 || i >= v.w || j < 0 || j >= v.h)
      continue;
    float z = buf.depth[j * v.w + i];
    if (z > 1e9f)
      continue;
    V delta = v.eye + v.ray(i, j) * z - p;
    float distance = sqrtf(dot(delta, delta));
    sum += sat(dot(delta, normal) / (distance + .0001f) - .05f) *
           sat(1 - distance / extent);
  }
  return max(.18f, 1 - 2.2f * sum / N);
}

float lobe(float c, float width) { return 1 / sq(1 + max(1 - c, 0.f) / width); }
V reflection(V r, float rough, V light) {
  float w = rough * rough;
  V env =
      mix(V{.029f, .025f, .022f}, V{.28f, .37f, .56f}, smooth(-.1f, .95f, r.z));
  float stripe =
      smooth(.16f - w, .25f + w, r.z) * smooth(.64f + w, .54f - w, r.z);
  env += V{1.6f, 1.9f, 2.1f} * (stripe * sat(-r.y * .65f + .25f));
  env += V{1, .73f, .45f} *
         (lobe(dot(r, light), .014f + w * .22f) * 15 / (1 + w * 7));
  env +=
      V{.4f, .76f, 1} *
      (lobe(dot(r, V{.863f, .242f, .443f}), .023f + w * .3f) * 7 / (1 + w * 5));
  env +=
      V{.95f, .77f, .6f} *
      (lobe(dot(r, V{-.62f, .76f, .19f}), .014f + w * .25f) * 9 / (1 + w * 6));
  env +=
      V{.76f, .92f, 1.1f} *
      (lobe(dot(r, V{.19f, -.94f, .283f}), .005f + w * .13f) * 4 / (1 + w * 9));
  return env;
}
V background(V ray, V sky) {
  float k = .25f + 1.25f * smooth(-1.f, .2f, ray.z);
  // Vary the density and color of a distant dust lane in world space.
  float cloud = noise(ray * 4.6f) * .55f + noise(ray * 10) * .28f +
                noise(ray * 22) * .17f;
  float lane =
      expf(-sq((ray.z + .48f + ray.x * .36f + (cloud - .47f) * .55f) * 5));
  V col = sky * (k * (.62f + cloud)) +
          V{.010f, .027f, .053f} * (lane * cloud * cloud);
  col += V{.045f, .008f, .032f} * (smooth(.5f, .9f, cloud) * lane);

  // Sparse pin lights on the distant celestial sphere.
  for (int layer = 0; layer < 2; layer++) {
    V p = ray * (layer ? 138.f : 56.f);
    int a = floorf(p.x), b = floorf(p.y), c = floorf(p.z);
    uint32_t h = scramble(a * 1931U + b * 22343U + c * 19871U);
    if ((h & 15U) > (layer ? 1 : 0))
      continue;
    float d = sq(p.x - a - .5f) + sq(p.y - b - .5f) + sq(p.z - c - .5f);
    float energy = expf(-d * (layer ? 143.f : 90.f)) * random01(h);
    col += V{.65f, .81f, 1.f} * (energy * (layer ? 2.3f : 1.15f));
  }
  return col;
}
V shade(const Scene &s, const Surface &buf, const Surface &map, int x, int y) {
  const View &v = buf.view;
  int idx = y * v.w + x;
  Pixel obj = buf.pixels[idx];
  V ray = v.ray(x, y);
  if (obj.mat < 0)
    return background(unit(ray), s.sky);
  V p = v.eye + ray * buf.depth[idx], n = unit(obj.n), view = unit(ray) * (-1);
  const Material &m = s.materials[obj.mat];
  float nv = sat(dot(n, view));
  V base = pigment(m, obj.local);
  if (m.glow > 1)
    return base * (m.glow * (.65f + .35f * nv));
  float ao = accessibility(buf, x, y, p, n);
  float nl = sat(dot(s.light, n));
  float vis = nl > 0 ? shadow(map, p, n, s.light) : 0;
  V diffuse = V{.085f, .119f, .175f} * (.55f + .5f * n.z) +
              V{1, .84f, .66f} * (s.power * nl * vis) +
              V{.27f, .57f, .97f} * (1.11f * sat(dot(n, V{.87f, .31f, .38f}))) +
              V{.5f, .65f, .85f} * (.35f * sat(dot(n, V{0, -.75f, .66f})));
  V r = n * (2 * nv) - view;
  V spec = reflection(r, m.rough, s.light);
  if (s.bulbStrength > 0) {
    V d = s.bulb - p;
    float d2 = dot(d, d);
    V l = unit(d);
    float lit = sat(dot(n, l));
    diffuse += s.bulbColor * (lit * min(2.4f, s.bulbStrength / (d2 + .35f)));
    spec += s.bulbColor *
            (s.bulbStrength * lit *
             lobe(dot(l, r), .14f / (d2 + .15f) + sq(m.rough) * .28f));
  }
  float fresnel = sq(sq(1 - nv)) * (1 - nv);
  V f = mix(white * .042f, base, m.metal);
  V c = base * diffuse * ((1 - .88f * m.metal) * ao) +
        spec * mix(f, white, fresnel) *
            (ao * (1 - .58f * m.rough) * (.48f + .52f * vis));
  if (m.pattern == 1)
    c += V{.02f, .45f, .62f} * (sq(1 - nv) * .62f);
  return c + base * m.glow;
}
using Image = vector<V>;
Image blur(const Image &in, int w, int h, int radius) {
  Image out(w * h), tmp(w * h);
  float inv = 1.f / (2 * radius + 1);
#pragma omp parallel for
  for (int y = 0; y < h; y++) {
    auto pixel = [&](int x) { return in[y * w + clamp(x, 0, w - 1)]; };
    V sum{};
    for (int k = -radius; k <= radius; k++)
      sum += pixel(k);
    for (int x = 0; x < w; ++x) {
      tmp[y * w + x] = sum * inv;
      sum += pixel(x + radius + 1) - pixel(x - radius);
    }
  }
#pragma omp parallel for
  for (int x = 0; x < w; x++) {
    auto pixel = [&](int y) { return tmp[clamp(y, 0, h - 1) * w + x]; };
    V sum{};
    for (int k = -radius; k <= radius; k++)
      sum += pixel(k);
    for (int y = 0; y < h; ++y) {
      out[y * w + x] = sum * inv;
      sum += pixel(y + radius + 1) - pixel(y - radius);
    }
  }
  return out;
}
unsigned char tone(float c, float grain) {
  c = max(0.f, c);
  float t = (c * (2.51f * c + .03f)) / (c * (2.43f * c + .59f) + .14f);
  return uint8_t(sat(powf(sat(t), .454545f) + grain) * 255 + .5f);
}
// A separate material pass reads the same visible surfaces. Outline width and
// printed hatch density are specified relative to the height of the image.
V printStyle(const Scene &s, const Surface &buf, const Surface &map, int x,
             int y, bool blue) {
  const View &v = buf.view;
  int i = y * v.w + x;
  auto obj = buf.pixels[i];
  float u = (x + .5f - v.w * .5f) / v.h;
  float t = (y + .5f - v.h * .5f) / v.h;
  V ink{.035f, .114f, .159f}, paper{.995f, .94f, .803f};
  V chalk{.728f, .946f, 1.f};
  V navy{.031f, .142f, .26f};
  auto distanceToGrid = [](float c) { return fabsf(c - roundf(c)); };
  float grid = min(distanceToGrid(u * 32), distanceToGrid(t * 32));
  float major = min(distanceToGrid(u * 8), distanceToGrid(t * 8));
  if (obj.mat < 0) {
    float ring = hypotf(u, t + .04f);
    float width = .54f / v.h;
    float spec = smooth(.84f, .96f, noise(V{u * 197, t * 197, 1.f}));
    float construction =
        fabsf(ring - .409f) < width || fabsf(ring - .421f) < width;
    if (blue) {
      V col = navy + V{.015f, .094f, .138f} * (1.f - .8f * ring);
      col += V{.29f, .67f, .8f} *
             ((grid < width * 32 ? .083f : 0.f) +
              (major < width * 8 ? .118f : 0.f) + .3f * construction);
      return col;
    }
    float fibre = .027f * (noise({u * 16, t * 16, 0}) - .5f) +
                  .014f * (noise({u * 66, t * 66, 1}) - .5f);
    V col = paper * (1.012f - .062f * ring * ring + fibre);
    float mark = construction * .39f + (grid < width * 32 ? .031f : 0) +
                 (major < width * 8 ? .037f : 0) + .065f * spec;
    if (fabsf(ring - .419f) < .008f &&
        distanceToGrid(atan2f(t + .04f, u) * 28.64789f) < .054f)
      mark += .32f;
    return mix(col, ink, mark);
  }
  V n = unit(obj.n);
  float depth = buf.depth[i];
  V p = v.eye + v.ray(x, y) * depth;
  int stride = clamp(int(v.h * (blue ? .00087f : .00112f) + .4f), 1, 8);
  bool edge = false;
  for (int q : {-stride, stride, -v.w * stride, v.w * stride}) {
    if ((q == -stride && x < stride) || (q == stride && x + stride >= v.w) ||
        i + q < 0 || i + q >= v.w * v.h)
      continue;
    const auto &other = buf.pixels[i + q];
    float diff = buf.depth[i + q] - depth;
    if (other.mat < 0 || diff > stride * depth / v.scale * 4 ||
        (fabsf(diff) < depth * .012f &&
         (obj.mat != other.mat || dot(n, other.n) < .68f))) {
      edge = true;
      break;
    }
  }
  auto &m = s.materials[obj.mat];
  float diffuse = dot(n, s.light);
  float light = sat(.5f + .5f * diffuse);
  float cast = diffuse > 0 ? shadow(map, p, n, s.light) : 0;
  float lum = light * (.63f + .37f * cast);
  float hatch = distanceToGrid((u + t * .66f) * 112);
  float crosshatch = distanceToGrid((u - t * .8f) * 117);
  V col = pigment(m, obj.local);
  if (blue) {
    if (edge)
      return m.glow > 0 ? V{1, .8f, .45f} : chalk;
    float lines = (hatch < .064f && lum < .73f ? .14f : 0.f) +
                  (crosshatch < .051f && lum < .32f ? .11f : 0.f);
    float strength =
        .08f + .24f * lum + .22f * dot(col, V{.26f, .51f, .23f}) + lines;
    if (m.glow > 1)
      return mix(V{.86f, .34f, .08f}, V{1, .95f, .69f}, sat(col.y * 2));
    if (m.glow > 0)
      return V{1, .8f, .45f};
    return mix(navy, chalk, strength);
  }
  if (edge)
    return ink;
  V base;
  if (m.glow > 1) {
    base = col.y > .35f ? V{1, .65f, .21f} : V{.955f, .295f, .141f};
    if (col.y > .46f)
      base = V{1, .85f, .52f};
  } else if (m.glow > 0)
    base = paper;
  else if (m.pattern == 1)
    base = col.y > .17f ? V{.29f, .69f, .56f} : V{.074f, .33f, .405f};
  else if (m.pattern == 2 && col.z > col.x)
    base = col.y > .12f ? V{.53f, .816f, .786f} : V{.13f, .485f, .52f};
  else if (m.pattern == 2 || m.pattern == 7)
    base = col.y > .325f ? paper
                         : (col.y > .19f ? V{.953f, .618f, .262f}
                                         : V{.816f, .326f, .168f});
  else if (m.pattern == 5)
    base = col.x > .46f ? paper : V{.88f, .426f, .236f};
  else if (m.base.z > m.base.x)
    base = m.pattern == 6 ? V{.106f, .324f, .365f} : V{.092f, .23f, .28f};
  else if (m.base.x > .86f)
    base = m.base.y > .64f ? paper : V{.993f, .737f, .295f};
  else
    base = m.base.x > .26f ? V{.862f, .459f, .192f} : ink;
  if (m.glow > 0)
    return base;
  float shadowTone = lum < .28f ? .49f : lum < .62f ? .25f : 0.f;
  if ((lum < .66f && hatch < .121f) || (lum < .29f && crosshatch < .104f))
    shadowTone = .68f;
  V out = mix(base, ink, shadowTone);
  if (lum > .9f && m.metal > .8f)
    out = mix(out, paper, .42f);
  return out;
}

void render(Scene &scene, int w, int h, int aa, int size, int look) {
  V eye = take<V>(), target = take<V>();
  float span = tanf(take<float>() * .00872664626f);
  scene.frame();
  View v(eye, target, w * aa, h * aa, span);
  float extent = span * sqrtf(dot(target - eye, target - eye)) *
                 max(1.f, w * 1.f / h) * 1.3f;
  Surface map(View(target + scene.light * (extent * 5), target, size, size,
                   extent, true)),
      buf(v);
  rasterize(scene, map);
  rasterize(scene, buf);
  Image image(w * h), bloom(look ? 0 : w * h);
#pragma omp parallel for schedule(dynamic, 4)
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      V col{};
      for (int j = 0; j < aa; j++)
        for (int i = 0; i < aa; i++)
          col += look ? printStyle(scene, buf, map, x * aa + i, y * aa + j,
                                   look == 2)
                      : shade(scene, buf, map, x * aa + i, y * aa + j);
      col = col * (1.f / (aa * aa));
      image[y * w + x] = col;
      if (!look)
        bloom[y * w + x] = col * sat((max({col.x, col.y, col.z}) - .95f) * .5f);
    }
  }
  if (look) {
    vector<uint8_t> bytes(w * h * 3);
#pragma omp parallel for
    for (int k = 0; k < w * h; k++) {
      float grain = (random01(k) - .5f) * (look == 1 ? .038f : .016f);
      V c = image[k];
      bytes[k * 3] = uint8_t(sat(c.x + grain) * 255 + .5f);
      bytes[k * 3 + 1] = uint8_t(sat(c.y + grain) * 255 + .5f);
      bytes[k * 3 + 2] = uint8_t(sat(c.z + grain) * 255 + .5f);
    }
    check(fwrite(bytes.data(), 1, bytes.size(), stdout) == bytes.size());
    fflush(stdout);
    return;
  }
  Image glow(w * h);
  for (auto [r, weight] :
       {pair{.006f, .22f}, pair{.025f, .16f}, pair{.075f, .19f}}) {
    int radius = max(1, int(h * r));
    bloom = blur(blur(bloom, w, h, radius), w, h, radius);
    for (int k = 0; k < w * h; k++)
      glow[k] += bloom[k] * weight;
  }
  vector<uint8_t> bytes(w * h * 3);
#pragma omp parallel for
  for (int k = 0; k < w * h; k++) {
    float u = (k % w + .5f) / w - .5f, vv = (k / w + .5f) / h - .5f;
    V col = (image[k] + glow[k]) * (1 - .98f * (u * u + vv * vv));
    float grain = (random01(k) - .5f) * .005f;
    bytes[3 * k] = tone(col.x, grain);
    bytes[3 * k + 1] = tone(col.y, grain);
    bytes[3 * k + 2] = tone(col.z, grain);
  }
  check(fwrite(bytes.data(), 1, bytes.size(), stdout) == bytes.size());
  fflush(stdout);
}
// Sample the same procedural materials into portable sRGB texture maps.
void bake() {
  Material m = take<Material>();
  int w = take<int>(), h = take<int>();
  float radius = take<float>();
  check(w > 0 && w <= 4096 && h > 0 && h <= 4096 && radius >= 0 &&
        radius <= 2000);
  vector<uint8_t> bytes(w * h * 3);
#pragma omp parallel for
  for (int j = 0; j < h; j++)
    for (int i = 0; i < w; i++) {
      float u = (i + .5f) / w, v = (j + .5f) / h;
      float phi = 6.283185307f * u, theta = 3.14159265f * v;
      V p = radius > 0 ? V{(2 * u - 1) * radius, (1 - 2 * v) * radius, 0}
                       : V{cosf(phi) * sinf(theta), sinf(phi) * sinf(theta),
                           cosf(theta)};
      V c = pigment(m, p);
      auto srgb = [](float x) {
        return uint8_t(255 * powf(sat(x), 1.f / 2.2f) + .5f);
      };
      int k = (j * w + i) * 3;
      bytes[k] = srgb(c.x);
      bytes[k + 1] = srgb(c.y);
      bytes[k + 2] = srgb(c.z);
    }
  check(fwrite(bytes.data(), 1, bytes.size(), stdout) == bytes.size());
}
int main(int argc, char **argv) {
  try {
    if (argc == 2 && string(argv[1]) == "--bake") {
      bake();
      return 0;
    }
    int look = 0;
    if (argc > 1) {
      check(argc == 2);
      if (string(argv[1]) == "--ink")
        look = 1;
      else if (string(argv[1]) == "--blueprint")
        look = 2;
      else
        throw runtime_error("unknown look");
    }
    check(take<int>() == 0x314d5841);
    int w = take<int>(), h = take<int>(), aa = take<int>(), size = take<int>(),
        count = take<int>();
    check(w >= 16 && h >= 16 && w <= 4096 && h <= 4096 && aa >= 1 && aa <= 3 &&
          int64_t(w) * h * aa * aa <= 36000000 && size >= 64 && size <= 8192 &&
          count > 0 && count <= 14400);
    Scene scene;
    for (int i = 0; i < count; i++)
      render(scene, w, h, aa, size, look);
  } catch (const exception &e) {
    fprintf(stderr, "Axiom: %s\n", e.what());
    return 1;
  }
}
