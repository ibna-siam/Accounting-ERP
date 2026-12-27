import { relations } from "drizzle-orm";
import {
  accountingIdempotencyKeys,
  accountingPeriods,
  accountingSettings,
  accounts,
  journalEntries,
  journalLines,
} from "./schema/accounting";
import { account, session, user } from "./schema/auth";
import {
  contactAddresses,
  contactPeople,
  contactRoles,
  contacts,
  contactTagAssignments,
  contactTags,
} from "./schema/contacts";
import { auditLogs, invitations } from "./schema/governance";
import {
  bankAccounts,
  bankReconciliations,
  bankStatementImports,
  bankStatementTransactions,
  bankTransactionMatches,
  bankTransfers,
} from "./schema/banking";
import {
  budgetControlOverrides,
  budgetLines,
  budgets,
  budgetSettings,
} from "./schema/budgets";
import {
  inventoryCategories,
  inventoryCostLayers,
  inventoryCountLines,
  inventoryCounts,
  inventoryItems,
  inventoryMovements,
  inventorySettings,
  inventoryStockBalances,
  inventoryTransfers,
  inventoryUnits,
  inventoryWarehouses,
} from "./schema/inventory";
import {
  goodsReceiptLines,
  goodsReceipts,
  procurementSettings,
  purchaseOrderApprovals,
  purchaseOrderLines,
  purchaseOrders,
  purchaseRequisitionLines,
  purchaseRequisitions,
  supplierQuotationRequests,
  supplierQuotations,
  threeWayMatches,
} from "./schema/procurement";
import {
  pickListLines,
  pickLists,
  salesOrderInvoices,
  salesOrderLines,
  salesOrders,
  salesOrderSettings,
  shipmentLines,
  shipmentPackages,
  shipments,
  stockReservations,
} from "./schema/sales-orders";
import {
  customerRefunds,
  customerReturnLines,
  customerReturns,
  returnInspections,
  returnReceiptLines,
  returnReceipts,
  salesReturnSettings,
} from "./schema/sales-returns";
import {
  taxAdjustments,
  taxCodes,
  taxJurisdictions,
  taxPeriods,
  taxReturns,
  taxTransactions,
  withholdingTaxCodes,
  withholdingTaxTransactions,
} from "./schema/tax";
import {
  employeeAdvanceSettlements,
  employeeAdvances,
  employeeExpenseProfiles,
  expenseCategories,
  expenseClaimApprovals,
  expenseClaimLines,
  expenseClaims,
  expensePolicies,
  expenseReceipts,
  expenseReimbursementAllocations,
  expenseReimbursements,
  expenseSettings,
} from "./schema/expenses";
import {
  assetAdjustments,
  assetCategories,
  assetTransfers,
  depreciationRunItems,
  depreciationRuns,
  fixedAssets,
  fixedAssetSettings,
} from "./schema/fixed-assets";
import { paymentAllocations, payments } from "./schema/payments";
import {
  purchaseDocuments,
  purchaseSettings,
  purchaseTaxRates,
  supplierBillLines,
  supplierBills,
  supplierCreditNoteLines,
  supplierCreditNotes,
} from "./schema/purchases";
import { permissions, rolePermissions, roles, userRoleAssignments } from "./schema/rbac";
import {
  creditNoteLines,
  creditNotes,
  estimateLines,
  estimates,
  invoiceLines,
  invoices,
  salesDocuments,
  salesSettings,
  salesTaxRates,
} from "./schema/sales";
import { companies, companyMembers, organizationMembers, organizations } from "./schema/tenancy";

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  organizationMemberships: many(organizationMembers),
  companyMemberships: many(companyMembers),
  roleAssignments: many(userRoleAssignments),
}));

export const organizationRelations = relations(organizations, ({ many, one }) => ({
  owner: one(user, { fields: [organizations.ownerUserId], references: [user.id] }),
  members: many(organizationMembers),
  companies: many(companies),
  invitations: many(invitations),
}));

export const companyRelations = relations(companies, ({ many, one }) => ({
  organization: one(organizations, { fields: [companies.organizationId], references: [organizations.id] }),
  members: many(companyMembers),
  roleAssignments: many(userRoleAssignments),
}));

export const roleRelations = relations(roles, ({ many }) => ({
  rolePermissions: many(rolePermissions),
  assignments: many(userRoleAssignments),
}));

export const permissionRelations = relations(permissions, ({ many }) => ({
  rolePermissions: many(rolePermissions),
}));

