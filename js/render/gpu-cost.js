// What drawing costs on the graphics card: the time it takes, the memory it fills, and what is sent to it.
// A page cannot ask the browser how much memory the card has given it, so every allocation is counted as it is made.

/** Bytes per pixel. Three channels are stored as four. */
const PIXEL = {
  R8: 1, R8UI: 1, RED: 1, LUMINANCE: 1, ALPHA: 1,
  RG8: 2, RG: 2, LUMINANCE_ALPHA: 2, R16F: 2, R16UI: 2, RGB565: 2, RGBA4: 2, RGB5_A1: 2, DEPTH_COMPONENT16: 2,
  RG16F: 4, R32F: 4, R32UI: 4, R32I: 4, // four is also the size of everything that is not listed: RGBA8, sRGB, 24 and 32 bits of depth
  RGB16F: 8, RGBA16F: 8, RG32F: 8, RGBA16UI: 8, RG32UI: 8, DEPTH32F_STENCIL8: 8,
  RGB32F: 16, RGBA32F: 16, RGBA32UI: 16, RGBA32I: 16,
};
const tallies = new WeakMap();

/** Count what this WebGL2 context allocates from now on. Call it before anything is uploaded. */
export function trackGpuMemory(gl) {
  if (tallies.has(gl)) return;
  const pixel = new Map(Object.entries(PIXEL).map(([name, bytes]) => [gl[name], bytes]));
  const size = (format, w, h, d = 1) => w * h * d * (pixel.get(format) || 4);
  const isFace = (target) => target >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z;
  const bound = (target) => {
    const name = target === gl.TEXTURE_2D ? 'TEXTURE_BINDING_2D' : target === gl.TEXTURE_CUBE_MAP || isFace(target) ? 'TEXTURE_BINDING_CUBE_MAP'
      : target === gl.TEXTURE_3D ? 'TEXTURE_BINDING_3D' : target === gl.TEXTURE_2D_ARRAY ? 'TEXTURE_BINDING_2D_ARRAY'
      : target === gl.ARRAY_BUFFER ? 'ARRAY_BUFFER_BINDING' : target === gl.ELEMENT_ARRAY_BUFFER ? 'ELEMENT_ARRAY_BUFFER_BINDING'
      : target === gl.UNIFORM_BUFFER ? 'UNIFORM_BUFFER_BINDING' : target === gl.RENDERBUFFER ? 'RENDERBUFFER_BINDING' : null;
    return name && gl.getParameter(gl[name]);
  };
  const tally = { bytes: 0, samples: gl.getParameter(gl.SAMPLES) || 0 };
  tallies.set(gl, tally);
  // Weak, so that counting keeps nothing alive. Each object has its parts: the levels and faces of a texture, or one part for all.
  const objects = new WeakMap();
  const put = (object, part, bytes) => {
    if (!object) return;
    if (!objects.has(object)) objects.set(object, new Map());
    const parts = objects.get(object);
    tally.bytes += bytes - (parts.get(part) || 0);
    parts.set(part, bytes);
  };
  const drop = (object) => {
    for (const bytes of objects.get(object)?.values() || []) tally.bytes -= bytes;
    objects.delete(object);
  };
  const levels = (count, format, w, h, d, deep) => {
    let bytes = 0;
    for (let i = 0; i < count; i++) bytes += size(format, Math.max(1, w >> i), Math.max(1, h >> i), deep ? Math.max(1, d >> i) : d);
    return bytes;
  };
  // On the context itself and not on its prototype, so that other contexts and the tools that wrap the prototype are left alone.
  const after = (name, count) => {
    const own = gl[name];
    gl[name] = function (...a) { const result = own.apply(gl, a); count(...a); return result; };
  };
  after('texStorage2D', (target, count, format, w, h) => put(bound(target), 'all', levels(count, format, w, h, target === gl.TEXTURE_CUBE_MAP ? 6 : 1)));
  after('texStorage3D', (target, count, format, w, h, d) => put(bound(target), 'all', levels(count, format, w, h, d, target === gl.TEXTURE_3D)));
  after('texImage2D', (target, level, format, ...a) => {
    const image = a.length > 3 ? null : a[2]; // the short form takes its size from the picture
    const w = image ? image.naturalWidth || image.videoWidth || image.displayWidth || image.width : a[0];
    const h = image ? image.naturalHeight || image.videoHeight || image.displayHeight || image.height : a[1];
    put(bound(target), `${target}:${level}`, size(format, w || 0, h || 0));
  });
  after('texImage3D', (target, level, format, w, h, d) => put(bound(target), `${target}:${level}`, size(format, w, h, d)));
  after('generateMipmap', (target) => {
    const texture = bound(target), parts = objects.get(texture);
    if (!parts || parts.has('all')) return; // texStorage has made room for them already
    let base = 0;
    for (const [part, bytes] of [...parts]) if (part.endsWith(':0')) base += bytes; else put(texture, part, 0);
    put(texture, 'mipmaps', base / 3);
  });
  after('bufferData', (target, data, usage, from = 0, length = 0) => {
    const step = data?.BYTES_PER_ELEMENT || 1;
    put(bound(target), 'all', typeof data === 'number' ? data : !data ? 0 : length ? length * step : data.byteLength - from * step);
  });
  after('renderbufferStorage', (target, format, w, h) => put(bound(target), 'all', size(format, w, h)));
  after('renderbufferStorageMultisample', (target, samples, format, w, h) => put(bound(target), 'all', size(format, w, h) * Math.max(1, samples)));
  for (const name of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) after(name, drop);
}

