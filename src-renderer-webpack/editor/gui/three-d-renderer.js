const vertexShaderSource = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
uniform mat4 uViewProjection;
uniform mat4 uModel;
out vec3 vNormal;
void main() {
    gl_Position = uViewProjection * uModel * vec4(aPosition, 1.0);
    vNormal = transpose(inverse(mat3(uModel))) * aNormal;
}`;

const fragmentShaderSource = `#version 300 es
precision highp float;
in vec3 vNormal;
uniform vec3 uColor;
uniform vec3 uLightDirection;
uniform bool uUseLighting;
out vec4 outColor;
void main() {
    float diffuse = max(dot(normalize(vNormal), normalize(-uLightDirection)), 0.0);
    float light = uUseLighting ? 0.28 + diffuse * 0.72 : 1.0;
    outColor = vec4(uColor * light, 1.0);
}`;

const identity = () => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
]);

const multiply = (a, b) => {
    const out = new Float32Array(16);
    for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
            out[column * 4 + row] =
                a[row] * b[column * 4] +
                a[4 + row] * b[column * 4 + 1] +
                a[8 + row] * b[column * 4 + 2] +
                a[12 + row] * b[column * 4 + 3];
        }
    }
    return out;
};

const translation = (x, y, z) => {
    const matrix = identity();
    matrix[12] = x;
    matrix[13] = y;
    matrix[14] = z;
    return matrix;
};

const scaling = (x, y, z) => new Float32Array([
    x, 0, 0, 0,
    0, y, 0, 0,
    0, 0, z, 0,
    0, 0, 0, 1
]);

const rotationX = angle => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
};

const rotationY = angle => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
};

const rotationZ = angle => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
};

const perspective = (fov, aspect, near, far) => {
    const f = 1 / Math.tan(fov / 2);
    const range = 1 / (near - far);
    return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (near + far) * range, -1,
        0, 0, near * far * range * 2, 0
    ]);
};

const orthographic = (left, right, bottom, top, near, far) => new Float32Array([
    2 / (right - left), 0, 0, 0,
    0, 2 / (top - bottom), 0, 0,
    0, 0, -2 / (far - near), 0,
    -(right + left) / (right - left),
    -(top + bottom) / (top - bottom),
    -(far + near) / (far - near),
    1
]);

const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
];
const normalize = vector => {
    const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
    return vector.map(value => value / length);
};

const lookAt = (eye, target) => {
    const z = normalize(subtract(eye, target));
    const x = normalize(cross([0, 1, 0], z));
    const y = cross(z, x);
    return new Float32Array([
        x[0], y[0], z[0], 0,
        x[1], y[1], z[1], 0,
        x[2], y[2], z[2], 0,
        -dot(x, eye), -dot(y, eye), -dot(z, eye), 1
    ]);
};

const createShader = (gl, type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(message || 'Nie udało się skompilować shadera WebGL.');
    }
    return shader;
};

const createProgram = gl => {
    const program = gl.createProgram();
    gl.attachShader(program, createShader(gl, gl.VERTEX_SHADER, vertexShaderSource));
    gl.attachShader(program, createShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const message = gl.getProgramInfoLog(program);
        gl.deleteProgram(program);
        throw new Error(message || 'Nie udało się uruchomić programu WebGL.');
    }
    return {
        program,
        position: gl.getAttribLocation(program, 'aPosition'),
        normal: gl.getAttribLocation(program, 'aNormal'),
        viewProjection: gl.getUniformLocation(program, 'uViewProjection'),
        model: gl.getUniformLocation(program, 'uModel'),
        color: gl.getUniformLocation(program, 'uColor'),
        lightDirection: gl.getUniformLocation(program, 'uLightDirection'),
        useLighting: gl.getUniformLocation(program, 'uUseLighting')
    };
};

const createMesh = (gl, positions, normals, indices, mode = gl.TRIANGLES) => {
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);
    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);
    const indexBuffer = indices ? gl.createBuffer() : null;
    if (indexBuffer) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    }
    return {positionBuffer, normalBuffer, indexBuffer, count: indices ? indices.length : positions.length / 3, mode};
};

const createCube = () => {
    const positions = [], normals = [], indices = [];
    const faces = [
        {n:[0,0,1], v:[[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]]},
        {n:[0,0,-1], v:[[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]]},
        {n:[1,0,0], v:[[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]]},
        {n:[-1,0,0], v:[[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]]},
        {n:[0,1,0], v:[[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]]},
        {n:[0,-1,0], v:[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]]}
    ];
    faces.forEach((face, faceIndex) => {
        face.v.forEach(vertex => {
            positions.push(...vertex);
            normals.push(...face.n);
        });
        const offset = faceIndex * 4;
        indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    });
    return {positions, normals, indices};
};

const createPlane = () => ({
    positions: [-.5,0,-.5, .5,0,-.5, .5,0,.5, -.5,0,.5],
    normals: [0,1,0, 0,1,0, 0,1,0, 0,1,0],
    indices: [0,2,1, 0,3,2]
});

const createMovePlaneHandle = (firstAxis, secondAxis) => {
    const axisIndex = {x: 0, y: 1, z: 2};
    const positions = [];
    const normals = [];
    const corners = [[.23, .23], [.45, .23], [.45, .45], [.23, .45]];
    corners.forEach(([first, second]) => {
        const point = [0, 0, 0];
        point[axisIndex[firstAxis]] = first;
        point[axisIndex[secondAxis]] = second;
        positions.push(...point);
        normals.push(0, 1, 0);
    });
    return {positions, normals, indices: [0, 1, 2, 0, 2, 3]};
};

const createBoxOutline = (halfExtent = .5) => {
    const corners = [];
    for (let x = -1; x <= 1; x += 2) {
        for (let y = -1; y <= 1; y += 2) {
            for (let z = -1; z <= 1; z += 2) corners.push([x * halfExtent, y * halfExtent, z * halfExtent]);
        }
    }
    const positions = [];
    const normals = [];
    const edges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
    edges.forEach(([first, second]) => {
        positions.push(...corners[first], ...corners[second]);
        normals.push(0, 1, 0, 0, 1, 0);
    });
    return {positions, normals};
};

const createPlaneOutline = (halfExtent = .55) => ({
    positions: [
        -halfExtent, .012, -halfExtent, halfExtent, .012, -halfExtent,
        halfExtent, .012, -halfExtent, halfExtent, .012, halfExtent,
        halfExtent, .012, halfExtent, -halfExtent, .012, halfExtent,
        -halfExtent, .012, halfExtent, -halfExtent, .012, -halfExtent
    ],
    normals: Array(8).fill([0, 1, 0]).flat()
});

const createArrowhead = (axis, segments = 12) => {
    const positions = [];
    const normals = [];
    const indices = [];
    const axisIndex = {x: 0, y: 1, z: 2}[axis];
    const perpendicular = axisIndex === 0 ? [1, 2] : axisIndex === 1 ? [0, 2] : [0, 1];
    for (let index = 0; index < segments; index++) {
        const angle = index / segments * Math.PI * 2;
        const point = [0, 0, 0];
        point[axisIndex] = .82;
        point[perpendicular[0]] = Math.cos(angle) * .085;
        point[perpendicular[1]] = Math.sin(angle) * .085;
        positions.push(...point);
        normals.push(0, 1, 0);
    }
    const tip = [0, 0, 0];
    tip[axisIndex] = 1.08;
    positions.push(...tip);
    normals.push(0, 1, 0);
    for (let index = 0; index < segments; index++) {
        indices.push(index, (index + 1) % segments, segments);
    }
    return {positions, normals, indices};
};

const createRotationRing = (axis, segments = 64) => {
    const positions = [];
    const normals = [];
    for (let index = 0; index <= segments; index++) {
        const angle = index / segments * Math.PI * 2;
        const a = Math.cos(angle), b = Math.sin(angle);
        const point = axis === 'x' ? [0, a, b] : axis === 'y' ? [a, 0, b] : [a, b, 0];
        positions.push(...point);
        normals.push(0, 1, 0);
    }
    return {positions, normals};
};

const createSphere = (segments = 24, rings = 16) => {
    const positions = [], normals = [], indices = [];
    for (let ring = 0; ring <= rings; ring++) {
        const phi = ring * Math.PI / rings;
        for (let segment = 0; segment <= segments; segment++) {
            const theta = segment * Math.PI * 2 / segments;
            const x = Math.sin(phi) * Math.cos(theta);
            const y = Math.cos(phi);
            const z = Math.sin(phi) * Math.sin(theta);
            positions.push(x * .5, y * .5, z * .5);
            normals.push(x, y, z);
        }
    }
    for (let ring = 0; ring < rings; ring++) {
        for (let segment = 0; segment < segments; segment++) {
            const a = ring * (segments + 1) + segment;
            const b = a + segments + 1;
            indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    return {positions, normals, indices};
};

const hexToRgb = value => {
    const hex = /^#[0-9a-f]{6}$/i.test(value || '') ? value.slice(1) : '7777dd';
    return [
        parseInt(hex.slice(0, 2), 16) / 255,
        parseInt(hex.slice(2, 4), 16) / 255,
        parseInt(hex.slice(4, 6), 16) / 255
    ];
};

const localMatrix = object => {
    const position = object.position || [0, 0, 0];
    const rotation = (object.rotation || [0, 0, 0]).map(value => value * Math.PI / 180);
    const scale = object.scale || [1, 1, 1];
    let matrix = translation(position[0], position[1], position[2]);
    matrix = multiply(matrix, rotationZ(rotation[2]));
    matrix = multiply(matrix, rotationY(rotation[1]));
    matrix = multiply(matrix, rotationX(rotation[0]));
    return multiply(matrix, scaling(scale[0], scale[1], scale[2]));
};

const worldMatrix = (object, objects, visited = new Set()) => {
    if (!object || visited.has(object.id)) return identity();
    visited.add(object.id);
    const parent = objects.find(candidate => candidate.id === object.parentId && candidate.type === 'group');
    const local = localMatrix(object);
    return parent ? multiply(worldMatrix(parent, objects, visited), local) : local;
};

const transformPoint = (matrix, point, direction = false) => {
    const w = direction ? 0 : 1;
    const result = [
        matrix[0] * point[0] + matrix[4] * point[1] + matrix[8] * point[2] + matrix[12] * w,
        matrix[1] * point[0] + matrix[5] * point[1] + matrix[9] * point[2] + matrix[13] * w,
        matrix[2] * point[0] + matrix[6] * point[1] + matrix[10] * point[2] + matrix[14] * w
    ];
    return direction ? result : result.map(value => value / (matrix[3] * point[0] + matrix[7] * point[1] + matrix[11] * point[2] + matrix[15]));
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

const getWorldPosition = (object, objects) => transformPoint(worldMatrix(object, objects), [0, 0, 0]);

const modelMatrix = (object, objects) => worldMatrix(object, objects);

const raySphereDistance = (origin, direction, center, radius) => {
    const offset = subtract(origin, center);
    const a = dot(direction, direction);
    const b = dot(offset, direction);
    const c = dot(offset, offset) - radius * radius;
    const discriminant = b * b - a * c;
    if (a < 1e-12 || discriminant < 0) return Infinity;
    const root = Math.sqrt(discriminant);
    const near = (-b - root) / a;
    const far = (-b + root) / a;
    return near >= 0 ? near : far >= 0 ? far : Infinity;
};

const rotateVectorX = (vector, angle) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [vector[0], vector[1] * c - vector[2] * s, vector[1] * s + vector[2] * c];
};

const rotateVectorY = (vector, angle) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [vector[0] * c + vector[2] * s, vector[1], -vector[0] * s + vector[2] * c];
};

const rotateVectorZ = (vector, angle) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [vector[0] * c - vector[1] * s, vector[0] * s + vector[1] * c, vector[2]];
};

const worldRayToLocal = (origin, direction, object, objects) => {
    const inverse = invertMatrix(worldMatrix(object, objects));
    if (!inverse) return null;
    return {
        origin: transformPoint(inverse, origin),
        direction: transformPoint(inverse, direction, true)
    };
};

const rayBoxDistance = (origin, direction, minimum, maximum) => {
    let near = -Infinity;
    let far = Infinity;
    for (let axis = 0; axis < 3; axis++) {
        if (Math.abs(direction[axis]) < 1e-8) {
            if (origin[axis] < minimum[axis] || origin[axis] > maximum[axis]) return Infinity;
            continue;
        }
        let first = (minimum[axis] - origin[axis]) / direction[axis];
        let second = (maximum[axis] - origin[axis]) / direction[axis];
        if (first > second) [first, second] = [second, first];
        near = Math.max(near, first);
        far = Math.min(far, second);
        if (near > far) return Infinity;
    }
    return far < 0 ? Infinity : near >= 0 ? near : far;
};

const rayTriangleDistance = (origin, direction, a, b, c) => {
    const edgeA = subtract(b, a);
    const edgeB = subtract(c, a);
    const p = cross(direction, edgeB);
    const determinant = dot(edgeA, p);
    if (Math.abs(determinant) < 1e-8) return Infinity;
    const inverse = 1 / determinant;
    const offset = subtract(origin, a);
    const u = dot(offset, p) * inverse;
    if (u < 0 || u > 1) return Infinity;
    const q = cross(offset, edgeA);
    const v = dot(direction, q) * inverse;
    if (v < 0 || u + v > 1) return Infinity;
    const distance = dot(edgeB, q) * inverse;
    return distance >= 0 ? distance : Infinity;
};

const intersectObject = (origin, direction, object, objects) => {
    const ray = worldRayToLocal(origin, direction, object, objects);
    if (!ray) return Infinity;
    if (object.type === 'cube') {
        return rayBoxDistance(ray.origin, ray.direction, [-.5, -.5, -.5], [.5, .5, .5]);
    }
    if (object.type === 'plane') {
        if (Math.abs(ray.direction[1]) < 1e-8) return Infinity;
        const distance = -ray.origin[1] / ray.direction[1];
        if (distance < 0) return Infinity;
        const x = ray.origin[0] + ray.direction[0] * distance;
        const z = ray.origin[2] + ray.direction[2] * distance;
        return Math.abs(x) <= .5 && Math.abs(z) <= .5 ? distance : Infinity;
    }
    if (object.type === 'sphere') {
        return raySphereDistance(ray.origin, ray.direction, [0, 0, 0], .5);
    }
    if (object.type === 'mesh' && object.meshData) {
        const positions = object.meshData.positions;
        let nearest = Infinity;
        for (let index = 0; index < positions.length; index += 9) {
            const distance = rayTriangleDistance(
                ray.origin,
                ray.direction,
                positions.slice(index, index + 3),
                positions.slice(index + 3, index + 6),
                positions.slice(index + 6, index + 9)
            );
            if (distance < nearest) nearest = distance;
        }
        return nearest;
    }
    return Infinity;
};

export const createSceneRenderer = canvas => {
    const gl = canvas.getContext('webgl2', {antialias: true, alpha: false});
    if (!gl) throw new Error('Ta przeglądarka nie udostępnia WebGL 2. Włącz akcelerację sprzętową lub użyj innej przeglądarki.');
    const shader = createProgram(gl);
    const cubeData = createCube();
    const planeData = createPlane();
    const sphereData = createSphere();
    const meshes = {
        cube: createMesh(gl, cubeData.positions, cubeData.normals, cubeData.indices),
        plane: createMesh(gl, planeData.positions, planeData.normals, planeData.indices),
        sphere: createMesh(gl, sphereData.positions, sphereData.normals, sphereData.indices)
    };
    const rotationRings = {
        x: createMesh(gl, createRotationRing('x').positions, createRotationRing('x').normals, null, gl.LINE_STRIP),
        y: createMesh(gl, createRotationRing('y').positions, createRotationRing('y').normals, null, gl.LINE_STRIP),
        z: createMesh(gl, createRotationRing('z').positions, createRotationRing('z').normals, null, gl.LINE_STRIP)
    };
    const movePlaneHandles = {
        xy: createMesh(gl, ...Object.values(createMovePlaneHandle('x', 'y'))),
        xz: createMesh(gl, ...Object.values(createMovePlaneHandle('x', 'z'))),
        yz: createMesh(gl, ...Object.values(createMovePlaneHandle('y', 'z')))
    };
    const customMeshes = new Map();
    const gridPositions = [];
    const gridNormals = [];
    for (let line = -10; line <= 10; line++) {
        gridPositions.push(-10, 0, line, 10, 0, line, line, 0, -10, line, 0, 10);
        for (let point = 0; point < 4; point++) gridNormals.push(0, 1, 0);
    }
    const grid = createMesh(gl, gridPositions, gridNormals, null, gl.LINES);
    const gizmoAxes = {
        x: createMesh(gl, [0,0,0, 1,0,0], [0,1,0, 0,1,0], null, gl.LINES),
        y: createMesh(gl, [0,0,0, 0,1,0], [0,1,0, 0,1,0], null, gl.LINES),
        z: createMesh(gl, [0,0,0, 0,0,1], [0,1,0, 0,1,0], null, gl.LINES)
    };
    const arrowheads = {
        x: createMesh(gl, ...Object.values(createArrowhead('x'))),
        y: createMesh(gl, ...Object.values(createArrowhead('y'))),
        z: createMesh(gl, ...Object.values(createArrowhead('z')))
    };
    const selectionOutlines = {
        primitive: createMesh(gl, ...Object.values(createBoxOutline(.53)), null, gl.LINES),
        mesh: createMesh(gl, ...Object.values(createBoxOutline(.78)), null, gl.LINES),
        plane: createMesh(gl, ...Object.values(createPlaneOutline()), null, gl.LINES)
    };
    const axes = {
        x: createMesh(gl, [-10,.002,0, 10,.002,0], [0,1,0, 0,1,0], null, gl.LINES),
        z: createMesh(gl, [0,.002,-10, 0,.002,10], [0,1,0, 0,1,0], null, gl.LINES)
    };
    let objects = [];
    let yaw = Math.PI / 4;
    let pitch = .42;
    let distance = 7;
    let projectionMode = 'perspective';
    let gridVisible = true;
    let axesVisible = true;
    let target = [0, .5, 0];
    let animationFrame = 0;
    let disposed = false;
    let dragging = false;
    let lastPointer = null;
    let pointerMoved = false;
    let onSelect = null;
    let onTransformChange = null;
    let selectedId = '';
    let transformMode = 'move';
    let snapSettings = {move: .25, rotate: 15, scale: .1};
    let gizmoDrag = null;

    const getParentGroup = object => objects.find(candidate => candidate.id === object.parentId && candidate.type === 'group');
    const isObjectVisible = object => {
        if (!object) return false;
        const visited = new Set();
        let current = object;
        while (current && !visited.has(current.id)) {
            if (current.visible === false) return false;
            visited.add(current.id);
            current = getParentGroup(current);
        }
        return true;
    };
    const isObjectLocked = object => {
        const visited = new Set();
        let current = object;
        while (current && !visited.has(current.id)) {
            if (current.locked === true) return true;
            visited.add(current.id);
            current = getParentGroup(current);
        }
        return !object;
    };

    const drawMesh = (mesh, model, color, viewProjection, lighting = true) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
        gl.enableVertexAttribArray(shader.position);
        gl.vertexAttribPointer(shader.position, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
        gl.enableVertexAttribArray(shader.normal);
        gl.vertexAttribPointer(shader.normal, 3, gl.FLOAT, false, 0, 0);
        if (mesh.indexBuffer) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
        gl.uniformMatrix4fv(shader.viewProjection, false, viewProjection);
        gl.uniformMatrix4fv(shader.model, false, model);
        gl.uniform3fv(shader.color, color);
        gl.uniform3f(shader.lightDirection, -.45, -1, -.35);
        gl.uniform1i(shader.useLighting, lighting ? 1 : 0);
        if (mesh.indexBuffer) gl.drawElements(mesh.mode, mesh.count, gl.UNSIGNED_SHORT, 0);
        else gl.drawArrays(mesh.mode, 0, mesh.count);
    };

    const drawSelectedOutline = viewProjection => {
        const selected = objects.find(object => object.id === selectedId);
        if (!selected || !isObjectVisible(selected)) return;
        if (selected.type === 'group') {
            const descendants = objects.filter(object => {
                if (object.type === 'group' || !isObjectVisible(object)) return false;
                let parent = getParentGroup(object);
                const visited = new Set();
                while (parent && !visited.has(parent.id)) {
                    if (parent.id === selected.id) return true;
                    visited.add(parent.id);
                    parent = getParentGroup(parent);
                }
                return false;
            });
            if (!descendants.length) return;
            const bounds = descendants.map(object => {
                const position = getWorldPosition(object, objects);
                const matrix = worldMatrix(object, objects);
                const scale = [0, 1, 2].map(axis => Math.hypot(
                    matrix[axis * 4], matrix[axis * 4 + 1], matrix[axis * 4 + 2]
                ));
                const radius = Math.max(...scale) *
                    (object.type === 'plane' ? .75 : object.type === 'mesh' ? 1.3 : .9);
                return {position, radius};
            });
            const minimum = [0, 1, 2].map(axis => Math.min(...bounds.map(item => item.position[axis] - item.radius)));
            const maximum = [0, 1, 2].map(axis => Math.max(...bounds.map(item => item.position[axis] + item.radius)));
            const center = minimum.map((value, axis) => (value + maximum[axis]) * .5);
            const halfSize = minimum.map((value, axis) => Math.max(.02, (maximum[axis] - value) * .5));
            const model = multiply(
                translation(center[0], center[1], center[2]),
                scaling(halfSize[0] / .53, halfSize[1] / .53, halfSize[2] / .53)
            );
            drawMesh(selectionOutlines.primitive, model, [1, .76, .24], viewProjection, false);
            return;
        }
        const outline = selected.type === 'mesh'
            ? selectionOutlines.mesh
            : selected.type === 'plane'
                ? selectionOutlines.plane
                : selectionOutlines.primitive;
        drawMesh(outline, modelMatrix(selected, objects), [1, .76, .24], viewProjection, false);
    };

    const render = () => {
        if (disposed) return;
        const width = Math.max(1, Math.floor(canvas.clientWidth * window.devicePixelRatio));
        const height = Math.max(1, Math.floor(canvas.clientHeight * window.devicePixelRatio));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.clearColor(.075, .085, .11, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(shader.program);

    const getCameraState = (aspect) => {
        const horizontal = Math.cos(pitch) * distance;
        const eye = [
            target[0] + Math.cos(yaw) * horizontal,
            target[1] + Math.sin(pitch) * distance,
            target[2] + Math.sin(yaw) * horizontal
        ];
        const view = lookAt(eye, target);
        const halfHeight = distance * Math.tan(Math.PI / 8);
        const projection = projectionMode === 'orthographic'
            ? orthographic(
                -halfHeight * aspect,
                halfHeight * aspect,
                -halfHeight,
                halfHeight,
                .1,
                100
            )
            : perspective(Math.PI / 4, aspect, .1, 100);
        return {eye, viewProjection: multiply(projection, view)};
    };

    const projectPoint = (point, viewProjection, rect) => {
        const x = point[0], y = point[1], z = point[2];
        const clipX = viewProjection[0] * x + viewProjection[4] * y + viewProjection[8] * z + viewProjection[12];
        const clipY = viewProjection[1] * x + viewProjection[5] * y + viewProjection[9] * z + viewProjection[13];
        const clipW = viewProjection[3] * x + viewProjection[7] * y + viewProjection[11] * z + viewProjection[15];
        if (clipW <= 0) return null;
        return [
            rect.left + (clipX / clipW + 1) * .5 * rect.width,
            rect.top + (1 - clipY / clipW) * .5 * rect.height
        ];
    };

    const axisDefinitions = [
        {key: 'x', vector: [1, 0, 0], color: [1, .22, .2]},
        {key: 'y', vector: [0, 1, 0], color: [.25, .9, .35]},
        {key: 'z', vector: [0, 0, 1], color: [.25, .5, 1]}
    ];
    let axisSpace = 'global';
    const getGizmoAxes = selected => {
        if (axisSpace !== 'local' || !selected) return axisDefinitions;
        const matrix = worldMatrix(selected, objects);
        return axisDefinitions.map((axis, index) => ({
            ...axis,
            vector: normalize([matrix[index * 4], matrix[index * 4 + 1], matrix[index * 4 + 2]])
        }));
    };

    const drawTransformGizmo = (viewProjection) => {
        const selected = objects.find(object => object.id === selectedId);
        if (!selected || !isObjectVisible(selected) || isObjectLocked(selected)) return;
        const position = getWorldPosition(selected, objects);
        const size = Math.max(.65, Math.min(2.2, distance * .22));
        let model = translation(position[0], position[1], position[2]);
        if (axisSpace === 'local') {
            const world = worldMatrix(selected, objects);
            const basis = identity();
            for (let axis = 0; axis < 3; axis++) {
                const vector = normalize([world[axis * 4], world[axis * 4 + 1], world[axis * 4 + 2]]);
                basis[axis * 4] = vector[0];
                basis[axis * 4 + 1] = vector[1];
                basis[axis * 4 + 2] = vector[2];
            }
            model = multiply(model, basis);
        }
        model = multiply(model, scaling(size, size, size));
        if (transformMode === 'rotate') {
            getGizmoAxes(selected).forEach(axis => {
                drawMesh(rotationRings[axis.key], model, axis.color, viewProjection, false);
            });
        } else {
            if (transformMode === 'move') {
                drawMesh(movePlaneHandles.xy, model, [.9, .75, .25], viewProjection, false);
                drawMesh(movePlaneHandles.xz, model, [.25, .75, .9], viewProjection, false);
                drawMesh(movePlaneHandles.yz, model, [.8, .35, .85], viewProjection, false);
            } else if (transformMode === 'scale') {
                const centerHandle = multiply(model, scaling(.16, .16, .16));
                drawMesh(meshes.cube, centerHandle, [.92, .92, .95], viewProjection, false);
            }
            getGizmoAxes(selected).forEach(axis => {
                drawMesh(gizmoAxes[axis.key], model, axis.color, viewProjection, false);
                drawMesh(arrowheads[axis.key], model, axis.color, viewProjection, false);
            });
        }
    };

    const getAxisAtPointer = (clientX, clientY) => {
        const selected = objects.find(object => object.id === selectedId);
        if (!selected || !isObjectVisible(selected) || isObjectLocked(selected)) return null;
        const rect = canvas.getBoundingClientRect();
        const {viewProjection} = getCameraState(rect.width / rect.height);
        const selectedPosition = getWorldPosition(selected, objects);
        const origin = projectPoint(selectedPosition, viewProjection, rect);
        if (!origin) return null;
        const size = Math.max(.65, Math.min(2.2, distance * .22));
        let best = null;
        const axes = getGizmoAxes(selected);
        if (transformMode === 'rotate') {
            axes.forEach(axis => {
                let previous = null;
                for (let index = 0; index <= 64; index++) {
                    const angle = index / 64 * Math.PI * 2;
                    const a = Math.cos(angle) * size;
                    const b = Math.sin(angle) * size;
                    const reference = Math.abs(axis.vector[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
                    const ringU = normalize(cross(axis.vector, reference));
                    const ringV = normalize(cross(axis.vector, ringU));
                    const offset = ringU.map((value, component) =>
                        value * a + ringV[component] * b
                    );
                    const point = projectPoint([
                        selectedPosition[0] + offset[0],
                        selectedPosition[1] + offset[1],
                        selectedPosition[2] + offset[2]
                    ], viewProjection, rect);
                    if (previous && point) {
                        const dx = point[0] - previous[0];
                        const dy = point[1] - previous[1];
                        const lengthSquared = dx * dx + dy * dy;
                        if (lengthSquared > 0) {
                            const t = Math.max(0, Math.min(1,
                                ((clientX - previous[0]) * dx + (clientY - previous[1]) * dy) / lengthSquared
                            ));
                            const distanceToRing = Math.hypot(
                                clientX - previous[0] - t * dx,
                                clientY - previous[1] - t * dy
                            );
                            if (distanceToRing < 10 && (!best || distanceToRing < best.distance)) {
                                best = {axis, center: origin, distance: distanceToRing, dx, dy, lengthSquared};
                            }
                        }
                    }
                    previous = point;
                }
            });
            return best;
        }
        if (transformMode === 'scale' && Math.hypot(clientX - origin[0], clientY - origin[1]) < 10) {
            return {mode: 'uniform-scale'};
        }
        if (transformMode === 'move') {
            const planeDefinitions = [
                {key: 'xy', first: 'x', second: 'y'},
                {key: 'xz', first: 'x', second: 'z'},
                {key: 'yz', first: 'y', second: 'z'}
            ];
            const containsPoint = (polygon, x, y) => {
                let inside = false;
                for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
                    const a = polygon[index], b = polygon[previous];
                    const crosses = (a[1] > y) !== (b[1] > y) &&
                        x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0];
                    if (crosses) inside = !inside;
                }
                return inside;
            };
            for (const plane of planeDefinitions) {
                const axisA = axes.find(axis => axis.key === plane.first);
                const axisB = axes.find(axis => axis.key === plane.second);
                const pointAt = (a, b) => projectPoint([
                    selectedPosition[0] + axisA.vector[0] * a * size + axisB.vector[0] * b * size,
                    selectedPosition[1] + axisA.vector[1] * a * size + axisB.vector[1] * b * size,
                    selectedPosition[2] + axisA.vector[2] * a * size + axisB.vector[2] * b * size
                ], viewProjection, rect);
                const polygon = [
                    pointAt(.23, .23), pointAt(.45, .23),
                    pointAt(.45, .45), pointAt(.23, .45)
                ];
                if (polygon.every(Boolean) && containsPoint(polygon, clientX, clientY)) {
                    const endA = projectPoint([
                        selectedPosition[0] + axisA.vector[0] * size,
                        selectedPosition[1] + axisA.vector[1] * size,
                        selectedPosition[2] + axisA.vector[2] * size
                    ], viewProjection, rect);
                    const endB = projectPoint([
                        selectedPosition[0] + axisB.vector[0] * size,
                        selectedPosition[1] + axisB.vector[1] * size,
                        selectedPosition[2] + axisB.vector[2] * size
                    ], viewProjection, rect);
                    if (!endA || !endB) continue;
                    return {
                        mode: 'plane',
                        axes: [axisA, axisB],
                        screenA: [endA[0] - origin[0], endA[1] - origin[1]],
                        screenB: [endB[0] - origin[0], endB[1] - origin[1]],
                        size
                    };
                }
            }
        }
        axes.forEach(axis => {
            const endpointWorld = [
                selectedPosition[0] + axis.vector[0] * size,
                selectedPosition[1] + axis.vector[1] * size,
                selectedPosition[2] + axis.vector[2] * size
            ];
            const endpoint = projectPoint(endpointWorld, viewProjection, rect);
            if (!endpoint) return;
            const dx = endpoint[0] - origin[0], dy = endpoint[1] - origin[1];
            const lengthSquared = dx * dx + dy * dy;
            if (lengthSquared < 25) return;
            const t = Math.max(0, Math.min(1, ((clientX - origin[0]) * dx + (clientY - origin[1]) * dy) / lengthSquared));
            const distanceToAxis = Math.hypot(clientX - origin[0] - t * dx, clientY - origin[1] - t * dy);
            if (t > .12 && distanceToAxis < 11 && (!best || distanceToAxis < best.distance)) {
                best = {axis, origin, endpoint, distance: distanceToAxis, dx, dy, lengthSquared};
            }
        });
        return best;
    };

        const {viewProjection} = getCameraState(width / height);

        if (gridVisible) drawMesh(grid, identity(), [.22, .25, .31], viewProjection, false);
        if (axesVisible) {
            drawMesh(axes.x, identity(), [.72, .28, .27], viewProjection, false);
            drawMesh(axes.z, identity(), [.28, .48, .82], viewProjection, false);
        }

        objects.forEach(object => {
            if (!isObjectVisible(object) || object.type === 'group') return;
            const mesh = object.type === 'mesh' ? customMeshes.get(object.id) : meshes[object.type];
            if (mesh) drawMesh(mesh, modelMatrix(object, objects), hexToRgb(object.color), viewProjection, true);
        });
        drawSelectedOutline(viewProjection);
        drawTransformGizmo(viewProjection);
        animationFrame = window.requestAnimationFrame(render);
    };

    const pickObject = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
        const horizontal = Math.cos(pitch) * distance;
        const eye = [
            target[0] + Math.cos(yaw) * horizontal,
            target[1] + Math.sin(pitch) * distance,
            target[2] + Math.sin(yaw) * horizontal
        ];
        const forward = normalize(subtract(target, eye));
        const right = normalize(cross(forward, [0, 1, 0]));
        const up = normalize(cross(right, forward));
        const tangent = Math.tan(Math.PI / 8);
        const rayOrigin = projectionMode === 'orthographic'
            ? [
                eye[0] + right[0] * ndcX * tangent * distance * rect.width / rect.height + up[0] * ndcY * tangent * distance,
                eye[1] + right[1] * ndcX * tangent * distance * rect.width / rect.height + up[1] * ndcY * tangent * distance,
                eye[2] + right[2] * ndcX * tangent * distance * rect.width / rect.height + up[2] * ndcY * tangent * distance
            ]
            : eye;
        const direction = projectionMode === 'orthographic' ? forward : normalize([
            forward[0] + right[0] * ndcX * tangent * rect.width / rect.height + up[0] * ndcY * tangent,
            forward[1] + right[1] * ndcX * tangent * rect.width / rect.height + up[1] * ndcY * tangent,
            forward[2] + right[2] * ndcX * tangent * rect.width / rect.height + up[2] * ndcY * tangent
        ]);
        let nearest = null;
        let nearestDistance = Infinity;
        objects.forEach(object => {
            if (!isObjectVisible(object) || object.type === 'group') return;
            const hitDistance = intersectObject(rayOrigin, direction, object, objects);
            if (hitDistance < nearestDistance) {
                nearest = object;
                nearestDistance = hitDistance;
            }
        });
        if (nearest && typeof onSelect === 'function') onSelect(nearest.id);
    };

    const pointerDown = event => {
        canvas.focus();
        if (event.button === 1 || event.button === 2 || event.shiftKey) {
            dragging = true;
            pointerMoved = false;
            lastPointer = [event.clientX, event.clientY];
            gizmoDrag = {mode: 'pan'};
            canvas.setPointerCapture(event.pointerId);
            return;
        }
        const axisHit = transformMode === 'move' || transformMode === 'rotate' || transformMode === 'scale'
            ? getAxisAtPointer(event.clientX, event.clientY)
            : null;
        if (axisHit) {
            const selected = objects.find(object => object.id === selectedId);
            gizmoDrag = {
                id: selected.id,
                axis: axisHit.axis || null,
                planeAxes: axisHit.axes || null,
                planeScreenA: axisHit.screenA || null,
                planeScreenB: axisHit.screenB || null,
                planeSize: axisHit.size || null,
                startX: event.clientX,
                startY: event.clientY,
                startValue: [...selected[transformMode === 'move' ? 'position' : transformMode === 'rotate' ? 'rotation' : 'scale']],
                screenX: axisHit.dx,
                screenY: axisHit.dy,
                screenLengthSquared: axisHit.lengthSquared,
                center: axisHit.center,
                mode: axisHit.mode || transformMode,
                distance,
                previousAngle: transformMode === 'rotate'
                    ? Math.atan2(event.clientY - axisHit.center[1], event.clientX - axisHit.center[0])
                    : 0,
                accumulatedAngle: 0
            };
            dragging = true;
            pointerMoved = true;
            canvas.setPointerCapture(event.pointerId);
            return;
        }
        dragging = true;
        pointerMoved = false;
        lastPointer = [event.clientX, event.clientY];
        canvas.setPointerCapture(event.pointerId);
    };
    const pointerMove = event => {
        if (!dragging) return;
        if (gizmoDrag && gizmoDrag.mode === 'pan') {
            if (!lastPointer) return;
            const dx = event.clientX - lastPointer[0];
            const dy = event.clientY - lastPointer[1];
            const horizontal = Math.cos(pitch) * distance;
            const eye = [
                target[0] + Math.cos(yaw) * horizontal,
                target[1] + Math.sin(pitch) * distance,
                target[2] + Math.sin(yaw) * horizontal
            ];
            const forward = normalize(subtract(target, eye));
            const right = normalize(cross(forward, [0, 1, 0]));
            const up = normalize(cross(right, forward));
            const worldPerPixel = (2 * distance * Math.tan(Math.PI / 8)) / Math.max(1, canvas.clientHeight);
            target = [
                target[0] - right[0] * dx * worldPerPixel + up[0] * dy * worldPerPixel,
                target[1] - right[1] * dx * worldPerPixel + up[1] * dy * worldPerPixel,
                target[2] - right[2] * dx * worldPerPixel + up[2] * dy * worldPerPixel
            ];
            lastPointer = [event.clientX, event.clientY];
            if (Math.abs(dx) + Math.abs(dy) > 2) pointerMoved = true;
            return;
        }
        if (gizmoDrag) {
            const drag = gizmoDrag;
            const deltaX = event.clientX - drag.startX;
            const deltaY = event.clientY - drag.startY;
            const next = [...drag.startValue];
            if (drag.mode === 'uniform-scale') {
                const factor = Math.max(.01, 1 - deltaY * .01);
                for (let axis = 0; axis < 3; axis++) {
                    next[axis] = Math.max(.01, drag.startValue[axis] * factor);
                    if (event.shiftKey && snapSettings.scale > 0) {
                        next[axis] = Math.max(.01, Math.round(next[axis] / snapSettings.scale) * snapSettings.scale);
                    }
                }
                if (typeof onTransformChange === 'function') onTransformChange(drag.id, 'scale', next);
                return;
            }
            if (drag.mode === 'plane') {
                const [axisA, axisB] = drag.planeAxes;
                const [ax, ay] = drag.planeScreenA;
                const [bx, by] = drag.planeScreenB;
                const determinant = ax * by - bx * ay;
                if (Math.abs(determinant) < 1e-5) return;
                const amountA = ((deltaX * by - deltaY * bx) / determinant) * drag.planeSize;
                const amountB = ((deltaY * ax - deltaX * ay) / determinant) * drag.planeSize;
                const selected = objects.find(object => object.id === drag.id);
                const parent = selected && getParentGroup(selected);
                const parentInverse = parent ? invertMatrix(worldMatrix(parent, objects)) : identity();
                const localTransform = selected ? localMatrix(selected) : identity();
                const toParentAxis = axis => axisSpace === 'local'
                    ? normalize([
                        localTransform[({x: 0, y: 1, z: 2})[axis.key] * 4],
                        localTransform[({x: 0, y: 1, z: 2})[axis.key] * 4 + 1],
                        localTransform[({x: 0, y: 1, z: 2})[axis.key] * 4 + 2]
                    ])
                    : parentInverse
                        ? transformPoint(parentInverse, axis.vector, true)
                        : [...axis.vector];
                const localA = toParentAxis(axisA), localB = toParentAxis(axisB);
                for (let axis = 0; axis < 3; axis++) {
                    next[axis] = drag.startValue[axis] + localA[axis] * amountA + localB[axis] * amountB;
                    if (event.shiftKey && snapSettings.move > 0) next[axis] = Math.round(next[axis] / snapSettings.move) * snapSettings.move;
                }
                if (typeof onTransformChange === 'function') onTransformChange(drag.id, 'position', next);
                return;
            }
            const pixelDelta = (deltaX * drag.screenX + deltaY * drag.screenY) / Math.sqrt(drag.screenLengthSquared);
            const axisIndex = drag.axis.key === 'x' ? 0 : drag.axis.key === 'y' ? 1 : 2;
            const selected = objects.find(object => object.id === drag.id);
            const parent = selected && getParentGroup(selected);
            const parentInverse = parent ? invertMatrix(worldMatrix(parent, objects)) : identity();
            const localTransform = selected ? localMatrix(selected) : identity();
            const parentAxis = axisSpace === 'local' && selected
                ? normalize([
                    localTransform[axisIndex * 4],
                    localTransform[axisIndex * 4 + 1],
                    localTransform[axisIndex * 4 + 2]
                ])
                : parentInverse
                    ? transformPoint(parentInverse, drag.axis.vector, true)
                    : [...drag.axis.vector];
            if (drag.mode === 'move') {
                const projectedPixelsPerUnit = Math.sqrt(drag.screenLengthSquared) /
                    Math.max(.65, Math.min(2.2, drag.distance * .22));
                const amount = pixelDelta / Math.max(.001, projectedPixelsPerUnit);
                for (let axis = 0; axis < 3; axis++) {
                    next[axis] = drag.startValue[axis] + parentAxis[axis] * amount;
                    if (event.shiftKey && snapSettings.move > 0) next[axis] = Math.round(next[axis] / snapSettings.move) * snapSettings.move;
                }
            } else if (drag.mode === 'rotate') {
                const currentAngle = Math.atan2(
                    event.clientY - drag.center[1],
                    event.clientX - drag.center[0]
                );
                let angleDelta = currentAngle - drag.previousAngle;
                if (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
                if (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
                drag.accumulatedAngle += angleDelta;
                drag.previousAngle = currentAngle;
                const degrees = drag.accumulatedAngle * 180 / Math.PI;
                const selectedInverse = selected ? invertMatrix(worldMatrix(selected, objects)) : null;
                const rotationAxis = selectedInverse
                    ? normalize(transformPoint(selectedInverse, drag.axis.vector, true))
                    : parentAxis;
                for (let axis = 0; axis < 3; axis++) {
                    const delta = axisSpace === 'local' ? (axis === axisIndex ? degrees : 0) : rotationAxis[axis] * degrees;
                    next[axis] = drag.startValue[axis] + delta;
                    if (event.shiftKey && snapSettings.rotate > 0) next[axis] = Math.round(next[axis] / snapSettings.rotate) * snapSettings.rotate;
                }
            } else {
                next[axisIndex] = Math.max(.01, next[axisIndex] + pixelDelta * .02);
                if (event.shiftKey && snapSettings.scale > 0) next[axisIndex] = Math.max(.01, Math.round(next[axisIndex] / snapSettings.scale) * snapSettings.scale);
            }
            if (typeof onTransformChange === 'function') {
                onTransformChange(drag.id, drag.mode === 'move' ? 'position' : drag.mode === 'rotate' ? 'rotation' : 'scale', next);
            }
            return;
        }
        if (!lastPointer) return;
        const dx = event.clientX - lastPointer[0];
        const dy = event.clientY - lastPointer[1];
        if (Math.abs(dx) + Math.abs(dy) > 3) pointerMoved = true;
        yaw += dx * .008;
        pitch = Math.max(-1.35, Math.min(1.35, pitch + dy * .008));
        lastPointer = [event.clientX, event.clientY];
    };
    const pointerUp = event => {
        if (!gizmoDrag && dragging && !pointerMoved) pickObject(event.clientX, event.clientY);
        gizmoDrag = null;
        dragging = false;
        lastPointer = null;
    };
    const wheel = event => {
        event.preventDefault();
        distance = Math.max(2, Math.min(30, distance * Math.exp(event.deltaY * .001)));
    };
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    canvas.addEventListener('wheel', wheel, {passive: false});
    canvas.addEventListener('contextmenu', event => event.preventDefault());

    render();
    return {
        setObjects(nextObjects) {
            objects = Array.isArray(nextObjects) ? nextObjects : [];
            const activeMeshIds = new Set();
            objects.forEach(object => {
                if (object.type !== 'mesh' || !object.meshData) return;
                activeMeshIds.add(object.id);
                if (!customMeshes.has(object.id)) {
                    customMeshes.set(object.id, createMesh(gl, object.meshData.positions, object.meshData.normals, null));
                }
            });
            for (const [id, mesh] of customMeshes) {
                if (activeMeshIds.has(id)) continue;
                gl.deleteBuffer(mesh.positionBuffer);
                gl.deleteBuffer(mesh.normalBuffer);
                customMeshes.delete(id);
            }
        },
        setOnSelect(callback) {
            onSelect = typeof callback === 'function' ? callback : null;
        },
        setOnTransformChange(callback) {
            onTransformChange = typeof callback === 'function' ? callback : null;
        },
        setSelectedId(id) {
            selectedId = id || '';
        },
        setTransformMode(mode) {
            if (['move', 'rotate', 'scale'].includes(mode)) transformMode = mode;
        },
        setAxisSpace(space) {
            if (space === 'local' || space === 'global') axisSpace = space;
        },
        setSnapSettings(settings) {
            ['move', 'rotate', 'scale'].forEach(property => {
                const value = Number(settings && settings[property]);
                if (Number.isFinite(value)) snapSettings[property] = Math.max(0, Math.min(1000, value));
            });
        },
        setProjectionMode(mode) {
            if (mode === 'perspective' || mode === 'orthographic') projectionMode = mode;
        },
        setGridVisible(visible) {
            gridVisible = visible === true;
        },
        setAxesVisible(visible) {
            axesVisible = visible === true;
        },
        setCameraView(view) {
            const views = {
                perspective: [Math.PI / 4, .42],
                front: [Math.PI / 2, 0],
                back: [-Math.PI / 2, 0],
                right: [0, 0],
                left: [Math.PI, 0],
                top: [0, 1.35],
                bottom: [0, -1.35]
            };
            if (!views[view]) return;
            [yaw, pitch] = views[view];
        },
        focusSelected() {
            const selected = objects.find(object => object.id === selectedId);
            if (!selected || !isObjectVisible(selected)) return false;
            if (selected.type === 'group') {
                const descendants = objects.filter(object => {
                    if (object.type === 'group' || !isObjectVisible(object)) return false;
                    let parent = getParentGroup(object);
                    const visited = new Set();
                    while (parent && !visited.has(parent.id)) {
                        if (parent.id === selected.id) return true;
                        visited.add(parent.id);
                        parent = getParentGroup(parent);
                    }
                    return false;
                });
                if (descendants.length) {
                    const bounds = descendants.map(object => {
                        const position = getWorldPosition(object, objects);
                        const matrix = worldMatrix(object, objects);
                        const scale = [0, 1, 2].map(axis => Math.hypot(
                            matrix[axis * 4], matrix[axis * 4 + 1], matrix[axis * 4 + 2]
                        ));
                        const radius = Math.max(...scale) *
                            (object.type === 'plane' ? .75 : object.type === 'mesh' ? 1.3 : .9);
                        return {position, radius};
                    });
                    const minimum = [0, 1, 2].map(axis => Math.min(...bounds.map(item => item.position[axis] - item.radius)));
                    const maximum = [0, 1, 2].map(axis => Math.max(...bounds.map(item => item.position[axis] + item.radius)));
                    target = minimum.map((value, axis) => (value + maximum[axis]) * .5);
                    const radius = Math.max(...bounds.map(item => Math.hypot(
                        item.position[0] - target[0],
                        item.position[1] - target[1],
                        item.position[2] - target[2]
                    ) + item.radius));
                    distance = Math.max(3, Math.min(30, radius * 3.2));
                    return true;
                }
            }
            target = getWorldPosition(selected, objects);
            const matrix = worldMatrix(selected, objects);
            const scale = [0, 1, 2].map(axis => Math.hypot(
                matrix[axis * 4], matrix[axis * 4 + 1], matrix[axis * 4 + 2]
            ));
            const radius = Math.max(...scale) *
                (selected.type === 'plane' ? .75 : selected.type === 'mesh' ? 1.3 : .9);
            distance = Math.max(2.5, Math.min(30, radius * 3.2));
            return true;
        },
        frameScene() {
            const visible = objects.filter(object => isObjectVisible(object) && object.type !== 'group');
            if (!visible.length) {
                this.resetCamera();
                return false;
            }
            const bounds = visible.map(object => {
                const position = getWorldPosition(object, objects);
                const matrix = worldMatrix(object, objects);
                const scale = [0, 1, 2].map(axis => Math.hypot(
                    matrix[axis * 4], matrix[axis * 4 + 1], matrix[axis * 4 + 2]
                ));
                const radius = Math.max(...scale) *
                    (object.type === 'plane' ? .75 : object.type === 'mesh' ? 1.3 : .9);
                return {position, radius};
            });
            const minimum = [0, 1, 2].map(axis => Math.min(...bounds.map(item => item.position[axis] - item.radius)));
            const maximum = [0, 1, 2].map(axis => Math.max(...bounds.map(item => item.position[axis] + item.radius)));
            target = minimum.map((value, axis) => (value + maximum[axis]) * .5);
            const radius = Math.max(...bounds.map(item => Math.hypot(
                item.position[0] - target[0],
                item.position[1] - target[1],
                item.position[2] - target[2]
            ) + item.radius));
            distance = Math.max(3, Math.min(30, radius * 3.2));
            return true;
        },
        resetCamera() {
            yaw = Math.PI / 4;
            pitch = .42;
            distance = 7;
            target = [0, .5, 0];
        },
        dispose() {
            disposed = true;
            window.cancelAnimationFrame(animationFrame);
            canvas.removeEventListener('pointerdown', pointerDown);
            canvas.removeEventListener('pointermove', pointerMove);
            canvas.removeEventListener('pointerup', pointerUp);
            canvas.removeEventListener('pointercancel', pointerUp);
            canvas.removeEventListener('wheel', wheel);
            Object.values(meshes).forEach(mesh => {
                gl.deleteBuffer(mesh.positionBuffer);
                gl.deleteBuffer(mesh.normalBuffer);
                gl.deleteBuffer(mesh.indexBuffer);
            });
            customMeshes.forEach(mesh => {
                gl.deleteBuffer(mesh.positionBuffer);
                gl.deleteBuffer(mesh.normalBuffer);
            });
            customMeshes.clear();
            [grid, axes.x, axes.z, gizmoAxes.x, gizmoAxes.y, gizmoAxes.z,
                arrowheads.x, arrowheads.y, arrowheads.z,
                selectionOutlines.primitive, selectionOutlines.mesh, selectionOutlines.plane,
                rotationRings.x, rotationRings.y, rotationRings.z,
                movePlaneHandles.xy, movePlaneHandles.xz, movePlaneHandles.yz].forEach(mesh => {
                gl.deleteBuffer(mesh.positionBuffer);
                gl.deleteBuffer(mesh.normalBuffer);
                gl.deleteBuffer(mesh.indexBuffer);
            });
            gl.deleteProgram(shader.program);
        }
    };
};