export const auditLogRelations = relations(auditLogs, () => ({}));

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  company: one(companies, { fields: [accounts.companyId], references: [companies.id] }),
  parent: one(accounts, { fields: [accounts.parentAccountId], references: [accounts.id] }),
  journalLines: many(journalLines),
}));

export const journalEntriesRelations = relations(journalEntries, ({ one, many }) => ({
  company: one(companies, { fields: [journalEntries.companyId], references: [companies.id] }),
  period: one(accountingPeriods, {
    fields: [journalEntries.accountingPeriodId],
    references: [accountingPeriods.id],
  }),
  lines: many(journalLines),
}));

export const journalLinesRelations = relations(journalLines, ({ one }) => ({
  journalEntry: one(journalEntries, {
    fields: [journalLines.journalEntryId],
    references: [journalEntries.id],
  }),
  account: one(accounts, { fields: [journalLines.accountId], references: [accounts.id] }),
}));

export const accountingSettingsRelations = relations(accountingSettings, ({ one }) => ({
  company: one(companies, { fields: [accountingSettings.companyId], references: [companies.id] }),
}));

export const accountingPeriodsRelations = relations(accountingPeriods, ({ one }) => ({
  company: one(companies, { fields: [accountingPeriods.companyId], references: [companies.id] }),
}));

export const accountingIdempotencyRelations = relations(accountingIdempotencyKeys, ({ one }) => ({
  company: one(companies, { fields: [accountingIdempotencyKeys.companyId], references: [companies.id] }),
}));

export const contactsRelations = relations(contacts, ({ one, many }) => ({
  company: one(companies, { fields: [contacts.companyId], references: [companies.id] }),
  roles: many(contactRoles),
  addresses: many(contactAddresses),
  people: many(contactPeople),
  tagAssignments: many(contactTagAssignments),
}));

export const contactRolesRelations = relations(contactRoles, ({ one }) => ({
  contact: one(contacts, { fields: [contactRoles.contactId], references: [contacts.id] }),
}));

export const contactAddressesRelations = relations(contactAddresses, ({ one }) => ({
  contact: one(contacts, { fields: [contactAddresses.contactId], references: [contacts.id] }),
}));

export const contactPeopleRelations = relations(contactPeople, ({ one }) => ({
  contact: one(contacts, { fields: [contactPeople.contactId], references: [contacts.id] }),
}));

export const contactTagsRelations = relations(contactTags, ({ many }) => ({
  assignments: many(contactTagAssignments),
}));

export const contactTagAssignmentsRelations = relations(contactTagAssignments, ({ one }) => ({
  contact: one(contacts, { fields: [contactTagAssignments.contactId], references: [contacts.id] }),
  tag: one(contactTags, { fields: [contactTagAssignments.tagId], references: [contactTags.id] }),
}));

export const salesSettingsRelations = relations(salesSettings, ({ one }) => ({
  company: one(companies, { fields: [salesSettings.companyId], references: [companies.id] }),
}));

export const salesTaxRatesRelations = relations(salesTaxRates, ({ one }) => ({
  company: one(companies, { fields: [salesTaxRates.companyId], references: [companies.id] }),
}));

export const estimatesRelations = relations(estimates, ({ one, many }) => ({
  customer: one(contacts, { fields: [estimates.customerId], references: [contacts.id] }),
  lines: many(estimateLines),
}));

export const estimateLinesRelations = relations(estimateLines, ({ one }) => ({
  estimate: one(estimates, { fields: [estimateLines.estimateId], references: [estimates.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  customer: one(contacts, { fields: [invoices.customerId], references: [contacts.id] }),
  lines: many(invoiceLines),
}));

export const invoiceLinesRelations = relations(invoiceLines, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceLines.invoiceId], references: [invoices.id] }),
}));

export const creditNotesRelations = relations(creditNotes, ({ one, many }) => ({
  customer: one(contacts, { fields: [creditNotes.customerId], references: [contacts.id] }),
  originalInvoice: one(invoices, { fields: [creditNotes.originalInvoiceId], references: [invoices.id] }),
  lines: many(creditNoteLines),
}));

export const creditNoteLinesRelations = relations(creditNoteLines, ({ one }) => ({
  creditNote: one(creditNotes, { fields: [creditNoteLines.creditNoteId], references: [creditNotes.id] }),
}));

