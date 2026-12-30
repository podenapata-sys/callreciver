import type { Template } from "@/lib/preview/content";
import { ClinicTemplate } from "./clinic";
import { RestaurantTemplate } from "./restaurant";
import { ServiceTemplate } from "./service";
import { ConceptBar, type TemplateProps } from "./parts";

const MAP = { clinic: ClinicTemplate, restaurant: RestaurantTemplate, service: ServiceTemplate } as const;

/** The full preview page body: concept bar on top, then the chosen template. */
export function PreviewSite({ template, ...props }: TemplateProps & { template: Template }) {
  const Body = MAP[template];
  return (
    // @container: templates respond to their own width, so the editor's phone view matches a real phone.
    <div className="@container">
      <ConceptBar />
      <Body {...props} />
    </div>
  );
}
