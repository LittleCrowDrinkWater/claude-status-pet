import { PartMesh } from './PartMesh.js';

const VERTEX_FLOATS = 3;

/**
 * All parts of one pose on one sheet, sent to the graphics card in a single go.
 * One call per part would cost several times more processor time than working out where the parts are.
 */
export class PartBatch {
  /** sheet is an ImageBitmap with premultiplied colours. */
  constructor(gl, sheet) {
    this.gl = gl;
    this.size = [sheet.width, sheet.height];
    this.meshes = new Map();
    this.order = [];
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    // Coarser levels would mix neighbouring parts, which lie 16 pixels apart.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 3);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.shape = gl.createVertexArray();
    this.placed = gl.createBuffer();
    this.uv = gl.createBuffer();
    gl.bindVertexArray(this.shape);
    this.attribute(0, this.placed, VERTEX_FLOATS);
    this.attribute(1, this.uv, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bindVertexArray(null);
  }

  attribute(location, buffer, floats) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, floats, gl.FLOAT, false, 0, 0);
  }

  add(name, part, cell) {
    this.meshes.set(name, new PartMesh(part, cell, this.size));
  }

  /** Puts the pieces where the model wants them and leaves them ready to draw, back to front. */
  place(pieces, model) {
    const { gl } = this;
    if (pieces.length !== this.order.length || pieces.some(({ part }, i) => part !== this.order[i])) this.arrange(pieces);
    let cursor = 0;
    for (const { part, binding, opacity = 1 } of pieces) {
      const mesh = this.meshes.get(part);
      model.deform(mesh, binding);
      const { positions } = mesh;
      for (let i = 0; i < positions.length; i += 2) {
        this.vertices[cursor] = positions[i];
        this.vertices[cursor + 1] = positions[i + 1];
        this.vertices[cursor + 2] = opacity;
        cursor += VERTEX_FLOATS;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.placed);
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices, gl.DYNAMIC_DRAW);
  }

  /** Only needed when other parts are shown than in the frame before. */
  arrange(pieces) {
    const { gl } = this;
    this.order = pieces.map(({ part }) => part);
    const meshes = this.order.map((name) => this.meshes.get(name));
    const total = (key) => meshes.reduce((sum, mesh) => sum + mesh[key].length, 0);
    const uv = new Float32Array(total('uv'));
    const indices = new Uint16Array(total('indices'));
    this.vertices = new Float32Array((uv.length / 2) * VERTEX_FLOATS);
    /** Where the indices of each piece begin, and the end of the last. */
    this.starts = [0];
    let corner = 0;
    let index = 0;
    for (const mesh of meshes) {
      uv.set(mesh.uv, corner * 2);
      for (const own of mesh.indices) indices[index++] = own + corner;
      corner += mesh.uv.length / 2;
      this.starts.push(index);
    }
    gl.bindVertexArray(this.shape);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uv);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  /** Draws the placed pieces from one position in their order up to, not including, another. */
  draw(from, to) {
    if (from === to) return;
    const { gl, starts } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.bindVertexArray(this.shape);
    gl.drawElements(gl.TRIANGLES, starts[to] - starts[from], gl.UNSIGNED_SHORT, starts[from] * Uint16Array.BYTES_PER_ELEMENT);
  }
}