export const salesDocumentsRelations = relations(salesDocuments, ({ one }) => ({
  company: one(companies, { fields: [salesDocuments.companyId], references: [companies.id] }),
}));

export const purchaseSettingsRelations = relations(purchaseSettings, ({ one }) => ({
  company: one(companies, { fields: [purchaseSettings.companyId], references: [companies.id] }),
}));

export const purchaseTaxRatesRelations = relations(purchaseTaxRates, ({ one }) => ({
  company: one(companies, { fields: [purchaseTaxRates.companyId], references: [companies.id] }),
}));

export const supplierBillsRelations = relations(supplierBills, ({ one, many }) => ({
  supplier: one(contacts, { fields: [supplierBills.supplierId], references: [contacts.id] }),
  lines: many(supplierBillLines),
  allocations: many(paymentAllocations),
}));

export const supplierBillLinesRelations = relations(supplierBillLines, ({ one }) => ({
  bill: one(supplierBills, { fields: [supplierBillLines.billId], references: [supplierBills.id] }),
}));

export const supplierCreditNotesRelations = relations(supplierCreditNotes, ({ one, many }) => ({
  supplier: one(contacts, { fields: [supplierCreditNotes.supplierId], references: [contacts.id] }),
  originalBill: one(supplierBills, { fields: [supplierCreditNotes.originalBillId], references: [supplierBills.id] }),
  lines: many(supplierCreditNoteLines),
}));

export const supplierCreditNoteLinesRelations = relations(supplierCreditNoteLines, ({ one }) => ({
  creditNote: one(supplierCreditNotes, { fields: [supplierCreditNoteLines.creditNoteId], references: [supplierCreditNotes.id] }),
}));

export const purchaseDocumentsRelations = relations(purchaseDocuments, ({ one }) => ({
  company: one(companies, { fields: [purchaseDocuments.companyId], references: [companies.id] }),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  contact: one(contacts, { fields: [payments.contactId], references: [contacts.id] }),
  allocations: many(paymentAllocations),
}));

export const paymentAllocationsRelations = relations(paymentAllocations, ({ one }) => ({
  payment: one(payments, { fields: [paymentAllocations.paymentId], references: [payments.id] }),
  invoice: one(invoices, { fields: [paymentAllocations.invoiceId], references: [invoices.id] }),
  supplierBill: one(supplierBills, { fields: [paymentAllocations.supplierBillId], references: [supplierBills.id] }),
}));

export const bankAccountsRelations = relations(bankAccounts, ({ one, many }) => ({
  company: one(companies, { fields: [bankAccounts.companyId], references: [companies.id] }),
  linkedAccount: one(accounts, { fields: [bankAccounts.linkedAccountId], references: [accounts.id] }),
  imports: many(bankStatementImports),
  statementTransactions: many(bankStatementTransactions),
  reconciliations: many(bankReconciliations),
}));

export const bankStatementImportsRelations = relations(bankStatementImports, ({ one, many }) => ({
  bankAccount: one(bankAccounts, { fields: [bankStatementImports.bankAccountId], references: [bankAccounts.id] }),
  transactions: many(bankStatementTransactions),
}));

export const bankStatementTransactionsRelations = relations(bankStatementTransactions, ({ one, many }) => ({
  bankAccount: one(bankAccounts, { fields: [bankStatementTransactions.bankAccountId], references: [bankAccounts.id] }),
  importBatch: one(bankStatementImports, { fields: [bankStatementTransactions.importBatchId], references: [bankStatementImports.id] }),
  matches: many(bankTransactionMatches),
}));

export const bankTransactionMatchesRelations = relations(bankTransactionMatches, ({ one }) => ({
  statementTransaction: one(bankStatementTransactions, {
    fields: [bankTransactionMatches.statementTransactionId],
    references: [bankStatementTransactions.id],
  }),
  journalEntry: one(journalEntries, { fields: [bankTransactionMatches.journalEntryId], references: [journalEntries.id] }),
}));

export const bankReconciliationsRelations = relations(bankReconciliations, ({ one }) => ({
  bankAccount: one(bankAccounts, { fields: [bankReconciliations.bankAccountId], references: [bankAccounts.id] }),
}));

export const bankTransfersRelations = relations(bankTransfers, ({ one }) => ({
  sourceBankAccount: one(bankAccounts, { fields: [bankTransfers.sourceBankAccountId], references: [bankAccounts.id] }),
  destinationBankAccount: one(bankAccounts, {
    fields: [bankTransfers.destinationBankAccountId],
    references: [bankAccounts.id],
  }),
}));

