const identityMatrix = () => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
]);

const multiplyMatrices = (a, b) => {
    const out = new Float32Array(16);
    for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
            for (let index = 0; index < 4; index++) {
                out[column * 4 + row] += a[index * 4 + row] * b[column * 4 + index];
            }
        }
    }
    return out;
};

const invertMatrix = matrix => {
    const rows = Array.from({length: 4}, (_, row) => [
        matrix[row], matrix[4 + row], matrix[8 + row], matrix[12 + row],
        row === 0 ? 1 : 0, row === 1 ? 1 : 0, row === 2 ? 1 : 0, row === 3 ? 1 : 0
    ]);
    for (let column = 0; column < 4; column++) {
        let pivot = column;
        for (let row = column + 1; row < 4; row++) {
            if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
        }
        if (Math.abs(rows[pivot][column]) < 1e-10) return null;
        [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
        const divisor = rows[column][column];
        for (let index = 0; index < 8; index++) rows[column][index] /= divisor;
        for (let row = 0; row < 4; row++) {
            if (row === column) continue;
            const factor = rows[row][column];
            for (let index = 0; index < 8; index++) rows[row][index] -= factor * rows[column][index];
        }
    }
    const inverse = new Float32Array(16);
    for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 4; column++) inverse[column * 4 + row] = rows[row][column + 4];
    }
    return inverse;
};

const createLocalMatrix = object => {
    const position = object.position || [0, 0, 0];
    const rotation = (object.rotation || [0, 0, 0]).map(value => value * Math.PI / 180);
    const scale = object.scale || [1, 1, 1];
    const [x, y, z] = rotation;
    const [sx, sy, sz] = scale;
    const cx = Math.cos(x), xx = Math.sin(x);
    const cy = Math.cos(y), yy = Math.sin(y);
    const cz = Math.cos(z), zz = Math.sin(z);
    return new Float32Array([
        cz * cy * sx, zz * cy * sx, -yy * sx, 0,
        (cz * yy * xx - zz * cx) * sy, (zz * yy * xx + cz * cx) * sy, cy * xx * sy, 0,
        (cz * yy * cx + zz * xx) * sz, (zz * yy * cx - cz * xx) * sz, cy * cx * sz, 0,
        position[0], position[1], position[2], 1
    ]);
};

const getWorldMatrix = (object, objects, visited = new Set()) => {
    if (!object || visited.has(object.id)) return identityMatrix();
    visited.add(object.id);
    const parent = objects.find(candidate => candidate.id === object.parentId && candidate.type === 'group');
    const local = createLocalMatrix(object);
    return parent ? multiplyMatrices(getWorldMatrix(parent, objects, visited), local) : local;
};

const transformPoint = (matrix, point, direction = false) => {
    const w = direction ? 0 : 1;
    const result = [
        matrix[0] * point[0] + matrix[4] * point[1] + matrix[8] * point[2] + matrix[12] * w,
        matrix[1] * point[0] + matrix[5] * point[1] + matrix[9] * point[2] + matrix[13] * w,
        matrix[2] * point[0] + matrix[6] * point[1] + matrix[10] * point[2] + matrix[14] * w
    ];
    if (direction) return result;
    const homogeneousW = matrix[3] * point[0] + matrix[7] * point[1] + matrix[11] * point[2] + matrix[15];
    if (Math.abs(homogeneousW) < 1e-10) return null;
    return result.map(value => value / homogeneousW);
};

const decomposeMatrix = matrix => {
    const position = [matrix[12], matrix[13], matrix[14]];
    const columns = [
        [matrix[0], matrix[1], matrix[2]],
        [matrix[4], matrix[5], matrix[6]],
        [matrix[8], matrix[9], matrix[10]]
    ];
    const scale = columns.map(column => Math.hypot(...column));
    if (scale.some(value => value < 1e-8)) return null;
    const normalized = columns.map((column, index) => column.map(value => value / scale[index]));
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    if (Math.abs(dot(normalized[0], normalized[1])) > 1e-5 ||
        Math.abs(dot(normalized[0], normalized[2])) > 1e-5 ||
        Math.abs(dot(normalized[1], normalized[2])) > 1e-5) return null;
    const determinant =
        normalized[0][0] * (normalized[1][1] * normalized[2][2] - normalized[1][2] * normalized[2][1]) -
        normalized[1][0] * (normalized[0][1] * normalized[2][2] - normalized[0][2] * normalized[2][1]) +
        normalized[2][0] * (normalized[0][1] * normalized[1][2] - normalized[0][2] * normalized[1][1]);
    if (determinant < 0) return null;
    const [r0, r1, r2] = normalized;
    const y = Math.asin(Math.max(-1, Math.min(1, -r0[2])));
    const x = Math.atan2(r1[2], r2[2]);
    const z = Math.atan2(r0[1], r0[0]);
    if (Math.abs(r0[2]) > .9999) {
        return {position, scale, rotation: [0, y * 180 / Math.PI, Math.atan2(-r1[0], r1[1]) * 180 / Math.PI]};
    }
    return {position, scale, rotation: [x * 180 / Math.PI, y * 180 / Math.PI, z * 180 / Math.PI]};
};

const reparentTransform = (object, nextParent, objects) => {
    const world = getWorldMatrix(object, objects);
    const parentWorld = nextParent ? getWorldMatrix(nextParent, objects) : identityMatrix();
    const inverseParent = invertMatrix(parentWorld);
    if (!inverseParent) return null;
    return decomposeMatrix(multiplyMatrices(inverseParent, world));
};

module.exports = {
    identityMatrix,
    multiplyMatrices,
    invertMatrix,
    createLocalMatrix,
    getWorldMatrix,
    transformPoint,
    decomposeMatrix,
    reparentTransform
};
