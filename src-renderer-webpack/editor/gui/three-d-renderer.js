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

const modelMatrix = object => {
    const position = object.position || [0, 0, 0];
    const rotation = (object.rotation || [0, 0, 0]).map(value => value * Math.PI / 180);
    const scale = object.scale || [1, 1, 1];
    let matrix = translation(position[0], position[1], position[2]);
    matrix = multiply(matrix, rotationZ(rotation[2]));
    matrix = multiply(matrix, rotationY(rotation[1]));
    matrix = multiply(matrix, rotationX(rotation[0]));
    return multiply(matrix, scaling(scale[0], scale[1], scale[2]));
};

const raySphereDistance = (origin, direction, center, radius) => {
    const offset = subtract(origin, center);
    const b = dot(offset, direction);
    const c = dot(offset, offset) - radius * radius;
    const discriminant = b * b - c;
    if (discriminant < 0) return Infinity;
    const near = -b - Math.sqrt(discriminant);
    const far = -b + Math.sqrt(discriminant);
    return near >= 0 ? near : far >= 0 ? far : Infinity;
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
    const gridPositions = [];
    const gridNormals = [];
    for (let line = -10; line <= 10; line++) {
        gridPositions.push(-10, 0, line, 10, 0, line, line, 0, -10, line, 0, 10);
        for (let point = 0; point < 4; point++) gridNormals.push(0, 1, 0);
    }
    const grid = createMesh(gl, gridPositions, gridNormals, null, gl.LINES);
    const axes = {
        x: createMesh(gl, [-10,.002,0, 10,.002,0], [0,1,0, 0,1,0], null, gl.LINES),
        z: createMesh(gl, [0,.002,-10, 0,.002,10], [0,1,0, 0,1,0], null, gl.LINES)
    };
    let objects = [];
    let yaw = Math.PI / 4;
    let pitch = .42;
    let distance = 7;
    let target = [0, .5, 0];
    let animationFrame = 0;
    let disposed = false;
    let dragging = false;
    let lastPointer = null;
    let pointerMoved = false;
    let onSelect = null;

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

        const horizontal = Math.cos(pitch) * distance;
        const eye = [
            target[0] + Math.cos(yaw) * horizontal,
            target[1] + Math.sin(pitch) * distance,
            target[2] + Math.sin(yaw) * horizontal
        ];
        const view = lookAt(eye, target);
        const projection = perspective(Math.PI / 4, width / height, .1, 100);
        const viewProjection = multiply(projection, view);

        drawMesh(grid, identity(), [.22, .25, .31], viewProjection, false);
        drawMesh(axes.x, identity(), [.72, .28, .27], viewProjection, false);
        drawMesh(axes.z, identity(), [.28, .48, .82], viewProjection, false);

        objects.forEach(object => {
            const mesh = meshes[object.type] || meshes.cube;
            drawMesh(mesh, modelMatrix(object), hexToRgb(object.color), viewProjection, true);
        });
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
        const direction = normalize([
            forward[0] + right[0] * ndcX * tangent * rect.width / rect.height + up[0] * ndcY * tangent,
            forward[1] + right[1] * ndcX * tangent * rect.width / rect.height + up[1] * ndcY * tangent,
            forward[2] + right[2] * ndcX * tangent * rect.width / rect.height + up[2] * ndcY * tangent
        ]);
        let nearest = null;
        let nearestDistance = Infinity;
        objects.forEach(object => {
            const position = object.position || [0, 0, 0];
            const scale = object.scale || [1, 1, 1];
            const baseRadius = object.type === 'plane' ? Math.SQRT1_2 * .5 : object.type === 'sphere' ? .5 : Math.sqrt(3) * .5;
            const radius = baseRadius * Math.max(Math.abs(scale[0]), Math.abs(scale[1]), Math.abs(scale[2]));
            const hitDistance = raySphereDistance(eye, direction, position, radius);
            if (hitDistance < nearestDistance) {
                nearest = object;
                nearestDistance = hitDistance;
            }
        });
        if (nearest && typeof onSelect === 'function') onSelect(nearest.id);
    };

    const pointerDown = event => {
        dragging = true;
        pointerMoved = false;
        lastPointer = [event.clientX, event.clientY];
        canvas.setPointerCapture(event.pointerId);
    };
    const pointerMove = event => {
        if (!dragging || !lastPointer) return;
        const dx = event.clientX - lastPointer[0];
        const dy = event.clientY - lastPointer[1];
        if (Math.abs(dx) + Math.abs(dy) > 3) pointerMoved = true;
        yaw += dx * .008;
        pitch = Math.max(-1.35, Math.min(1.35, pitch + dy * .008));
        lastPointer = [event.clientX, event.clientY];
    };
    const pointerUp = event => {
        if (dragging && !pointerMoved) pickObject(event.clientX, event.clientY);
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

    render();
    return {
        setObjects(nextObjects) {
            objects = Array.isArray(nextObjects) ? nextObjects : [];
        },
        setOnSelect(callback) {
            onSelect = typeof callback === 'function' ? callback : null;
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
            [grid, axes.x, axes.z].forEach(mesh => {
                gl.deleteBuffer(mesh.positionBuffer);
                gl.deleteBuffer(mesh.normalBuffer);
            });
            gl.deleteProgram(shader.program);
        }
    };
};
