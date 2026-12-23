/** Grid mesh over one part of a sheet. Positions are in master-illustration pixels. */
export class PartMesh {
  constructor(part, cell, [sheetWidth, sheetHeight]) {
    const [left, top, width, height] = part.sheet;
    const columns = Math.max(2, Math.ceil(part.w / cell));
    const rows = Math.max(2, Math.ceil(part.h / cell));
    this.rest = new Float32Array((columns + 1) * (rows + 1) * 2);
    this.uv = new Float32Array(this.rest.length);
    this.positions = new Float32Array(this.rest.length);
    let cursor = 0;
    for (let row = 0; row <= rows; row += 1) {
      for (let column = 0; column <= columns; column += 1) {
        this.uv[cursor] = (left + (width * column) / columns) / sheetWidth;
        this.uv[cursor + 1] = (top + (height * row) / rows) / sheetHeight;
        this.rest[cursor] = part.x + (part.w * column) / columns;
        this.rest[cursor + 1] = part.y + (part.h * row) / rows;
        cursor += 2;
      }
    }
    const indices = [];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const corner = row * (columns + 1) + column;
        indices.push(corner, corner + 1, corner + columns + 1, corner + 1, corner + columns + 2, corner + columns + 1);
      }
    }
    this.indices = new Uint16Array(indices);
  }
}
