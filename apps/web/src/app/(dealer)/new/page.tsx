import { configured } from "@/lib/api";
import { NewListingForm } from "../../forms";
import { NeedsKey } from "../../ui";

export const metadata = { title: "New listing" };

export default function NewListing() {
  if (!configured()) return <NeedsKey />;
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">New listing</h1>
      <NewListingForm />
    </div>
  );
}