export const fixedAssetSettingsRelations = relations(fixedAssetSettings, ({ one }) => ({
  company: one(companies, { fields: [fixedAssetSettings.companyId], references: [companies.id] }),
}));

export const assetCategoriesRelations = relations(assetCategories, ({ one, many }) => ({
  company: one(companies, { fields: [assetCategories.companyId], references: [companies.id] }),
  assets: many(fixedAssets),
}));

export const fixedAssetsRelations = relations(fixedAssets, ({ one, many }) => ({
  company: one(companies, { fields: [fixedAssets.companyId], references: [companies.id] }),
  category: one(assetCategories, { fields: [fixedAssets.categoryId], references: [assetCategories.id] }),
  depreciationItems: many(depreciationRunItems),
  transfers: many(assetTransfers),
  adjustments: many(assetAdjustments),
}));

export const depreciationRunsRelations = relations(depreciationRuns, ({ one, many }) => ({
  company: one(companies, { fields: [depreciationRuns.companyId], references: [companies.id] }),
  items: many(depreciationRunItems),
}));

export const depreciationRunItemsRelations = relations(depreciationRunItems, ({ one }) => ({
  run: one(depreciationRuns, { fields: [depreciationRunItems.runId], references: [depreciationRuns.id] }),
  asset: one(fixedAssets, { fields: [depreciationRunItems.assetId], references: [fixedAssets.id] }),
}));

export const assetTransfersRelations = relations(assetTransfers, ({ one }) => ({
  asset: one(fixedAssets, { fields: [assetTransfers.assetId], references: [fixedAssets.id] }),
}));

export const assetAdjustmentsRelations = relations(assetAdjustments, ({ one }) => ({
  asset: one(fixedAssets, { fields: [assetAdjustments.assetId], references: [fixedAssets.id] }),
}));

export const budgetSettingsRelations = relations(budgetSettings, ({ one }) => ({
  company: one(companies, { fields: [budgetSettings.companyId], references: [companies.id] }),
}));

export const budgetsRelations = relations(budgets, ({ one, many }) => ({
  company: one(companies, { fields: [budgets.companyId], references: [companies.id] }),
  lines: many(budgetLines),
  overrides: many(budgetControlOverrides),
}));

export const budgetLinesRelations = relations(budgetLines, ({ one }) => ({
  budget: one(budgets, { fields: [budgetLines.budgetId], references: [budgets.id] }),
  account: one(accounts, { fields: [budgetLines.accountId], references: [accounts.id] }),
}));

export const budgetControlOverridesRelations = relations(budgetControlOverrides, ({ one }) => ({
  budget: one(budgets, { fields: [budgetControlOverrides.budgetId], references: [budgets.id] }),
  account: one(accounts, { fields: [budgetControlOverrides.accountId], references: [accounts.id] }),
}));

export const inventorySettingsRelations = relations(inventorySettings, ({ one }) => ({
  company: one(companies, { fields: [inventorySettings.companyId], references: [companies.id] }),
}));

export const inventoryWarehousesRelations = relations(inventoryWarehouses, ({ one, many }) => ({
  company: one(companies, { fields: [inventoryWarehouses.companyId], references: [companies.id] }),
  stockBalances: many(inventoryStockBalances),
  movements: many(inventoryMovements),
  costLayers: many(inventoryCostLayers),
}));

export const inventoryUnitsRelations = relations(inventoryUnits, ({ one }) => ({
  company: one(companies, { fields: [inventoryUnits.companyId], references: [companies.id] }),
}));

export const inventoryCategoriesRelations = relations(inventoryCategories, ({ one, many }) => ({
  company: one(companies, { fields: [inventoryCategories.companyId], references: [companies.id] }),
  items: many(inventoryItems),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ one, many }) => ({
  company: one(companies, { fields: [inventoryItems.companyId], references: [companies.id] }),
  category: one(inventoryCategories, {
    fields: [inventoryItems.categoryId],
    references: [inventoryCategories.id],
  }),
  baseUnit: one(inventoryUnits, {
    fields: [inventoryItems.baseUnitId],
    references: [inventoryUnits.id],
  }),
  stockBalances: many(inventoryStockBalances),
  movements: many(inventoryMovements),
  costLayers: many(inventoryCostLayers),
}));

