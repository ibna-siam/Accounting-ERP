import { ContactsWorkspace } from "@/components/contacts/contacts-workspace";

export default function VendorsPage() {
  return (
    <ContactsWorkspace
      title="Suppliers & Vendors"
      description="Manage vendor relationships, procurement contacts, addresses, and payment terms."
      defaultRoleFilter="SUPPLIER"
      defaultCreateRoles={["SUPPLIER"]}
    />
  );
}
