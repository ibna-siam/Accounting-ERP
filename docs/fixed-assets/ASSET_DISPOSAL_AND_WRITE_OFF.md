# Asset Disposal & Write-Off (Phase 11)

## Implementation (`src/server/fixed-assets/disposal-service.ts`, `/api/fixed-assets/disposals`)
- Computes:
  - $\text{Net Book Value} = \text{Capitalized Cost} - \text{Accumulated Depreciation}$
  - $\text{Gain / (Loss)} = \text{Disposal Proceeds} - \text{Net Book Value}$
- **Balanced GL Journal (`buildDisposalJournalLines()` via `AccountingPostingService`):**
  - Debit: Proceeds Account (Cash/Bank or Receivable, if `proceeds > 0`)
  - Debit: Accumulated Depreciation Account (if `accumulatedDepreciation > 0`)
  - Debit: Disposal Loss Account (if `gainOrLoss < 0`)
  - Credit: Fixed Asset Account (`capitalizedCost`)
  - Credit: Disposal Gain Account (if `gainOrLoss > 0`)
- Blocks draft disposal, duplicate disposal, and disposal dates preceding capitalization date.
- Supports controlled reversal (`reverseAssetDisposal()`) via `AccountingPostingService.reverseJournal()`.