export const inventoryStockBalancesRelations = relations(inventoryStockBalances, ({ one }) => ({
  item: one(inventoryItems, { fields: [inventoryStockBalances.itemId], references: [inventoryItems.id] }),
  warehouse: one(inventoryWarehouses, {
    fields: [inventoryStockBalances.warehouseId],
    references: [inventoryWarehouses.id],
  }),
}));

export const inventoryMovementsRelations = relations(inventoryMovements, ({ one }) => ({
  item: one(inventoryItems, { fields: [inventoryMovements.itemId], references: [inventoryItems.id] }),
  warehouse: one(inventoryWarehouses, {
    fields: [inventoryMovements.warehouseId],
    references: [inventoryWarehouses.id],
  }),
  journalEntry: one(journalEntries, {
    fields: [inventoryMovements.journalEntryId],
    references: [journalEntries.id],
  }),
}));

export const inventoryCostLayersRelations = relations(inventoryCostLayers, ({ one }) => ({
  item: one(inventoryItems, { fields: [inventoryCostLayers.itemId], references: [inventoryItems.id] }),
  warehouse: one(inventoryWarehouses, {
    fields: [inventoryCostLayers.warehouseId],
    references: [inventoryWarehouses.id],
  }),
  receiptMovement: one(inventoryMovements, {
    fields: [inventoryCostLayers.receiptMovementId],
    references: [inventoryMovements.id],
  }),
}));

export const inventoryTransfersRelations = relations(inventoryTransfers, ({ one }) => ({
  item: one(inventoryItems, { fields: [inventoryTransfers.itemId], references: [inventoryItems.id] }),
  sourceWarehouse: one(inventoryWarehouses, {
    fields: [inventoryTransfers.sourceWarehouseId],
    references: [inventoryWarehouses.id],
  }),
  destinationWarehouse: one(inventoryWarehouses, {
    fields: [inventoryTransfers.destinationWarehouseId],
    references: [inventoryWarehouses.id],
  }),
}));

export const inventoryCountsRelations = relations(inventoryCounts, ({ one, many }) => ({
  warehouse: one(inventoryWarehouses, {
    fields: [inventoryCounts.warehouseId],
    references: [inventoryWarehouses.id],
  }),
  lines: many(inventoryCountLines),
}));

export const inventoryCountLinesRelations = relations(inventoryCountLines, ({ one }) => ({
  count: one(inventoryCounts, { fields: [inventoryCountLines.countId], references: [inventoryCounts.id] }),
  item: one(inventoryItems, { fields: [inventoryCountLines.itemId], references: [inventoryItems.id] }),
}));

export const procurementSettingsRelations = relations(procurementSettings, ({ one }) => ({
  company: one(companies, { fields: [procurementSettings.companyId], references: [companies.id] }),
}));

export const purchaseRequisitionsRelations = relations(purchaseRequisitions, ({ one, many }) => ({
  company: one(companies, { fields: [purchaseRequisitions.companyId], references: [companies.id] }),
  lines: many(purchaseRequisitionLines),
}));

export const purchaseRequisitionLinesRelations = relations(purchaseRequisitionLines, ({ one }) => ({
  requisition: one(purchaseRequisitions, {
    fields: [purchaseRequisitionLines.requisitionId],
    references: [purchaseRequisitions.id],
  }),
}));

export const supplierQuotationRequestsRelations = relations(
  supplierQuotationRequests,
  ({ one, many }) => ({
    company: one(companies, {
      fields: [supplierQuotationRequests.companyId],
      references: [companies.id],
    }),
    quotations: many(supplierQuotations),
  })
);

export const supplierQuotationsRelations = relations(supplierQuotations, ({ one }) => ({
  rfq: one(supplierQuotationRequests, {
    fields: [supplierQuotations.rfqId],
    references: [supplierQuotationRequests.id],
  }),
  supplier: one(contacts, {
    fields: [supplierQuotations.supplierId],
    references: [contacts.id],
  }),
}));

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one, many }) => ({
  company: one(companies, { fields: [purchaseOrders.companyId], references: [companies.id] }),
  supplier: one(contacts, { fields: [purchaseOrders.supplierId], references: [contacts.id] }),
  lines: many(purchaseOrderLines),
  approvals: many(purchaseOrderApprovals),
  receipts: many(goodsReceipts),
  matches: many(threeWayMatches),
}));

