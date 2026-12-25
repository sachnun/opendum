import { capabilitiesOf, type ModelCapabilitiesInput } from "~/lib/model-capabilities";
import { UiBadge } from "~/components/ui/UiBadge";
import { UiIcon } from "~/components/ui/UiIcon";

export function ModelFeatureBadges(props: { model?: ModelCapabilitiesInput }) {
  const capabilities = capabilitiesOf(props.model);

  return (
    <div className="space-y-1.5 text-xs text-muted-foreground">
      {(capabilities.reasoning || capabilities.vision) && (
        <div className="flex flex-wrap gap-1">
          {capabilities.reasoning && (
            <UiBadge variant="outline" className="h-5 py-0 text-[11px]">
              <UiIcon name="i-lucide-brain" className="mr-1 size-3" /> Reasoning
            </UiBadge>
          )}
          {capabilities.vision && (
            <UiBadge variant="outline" className="h-5 py-0 text-[11px]">
              <UiIcon name="i-lucide-eye" className="mr-1 size-3" /> Vision
            </UiBadge>
          )}
        </div>
      )}
    </div>
  );
}
