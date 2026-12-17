"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "convex/react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  LIMITS,
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
} from "@/convex/lib/domain";
import { withToast } from "@/lib/toast";

// Mirrors the server-side rules for instant feedback; Convex re-validates everything.
const toolSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give your tool a name.")
    .max(LIMITS.toolNameMax, `At most ${LIMITS.toolNameMax} characters.`),
  category: z.enum(TOOL_CATEGORIES),
  condition: z.enum(TOOL_CONDITIONS),
  description: z
    .string()
    .trim()
    .max(LIMITS.toolDescriptionMax, `At most ${LIMITS.toolDescriptionMax} characters.`),
});
export type ToolFormValues = z.infer<typeof toolSchema>;

const EMPTY: ToolFormValues = { name: "", category: "power_tools", condition: "good", description: "" };

export function ToolFormDialog({
  open,
  onOpenChange,
  tool,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an existing listing. */
  tool?: ToolFormValues & { _id: Id<"tools"> };
}) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const form = useForm<ToolFormValues>({
    resolver: zodResolver(toolSchema),
    defaultValues: tool
      ? { name: tool.name, category: tool.category, condition: tool.condition, description: tool.description }
      : EMPTY,
  });
  const { errors, isSubmitting } = form.formState;
  const descriptionLength = useWatch({ control: form.control, name: "description" })?.length ?? 0;

  const onSubmit = form.handleSubmit(async (values) => {
    const result = tool
      ? await withToast(() => update({ toolId: tool._id, ...values }), "Listing updated.")
      : await withToast(() => create(values), "Your tool is listed.");
    if (result.ok) {
      form.reset(tool ? values : EMPTY);
      onOpenChange(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{tool ? "Edit listing" : "List a tool"}</DialogTitle>
            <DialogDescription>
              Neighbours see the name, category, condition and description. Your contact details
              are only shared once you approve a request.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="tool-name">Name</FieldLabel>
              <Input
                id="tool-name"
                placeholder="e.g. Cordless drill"
                aria-invalid={!!errors.name}
                maxLength={LIMITS.toolNameMax}
                {...form.register("name")}
              />
              <FieldError errors={[errors.name]} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.category}>
                <FieldLabel htmlFor="tool-category">Category</FieldLabel>
                <NativeSelect id="tool-category" {...form.register("category")}>
                  {TOOL_CATEGORIES.map((category) => (
                    <NativeSelectOption key={category} value={category}>
                      {CATEGORY_LABELS[category]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.category]} />
              </Field>
              <Field data-invalid={!!errors.condition}>
                <FieldLabel htmlFor="tool-condition">Condition</FieldLabel>
                <NativeSelect id="tool-condition" {...form.register("condition")}>
                  {TOOL_CONDITIONS.map((condition) => (
                    <NativeSelectOption key={condition} value={condition}>
                      {CONDITION_LABELS[condition]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.condition]} />
              </Field>
            </div>

            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="tool-description">Short description</FieldLabel>
              <Textarea
                id="tool-description"
                rows={4}
                placeholder="What's included? Anything borrowers should know?"
                aria-invalid={!!errors.description}
                maxLength={LIMITS.toolDescriptionMax}
                {...form.register("description")}
              />
              <FieldDescription>
                {descriptionLength}/{LIMITS.toolDescriptionMax}
              </FieldDescription>
              <FieldError errors={[errors.description]} />
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : tool ? "Save changes" : "List tool"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