export const purchaseOrderLinesRelations = relations(purchaseOrderLines, ({ one }) => ({
  po: one(purchaseOrders, { fields: [purchaseOrderLines.poId], references: [purchaseOrders.id] }),
}));

export const purchaseOrderApprovalsRelations = relations(purchaseOrderApprovals, ({ one }) => ({
  po: one(purchaseOrders, {
    fields: [purchaseOrderApprovals.poId],
    references: [purchaseOrders.id],
  }),
}));

export const goodsReceiptsRelations = relations(goodsReceipts, ({ one, many }) => ({
  po: one(purchaseOrders, { fields: [goodsReceipts.poId], references: [purchaseOrders.id] }),
  lines: many(goodsReceiptLines),
}));

export const goodsReceiptLinesRelations = relations(goodsReceiptLines, ({ one }) => ({
  grn: one(goodsReceipts, { fields: [goodsReceiptLines.grnId], references: [goodsReceipts.id] }),
  poLine: one(purchaseOrderLines, {
    fields: [goodsReceiptLines.poLineId],
    references: [purchaseOrderLines.id],
  }),
}));

export const threeWayMatchesRelations = relations(threeWayMatches, ({ one }) => ({
  po: one(purchaseOrders, { fields: [threeWayMatches.poId], references: [purchaseOrders.id] }),
  bill: one(supplierBills, { fields: [threeWayMatches.billId], references: [supplierBills.id] }),
}));

export const salesOrderSettingsRelations = relations(salesOrderSettings, ({ one }) => ({
  company: one(companies, { fields: [salesOrderSettings.companyId], references: [companies.id] }),
}));

export const salesOrdersRelations = relations(salesOrders, ({ one, many }) => ({
  company: one(companies, { fields: [salesOrders.companyId], references: [companies.id] }),
  customer: one(contacts, { fields: [salesOrders.customerId], references: [contacts.id] }),
  lines: many(salesOrderLines),
  reservations: many(stockReservations),
  pickLists: many(pickLists),
  packages: many(shipmentPackages),
  shipments: many(shipments),
  invoiceLinks: many(salesOrderInvoices),
}));

export const salesOrderLinesRelations = relations(salesOrderLines, ({ one }) => ({
  order: one(salesOrders, { fields: [salesOrderLines.orderId], references: [salesOrders.id] }),
}));

export const stockReservationsRelations = relations(stockReservations, ({ one }) => ({
  order: one(salesOrders, { fields: [stockReservations.orderId], references: [salesOrders.id] }),
  orderLine: one(salesOrderLines, {
    fields: [stockReservations.orderLineId],
    references: [salesOrderLines.id],
  }),
  item: one(inventoryItems, { fields: [stockReservations.itemId], references: [inventoryItems.id] }),
  warehouse: one(inventoryWarehouses, {
    fields: [stockReservations.warehouseId],
    references: [inventoryWarehouses.id],
  }),
}));

export const pickListsRelations = relations(pickLists, ({ one, many }) => ({
  order: one(salesOrders, { fields: [pickLists.orderId], references: [salesOrders.id] }),
  lines: many(pickListLines),
}));

export const pickListLinesRelations = relations(pickListLines, ({ one }) => ({
  pickList: one(pickLists, { fields: [pickListLines.pickListId], references: [pickLists.id] }),
}));

export const shipmentPackagesRelations = relations(shipmentPackages, ({ one }) => ({
  order: one(salesOrders, { fields: [shipmentPackages.orderId], references: [salesOrders.id] }),
  shipment: one(shipments, { fields: [shipmentPackages.shipmentId], references: [shipments.id] }),
}));

export const shipmentsRelations = relations(shipments, ({ one, many }) => ({
  order: one(salesOrders, { fields: [shipments.orderId], references: [salesOrders.id] }),
  lines: many(shipmentLines),
}));

export const shipmentLinesRelations = relations(shipmentLines, ({ one }) => ({
  shipment: one(shipments, { fields: [shipmentLines.shipmentId], references: [shipments.id] }),
  orderLine: one(salesOrderLines, {
    fields: [shipmentLines.orderLineId],
    references: [salesOrderLines.id],
  }),
}));

export const salesOrderInvoicesRelations = relations(salesOrderInvoices, ({ one }) => ({
  order: one(salesOrders, { fields: [salesOrderInvoices.orderId], references: [salesOrders.id] }),
  invoice: one(invoices, { fields: [salesOrderInvoices.invoiceId], references: [invoices.id] }),
}));

