// What the public layer asks the backend for when a website reads the balance.
// Mirrors StateTransitionInspection: the content script cannot do this itself,
// so initApp hands the handler a call rather than an SDK.
export type CoreBalanceReader = () => Promise<{ balance: string }>