/** Bytes the context holds: textures, meshes, render targets and the canvas. Null if nobody counts. An estimate: the driver pads and compresses as it likes. */
export function gpuMemory(gl) {
  const tally = tallies.get(gl);
  if (!tally) return null;
  const { samples } = tally; // the canvas holds colour and depth for each sample, and the smoothed picture
  return tally.bytes + gl.drawingBufferWidth * gl.drawingBufferHeight * (8 * Math.max(1, samples) + (samples ? 4 : 0));
}

/** How many samples the canvas takes of a pixel to smooth the edges of triangles, 0 if it does not. Null if nobody counts. */
export const canvasSamples = (gl) => tallies.get(gl)?.samples ?? null;

const works = new WeakMap();
/**
 * Count what is sent to the card from now on, and the shaders: { sent, compiled, used }, bytes and two numbers that only grow. `used`
 * goes up when a shader is used for the first time, which is when the driver may make everybody wait. Repeat calls give the same object.
 */
export function trackGpuWork(gl) {
  if (works.has(gl)) return works.get(gl);
  const work = { sent: 0, compiled: 0, used: 0 }, met = new WeakSet();
  works.set(gl, work);
  const sizeOf = (data) => data.byteLength ?? 4 * (data.naturalWidth || data.videoWidth || data.displayWidth || data.width || 0) * (data.naturalHeight || data.videoHeight || data.displayHeight || data.height || 0);
  // Some of these run many times in a frame, so nothing is made here.
  const watch = (name, count) => {
    const own = gl[name];
    if (own) gl[name] = function () { count(arguments); return own.apply(gl, arguments); };
  };
  const buffer = (data, from, length) => { // both count elements
    if (!data || typeof data === 'number') return; // only room for something
    const step = data.BYTES_PER_ELEMENT || 1;
    work.sent += length ? length * step : data.byteLength - (from || 0) * step;
  };
  const picture = (a) => { // the last argument, or the one before it if that says where to begin
    const last = a[a.length - 1], data = typeof last === 'number' ? a[a.length - 2] : last;
    if (data && typeof data === 'object') work.sent += sizeOf(data);
  };
  watch('bufferData', (a) => buffer(a[1], a[3], a[4]));
  watch('bufferSubData', (a) => buffer(a[2], a[3], a[4]));
  for (const name of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D']) watch(name, picture);
  watch('linkProgram', () => { work.compiled++; });
  watch('useProgram', (a) => { if (a[0] && !met.has(a[0])) { met.add(a[0]); work.used++; } });
  return work;
}

const IN_FLIGHT = 8;
/**
 * Times the card between begin() and end(), without ever waiting for it: the answers come some frames later.
 * Only one such query can run at a time, so nothing in between may start its own. For the same reason the parts of a frame are
 * timed one after the other: part() ends one and starts the next.
 */
export class GpuTimer {
  #open = null; #waiting = []; #free = []; #frames = []; #sum = 0; #count = 0; #part = -1; #parts; #split = 0;
  constructor(gl, parts = 0) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.#parts = new Float64Array(parts);
  }
  get supported() { return !!this.ext; }
  /** Start a frame. The time is written to `into.gpu` once it is known. With a `part` the frame is timed in parts, beginning with that one. */
  begin(into = null, part = -1) {
    if (!this.ext) return;
    this.end(); // the last frame may have thrown
    this.#collect();
    if (this.#waiting.length >= IN_FLIGHT) return; // the card is far behind: leave this frame out, with all its parts
    this.#open = this.#frames.pop() || { queries: [], parts: [], into: null };
    this.#open.into = into;
    this.#start(part);
  }
  /** From here on the time belongs to another part. */
  part(part) {
    if (!this.#open || this.#part < 0 || part === this.#part) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.#start(part);
  }
  #start(part) {
    const q = this.#free.pop() || this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.#part = part;
    this.#open.queries.push(q); this.#open.parts.push(part);
  }
  end() {
    if (!this.#open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.#waiting.push(this.#open);
    this.#open = null;
  }
  #collect() {
    const { gl, ext } = this;
    // Something disturbed the clock of the card, such as a change of its speed: what is under way means nothing.
    if (this.#waiting.length && gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const { queries } of this.#waiting) for (const q of queries) gl.deleteQuery(q);
      this.#waiting = [];
    }
    while (this.#waiting.length && gl.getQueryParameter(this.#waiting[0].queries.at(-1), gl.QUERY_RESULT_AVAILABLE)) {
      const frame = this.#waiting.shift(), { queries, parts, into } = frame;
      let ms = 0;
      for (let i = 0; i < queries.length; i++) {
        const own = gl.getQueryParameter(queries[i], gl.QUERY_RESULT) / 1e6;
        ms += own;
        if (parts[i] >= 0) this.#parts[parts[i]] += own;
        this.#free.push(queries[i]);
      }
      if (parts[0] >= 0) this.#split++;
      this.#sum += ms;
      this.#count++;
      if (into) into.gpu = ms;
      queries.length = parts.length = 0;
      frame.into = null;
      this.#frames.push(frame);
    }
  }
  /** Average milliseconds per frame since the last call, or null if no answer has come. */
  take() {
    const mean = this.#count ? this.#sum / this.#count : null;
    this.#sum = this.#count = 0;
    return mean;
  }
  /** The same for each part, or null if no frame was timed in parts. */
  takeParts() {
    const means = this.#split ? Array.from(this.#parts, (ms) => ms / this.#split) : null;
    this.#parts.fill(0); this.#split = 0;
    return means;
  }
}