export const salesReturnSettingsRelations = relations(salesReturnSettings, ({ one }) => ({
  company: one(companies, { fields: [salesReturnSettings.companyId], references: [companies.id] }),
}));

export const customerReturnsRelations = relations(customerReturns, ({ one, many }) => ({
  company: one(companies, { fields: [customerReturns.companyId], references: [companies.id] }),
  customer: one(contacts, { fields: [customerReturns.customerId], references: [contacts.id] }),
  lines: many(customerReturnLines),
  receipts: many(returnReceipts),
  inspections: many(returnInspections),
  refunds: many(customerRefunds),
}));

export const customerReturnLinesRelations = relations(customerReturnLines, ({ one }) => ({
  customerReturn: one(customerReturns, {
    fields: [customerReturnLines.returnId],
    references: [customerReturns.id],
  }),
}));

export const returnReceiptsRelations = relations(returnReceipts, ({ one, many }) => ({
  customerReturn: one(customerReturns, {
    fields: [returnReceipts.returnId],
    references: [customerReturns.id],
  }),
  lines: many(returnReceiptLines),
}));

export const returnReceiptLinesRelations = relations(returnReceiptLines, ({ one }) => ({
  receipt: one(returnReceipts, {
    fields: [returnReceiptLines.returnReceiptId],
    references: [returnReceipts.id],
  }),
}));

export const returnInspectionsRelations = relations(returnInspections, ({ one }) => ({
  customerReturn: one(customerReturns, {
    fields: [returnInspections.returnId],
    references: [customerReturns.id],
  }),
  returnLine: one(customerReturnLines, {
    fields: [returnInspections.returnLineId],
    references: [customerReturnLines.id],
  }),
}));

export const customerRefundsRelations = relations(customerRefunds, ({ one }) => ({
  customerReturn: one(customerReturns, {
    fields: [customerRefunds.returnId],
    references: [customerReturns.id],
  }),
  creditNote: one(creditNotes, {
    fields: [customerRefunds.creditNoteId],
    references: [creditNotes.id],
  }),
}));

export const taxJurisdictionsRelations = relations(taxJurisdictions, ({ one, many }) => ({
  company: one(companies, { fields: [taxJurisdictions.companyId], references: [companies.id] }),
  taxCodes: many(taxCodes),
  periods: many(taxPeriods),
  returns: many(taxReturns),
}));

export const taxCodesRelations = relations(taxCodes, ({ one }) => ({
  jurisdiction: one(taxJurisdictions, {
    fields: [taxCodes.jurisdictionId],
    references: [taxJurisdictions.id],
  }),
}));

export const taxTransactionsRelations = relations(taxTransactions, ({ one }) => ({
  company: one(companies, { fields: [taxTransactions.companyId], references: [companies.id] }),
  jurisdiction: one(taxJurisdictions, {
    fields: [taxTransactions.jurisdictionId],
    references: [taxJurisdictions.id],
  }),
}));

export const withholdingTaxCodesRelations = relations(withholdingTaxCodes, ({ one, many }) => ({
  company: one(companies, {
    fields: [withholdingTaxCodes.companyId],
    references: [companies.id],
  }),
  transactions: many(withholdingTaxTransactions),
}));

export const withholdingTaxTransactionsRelations = relations(
  withholdingTaxTransactions,
  ({ one }) => ({
    whtCode: one(withholdingTaxCodes, {
      fields: [withholdingTaxTransactions.whtCodeId],
      references: [withholdingTaxCodes.id],
    }),
    contact: one(contacts, {
      fields: [withholdingTaxTransactions.contactId],
      references: [contacts.id],
    }),
  })
);

export const taxPeriodsRelations = relations(taxPeriods, ({ one, many }) => ({
  jurisdiction: one(taxJurisdictions, {
    fields: [taxPeriods.jurisdictionId],
    references: [taxJurisdictions.id],
  }),
  returns: many(taxReturns),
}));

export const taxAdjustmentsRelations = relations(taxAdjustments, ({ one }) => ({
  company: one(companies, { fields: [taxAdjustments.companyId], references: [companies.id] }),
  period: one(taxPeriods, {
    fields: [taxAdjustments.taxPeriodId],
    references: [taxPeriods.id],
  }),
}));

export const taxReturnsRelations = relations(taxReturns, ({ one }) => ({
  jurisdiction: one(taxJurisdictions, {
    fields: [taxReturns.jurisdictionId],
    references: [taxJurisdictions.id],
  }),
  period: one(taxPeriods, {
    fields: [taxReturns.taxPeriodId],
    references: [taxPeriods.id],
  }),
}));

