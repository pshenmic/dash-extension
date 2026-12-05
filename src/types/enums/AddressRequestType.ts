// What a website asks an address for. The two cases are different disclosures,
// not two spellings of one: a receive address is handed out to be paid, a send
// address names coins the user agrees to let the website spend.
export enum AddressRequestType {
  receive = 'receive',
  send = 'send',
}
