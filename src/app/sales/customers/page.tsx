import { ContactsWorkspace } from "@/components/contacts/contacts-workspace";

export default function CustomersPage() {
  return (
    <ContactsWorkspace
      title="Customers"
      description="Manage customer relationships, addresses, associated people, and billing terms."
      defaultRoleFilter="CUSTOMER"
      defaultCreateRoles={["CUSTOMER"]}
    />
  );
}