export const expenseSettingsRelations = relations(expenseSettings, ({ one }) => ({
  company: one(companies, {
    fields: [expenseSettings.companyId],
    references: [companies.id],
  }),
}));

export const employeeExpenseProfilesRelations = relations(
  employeeExpenseProfiles,
  ({ one, many }) => ({
    company: one(companies, {
      fields: [employeeExpenseProfiles.companyId],
      references: [companies.id],
    }),
    user: one(user, {
      fields: [employeeExpenseProfiles.userId],
      references: [user.id],
    }),
    contact: one(contacts, {
      fields: [employeeExpenseProfiles.contactId],
      references: [contacts.id],
    }),
    claims: many(expenseClaims),
    advances: many(employeeAdvances),
    reimbursements: many(expenseReimbursements),
  })
);

export const expenseCategoriesRelations = relations(expenseCategories, ({ one }) => ({
  company: one(companies, {
    fields: [expenseCategories.companyId],
    references: [companies.id],
  }),
  defaultExpenseAccount: one(accounts, {
    fields: [expenseCategories.defaultExpenseAccountId],
    references: [accounts.id],
  }),
}));

export const expensePoliciesRelations = relations(expensePolicies, ({ one }) => ({
  company: one(companies, {
    fields: [expensePolicies.companyId],
    references: [companies.id],
  }),
}));

export const expenseClaimsRelations = relations(expenseClaims, ({ one, many }) => ({
  company: one(companies, {
    fields: [expenseClaims.companyId],
    references: [companies.id],
  }),
  employee: one(employeeExpenseProfiles, {
    fields: [expenseClaims.employeeProfileId],
    references: [employeeExpenseProfiles.id],
  }),
  lines: many(expenseClaimLines),
  approvals: many(expenseClaimApprovals),
  receipts: many(expenseReceipts),
}));

export const expenseClaimLinesRelations = relations(expenseClaimLines, ({ one }) => ({
  claim: one(expenseClaims, {
    fields: [expenseClaimLines.claimId],
    references: [expenseClaims.id],
  }),
  category: one(expenseCategories, {
    fields: [expenseClaimLines.categoryId],
    references: [expenseCategories.id],
  }),
}));

export const expenseClaimApprovalsRelations = relations(expenseClaimApprovals, ({ one }) => ({
  claim: one(expenseClaims, {
    fields: [expenseClaimApprovals.claimId],
    references: [expenseClaims.id],
  }),
}));

export const expenseReceiptsRelations = relations(expenseReceipts, ({ one }) => ({
  claim: one(expenseClaims, {
    fields: [expenseReceipts.claimId],
    references: [expenseClaims.id],
  }),
}));

export const employeeAdvancesRelations = relations(employeeAdvances, ({ one, many }) => ({
  company: one(companies, {
    fields: [employeeAdvances.companyId],
    references: [companies.id],
  }),
  employee: one(employeeExpenseProfiles, {
    fields: [employeeAdvances.employeeProfileId],
    references: [employeeExpenseProfiles.id],
  }),
  settlements: many(employeeAdvanceSettlements),
}));

export const employeeAdvanceSettlementsRelations = relations(
  employeeAdvanceSettlements,
  ({ one }) => ({
    advance: one(employeeAdvances, {
      fields: [employeeAdvanceSettlements.advanceId],
      references: [employeeAdvances.id],
    }),
  })
);

export const expenseReimbursementsRelations = relations(
  expenseReimbursements,
  ({ one, many }) => ({
    company: one(companies, {
      fields: [expenseReimbursements.companyId],
      references: [companies.id],
    }),
    employee: one(employeeExpenseProfiles, {
      fields: [expenseReimbursements.employeeProfileId],
      references: [employeeExpenseProfiles.id],
    }),
    allocations: many(expenseReimbursementAllocations),
  })
);

export const expenseReimbursementAllocationsRelations = relations(
  expenseReimbursementAllocations,
  ({ one }) => ({
    reimbursement: one(expenseReimbursements, {
      fields: [expenseReimbursementAllocations.reimbursementId],
      references: [expenseReimbursements.id],
    }),
    claim: one(expenseClaims, {
      fields: [expenseReimbursementAllocations.claimId],
      references: [expenseClaims.id],
    }),
  })
);
