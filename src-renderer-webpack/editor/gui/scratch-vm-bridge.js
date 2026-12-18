let scratchVM = null;

const setScratchVM = vm => {
    scratchVM = vm || null;
};

const getScratchVM = () => scratchVM;

module.exports = {
    getScratchVM,
    setScratchVM
};
