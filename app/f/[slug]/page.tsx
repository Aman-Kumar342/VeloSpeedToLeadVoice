import { notFound } from "next/navigation";
import { getOrgBySlug } from "@/lib/db";
import PublicLeadForm from "@/components/PublicLeadForm";

export default async function PublicFormPage({ params }: { params: { slug: string } }) {
  const org = await getOrgBySlug(params.slug);
  if (!org) notFound();
  return (
    <div className="public-wrap">
      <div className="public-card">
        <div className="public-hero">
          <h1>{org!.business_name || org!.name}</h1>
          <p>Tell us what you need — we’ll call you right back to help and get you scheduled.</p>
        </div>
        <div className="card card-pad">
          <PublicLeadForm slug={org!.slug} businessName={org!.business_name || org!.name} />
        </div>
      </div>
    </div>
  );
}
