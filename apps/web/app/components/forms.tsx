import { useNavigation } from "react-router";

export type ActionResult = {
  intent: string;
  error?: string;
  secret?: string;
  inviteUrl?: string;
  createdWorld?: string;
  createdAlias?: string;
};

export const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function useSubmitting(intent: string): boolean {
  const navigation = useNavigation();
  return navigation.state !== "idle" && navigation.formData?.get("intent") === intent;
}

export function FormError({ error }: { error: string }) {
  return (
    <p className="form-status error" role="alert">
      {error}
    </p>
  );
}
