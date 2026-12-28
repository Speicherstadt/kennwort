import { redirect } from "@speicherstadt/docs/redirect";
import { REPO, SITE } from "../site.ts";

// The project plan is for contributors and lives only in the repository; its old address keeps working
export const GET = () =>
  redirect({
    site: SITE,
    title: "Kennwort project plan",
    target: `${REPO}/blob/main/docs/plan.md`,
  });
