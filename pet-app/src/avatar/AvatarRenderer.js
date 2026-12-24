import { PartBatch } from './PartBatch.js';

const PART_VERTEX = `#version 300 es
layout(location = 0) in vec3 placed; layout(location = 1) in vec2 uv; uniform vec4 view; out vec2 texel; out float opacity;
void main() { texel = uv; opacity = placed.z; vec2 p = (placed.xy - view.xy) / view.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }`;
const PART_FRAGMENT = `#version 300 es
precision mediump float; in vec2 texel; in float opacity; uniform sampler2D image; out vec4 result;
void main() { result = texture(image, texel, -0.8) * opacity; }`;
const EDGE_VERTEX = `attribute vec2 position; varying vec2 texel;
void main() { texel = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0); }`;
// The sticker edge is grown from the finished silhouette, so no white line can appear between layers.
const EDGE_FRAGMENT = `precision mediump float; varying vec2 texel; uniform sampler2D image; uniform vec2 reach; uniform float flash;
void main() {
  vec4 colour = texture2D(image, texel);
  float edge = colour.a;
  if (edge < 0.99) {
    for (int i = 0; i < 20; i++) {
      float angle = float(i) * 0.3141593;
      vec2 way = vec2(cos(angle), sin(angle)) * reach;
      edge = max(edge, max(texture2D(image, texel + way).a, texture2D(image, texel + way * 0.55).a));
    }
  }
  gl_FragColor = mix(colour + vec4(edge * (1.0 - colour.a)), vec4(edge), flash);
}`;

/** Draws the worn parts back to front and adds one white sticker edge around the whole figure. */
export class AvatarRenderer {
  static CONTEXT = { premultipliedAlpha: true, alpha: true, antialias: false };

  constructor(canvas, view, edgeWidth) {
    this.canvas = canvas;
    this.view = view;
    this.edgeWidth = edgeWidth;
    this.gl = canvas.getContext('webgl2', AvatarRenderer.CONTEXT);
    const { gl } = this;
    this.part = this.link(PART_VERTEX, PART_FRAGMENT, ['view']);
    this.edge = this.link(EDGE_VERTEX, EDGE_FRAGMENT, ['reach', 'flash']);
    this.wholeCanvas = gl.createVertexArray();
    gl.bindVertexArray(this.wholeCanvas);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(this.edge.program, 'position');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.surface = gl.createTexture();
    this.resize(canvas.width, canvas.height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.surface, 0);
  }

  /** Drawing at the exact number of screen pixels avoids a second, blurring resize by the browser. */
  resize(width, height) {
    const { gl, canvas } = this;
    Object.assign(canvas, { width, height });
    gl.bindTexture(gl.TEXTURE_2D, this.surface);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  link(vertexSource, fragmentSource, uniforms) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return { program, ...Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(program, name)])) };
  }

  /** sheet is an ImageBitmap with premultiplied colours, holding all parts of one pose. */
  batch(sheet) {
    return new PartBatch(this.gl, sheet);
  }

  /** view is the part of the picture that fills the canvas; the white edge keeps its width whatever the view. flash whitens the whole silhouette, 0 to 1. */
  draw(batch, pieces, model, view = this.view, flash = 0) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    const figure = pieces.filter(({ loose }) => !loose);
    batch.place([...figure, ...pieces.filter(({ loose }) => loose)], model);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.part.program);
    gl.uniform4f(this.part.view, ...view);
    batch.draw(0, figure.length);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.useProgram(this.edge.program);
    gl.bindTexture(gl.TEXTURE_2D, this.surface);
    gl.uniform2f(this.edge.reach, this.edgeWidth / this.view[2], this.edgeWidth / this.view[3]);
    gl.uniform1f(this.edge.flash, flash);
    gl.bindVertexArray(this.wholeCanvas);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Loose things bring their own white edge, because they also pass in front of the figure and fade on their own.
    gl.enable(gl.BLEND);
    gl.useProgram(this.part.program);
    batch.draw(figure.length, pieces.length);
  }
}
