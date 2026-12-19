const assert = require('assert');
const {
    identityMatrix,
    multiplyMatrices,
    invertMatrix,
    createLocalMatrix,
    getWorldMatrix,
    transformPoint,
    decomposeMatrix,
    reparentTransform
} = require('../src-renderer-webpack/editor/gui/three-d-math');

const close = (actual, expected, epsilon = 1e-4) => {
    assert.ok(Math.abs(actual - expected) <= epsilon, actual + ' is not close to ' + expected);
};

const closeVector = (actual, expected, epsilon = 1e-4) => {
    assert.strictEqual(actual.length, expected.length);
    actual.forEach((value, index) => close(value, expected[index], epsilon));
};

const object = (id, type, parentId, position, rotation, scale) => ({
    id, type, parentId, position, rotation, scale
});

const identity = identityMatrix();
closeVector(Array.from(transformPoint(identity, [3, -2, 5])), [3, -2, 5]);

const translationAndScale = object('a', 'cube', null, [4, 5, 6], [0, 0, 0], [2, 3, 4]);
const matrix = createLocalMatrix(translationAndScale);
closeVector(transformPoint(matrix, [1, 1, 1]), [6, 8, 10]);
const inverse = invertMatrix(matrix);
assert.ok(inverse);
closeVector(transformPoint(inverse, transformPoint(matrix, [2, -3, 4])), [2, -3, 4]);

const rotated = object('rotated', 'cube', null, [0, 0, 0], [0, 0, 90], [1, 1, 1]);
closeVector(transformPoint(createLocalMatrix(rotated), [1, 0, 0]), [0, 1, 0]);

const scene = [
    object('root', 'group', null, [10, 0, 0], [0, 0, 90], [2, 2, 2]),
    object('middle', 'group', 'root', [1, 0, 0], [0, 0, 0], [1, 1, 1]),
    object('child', 'cube', 'middle', [1, 0, 0], [0, 0, 0], [1, 1, 1])
];
closeVector(transformPoint(getWorldMatrix(scene[2], scene), [0, 0, 0]), [10, 4, 0]);

const combined = multiplyMatrices(createLocalMatrix(scene[0]), createLocalMatrix(scene[1]));
closeVector(transformPoint(combined, [0, 0, 0]), [10, 2, 0]);

const decomposed = decomposeMatrix(createLocalMatrix(object(
    'decompose', 'cube', null, [3, -4, 8], [20, 35, -15], [2, 3, 4]
)));
assert.ok(decomposed);
closeVector(decomposed.position, [3, -4, 8]);
closeVector(decomposed.scale, [2, 3, 4]);
const rebuilt = createLocalMatrix({...decomposed, position: decomposed.position});
const original = createLocalMatrix(object('source', 'cube', null, [3, -4, 8], [20, 35, -15], [2, 3, 4]));
closeVector(Array.from(rebuilt), Array.from(original), 1e-4);

const nextParent = object('next', 'group', null, [-5, 2, 1], [0, 0, 30], [1.5, 1.5, 1.5]);
const moved = reparentTransform(scene[2], nextParent, [...scene, nextParent]);
assert.ok(moved);
const before = getWorldMatrix(scene[2], scene);
const afterScene = [
    ...scene.filter(item => item.id !== 'child'),
    {...scene[2], parentId: 'next', ...moved},
    nextParent
];
const after = getWorldMatrix(afterScene.find(item => item.id === 'child'), afterScene);
closeVector(Array.from(after), Array.from(before), 1e-3);

assert.strictEqual(invertMatrix(new Float32Array(16).fill(0)), null);
assert.strictEqual(decomposeMatrix(createLocalMatrix(object(
    'zero', 'cube', null, [0, 0, 0], [0, 0, 0], [0, 1, 1]
))), null);

const shearedParent = object('shear-parent', 'group', null, [0, 0, 0], [0, 0, 45], [2, 1, 1]);
const shearedChild = object('shear-child', 'cube', 'shear-parent', [0, 0, 0], [0, 0, 20], [1, 1, 1]);
const shearedWorld = getWorldMatrix(shearedChild, [shearedParent, shearedChild]);
assert.strictEqual(decomposeMatrix(shearedWorld), null);
assert.strictEqual(reparentTransform(shearedChild, null, [shearedParent, shearedChild]), null);

process.stdout.write('3D transform math tests passed.\\n');
