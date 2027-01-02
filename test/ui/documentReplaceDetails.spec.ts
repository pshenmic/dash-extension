import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  BatchTransitionWASM,
  BatchedTransitionWASM,
  DocumentCreateTransitionWASM,
  DocumentReplaceTransitionWASM,
  DocumentWASM,
  StateTransitionWASM,
  TokenBaseTransitionWASM,
  TokenTransferTransitionWASM,
  TokenTransitionWASM
} from 'pshenmic-dpp'
import { TransactionDetails } from '../../src/ui/states/approveTransaction/details'
import { decodeStateTransition } from '../../src/utils/decodeStateTransition'

jest.mock('../../src/ui/components/transactions', () =>
  jest.requireActual('../../src/ui/components/transactions/TransactionDetailsCard')
)

jest.mock('dash-ui-kit/react', () => {
  const content = ({ children }: { children: unknown }): unknown => children
  return { Text: content, Identifier: content, BigNumber: content }
})

const ownerId = new Uint8Array(32).fill(1)
const contractId = new Uint8Array(32).fill(2)
const documentId = new Uint8Array(32).fill(3)
const otherContractId = new Uint8Array(32).fill(4)

function replaceDocument (data: object): BatchedTransitionWASM {
  const vote = new DocumentWASM(data, 'vote', 1n, contractId, ownerId, documentId)
  return new BatchedTransitionWASM(new DocumentReplaceTransitionWASM(vote, 2n).toDocumentTransition())
}

function renderUnsignedBatch (transitions: BatchedTransitionWASM[]): string {
  const unsignedBytes = new BatchTransitionWASM(transitions, ownerId).toStateTransition().bytes()
  const decoded = decodeStateTransition(StateTransitionWASM.fromBytes(unsignedBytes))
  return renderToStaticMarkup(React.createElement(TransactionDetails, { data: decoded }))
}

describe('unsigned document replacement details', () => {
  it('shows the unsigned payload preview, including the new vote and revision', () => {
    const markup = renderUnsignedBatch([replaceDocument({ choice: 'NO' })])

    expect(markup).toContain('Document Replace')
    expect(markup).toContain('>vote<')
    expect(markup).toContain('Revision')
    expect(markup).toContain('>2<')
    expect(markup).toContain('8qbHbw2BbbTHBW1sbeqakYXVKRQM8Ne7pLK7m6CVfeR')
    expect(markup).toContain('CktRuQ2mttgRGkXJtyksdKHjUdc2C4TgDzyB98oEzy8')
    expect(markup).toContain('&quot;choice&quot;: &quot;NO&quot;')
    expect(markup).not.toContain('YES')
  })

  it('preserves long values, document creation for another application, and token transfers in a mixed batch', () => {
    const longNote = 'x'.repeat(1024)
    const note = new DocumentWASM({ note: longNote }, 'note', 1n, otherContractId, ownerId, undefined, undefined, 1n)
    const create = new DocumentCreateTransitionWASM(note, 1n).toDocumentTransition()
    const tokenBase = new TokenBaseTransitionWASM(3n, 0, contractId, documentId)
    const token = new TokenTransitionWASM(new TokenTransferTransitionWASM(tokenBase, otherContractId, 17n))
    const markup = renderUnsignedBatch([
      new BatchedTransitionWASM(create),
      replaceDocument({ choice: 'NO', reason: longNote }),
      new BatchedTransitionWASM(token)
    ])

    expect(markup).toContain('Document Create')
    expect(markup).toContain('&quot;note&quot;: &quot;' + longNote + '&quot;')
    expect(markup).toContain('&quot;reason&quot;: &quot;' + longNote + '&quot;')
    expect(markup).toContain('&quot;choice&quot;: &quot;NO&quot;')
    expect(markup).toContain('Token Transfer')
    expect(markup).toContain('>17<')
  })

  it('keeps the replacement metadata visible when reading its document data fails', () => {
    const replacement = replaceDocument({ choice: 'NO' })
    const log = jest.spyOn(console, 'log').mockImplementation(() => {})
    const getter = jest.spyOn(DocumentReplaceTransitionWASM.prototype, 'data', 'get').mockImplementation(() => {
      throw new Error('Unable to decode replacement data')
    })

    try {
      const markup = renderUnsignedBatch([replacement])
      expect(markup).toContain('Document Replace')
      expect(markup).toContain('Revision')
      expect(markup).toContain('Document data unavailable')
      expect(markup).not.toContain('&quot;choice&quot;')
    } finally {
      getter.mockRestore()
      log.mockRestore()
    }
  })
})
