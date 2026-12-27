import { ContactsWorkspace } from "@/components/contacts/contacts-workspace";

export default function ContactsDirectoryPage() {
  return (
    <ContactsWorkspace
      title="Contacts Directory"
      description="Unified multi-role directory for customers, suppliers, and business relationships."
      defaultRoleFilter=""
      defaultCreateRoles={["CUSTOMER"]}
    />
  );
}
