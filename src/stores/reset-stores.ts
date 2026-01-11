export const resetAllZustandStores = () => {
    resetAllStores()
}

// Global store registry for reset mechanism
const storeRegistry: Set<() => void> = new Set()

export const registerStoreForReset = (resetFn: () => void) => {
    storeRegistry.add(resetFn)
}

export const resetAllStores = () => {
    storeRegistry.forEach(resetFn => resetFn())
    // Don't clear registry - allow future stores to be registered and reset
}  